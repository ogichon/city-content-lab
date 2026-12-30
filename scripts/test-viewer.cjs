// Static contract tests: these do not establish browser rendering or visual quality.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const recipes = read('src/recipes.ts');
const viewer = read('src/viewer.ts');
const html = read('viewer.html');
const manifest = JSON.parse(read('public/recipes/index.json'));
// Inspect source contracts without maintaining a second copy of the rank algorithm.
assert.ok(recipes.includes('export function seededRank('));
for (const marker of ['featureCreated', 'featureRemoved', 'evaluators.delete(featureSetId)', 'pageshow', 'pagehide', '歴史的再現ではありません', 'LIFT-LITE（地形切断なし）', '12000', 'seededRank(recipe.seed, x, y)', 'postRender']) assert.ok(viewer.includes(marker), marker);
for (const order of ['center-out', 'low-to-high', 'random', 'giants-last']) {
  assert.ok(viewer.includes(`case "${order}"`), order);
  assert.ok(recipes.includes(`"${order}"`), order);
}
for (const item of manifest.recipes) {
  assert.ok(recipes.includes(`id: "${item.id}"`), item.id);
  if (item.material) assert.ok(recipes.includes(`  ${item.material}: {`), item.material);
}
const ids = recipes.split('id: "').slice(1).map(s => s.slice(0, s.indexOf('"')));
assert.deepEqual(ids.slice().sort(), manifest.recipes.map(r => r.id).sort());
assert.ok(viewer.includes('MATERIALS[recipe.material]'));
// Regression: parent-tile visibility must not block per-feature growth reveal.
const layerModel = viewer.slice(viewer.indexOf('const layer = view.addLayer'), viewer.indexOf('const applyFeature'));
assert.match(viewer, /id: "ccl-bloom", selectiveBloom:/);
assert.match(layerModel, /model: \{[\s\S]*effectIds: \["ccl-bloom"\]/);
assert.ok(layerModel.includes('...(recipe.mode === "material" && recipe.material && MATERIALS[recipe.material].opacity < 1 ? { transparent: true } : {})'));
assert.ok(!layerModel.includes('show:'));
for (const field of ['metalness', 'roughness']) assert.ok(layerModel.includes(`MATERIALS[recipe.material].${field}`));
for (const id of ['app', 'recipe-title', 'note', 'play', 'reset', 'capture', 'status', 'cam', 'recipes', 'ground-attribution']) assert.ok(html.includes(`id="${id}"`), id);
console.log('PASS: viewer static contract tests (no rendering claims)');
// Node 24 can strip TS without dependencies. Evaluate the real recipe module,
// keeping the hash implementation solely in src/recipes.ts.
const { stripTypeScriptTypes } = require('node:module');
const code = stripTypeScriptTypes(recipes).split('export ').join('');
const actual = vm.runInNewContext(`${code}\n({seededRank, RECIPES, getRecipe, getRecipeOrNull});`);
for (let seed = -5; seed < 10; seed++) {
  for (const [x, y] of [[139.7671,35.6812], [0,0], [-180,-90], [180,90]]) {
    const a = actual.seededRank(seed,x,y);
    assert.equal(a, actual.seededRank(seed,x,y));
    assert.ok(a >= 0 && a <= 1 && Number.isFinite(a));
  }
}
assert.equal(actual.getRecipe(null).id, actual.RECIPES[0].id);
assert.equal(actual.getRecipe('unknown').id, actual.RECIPES[0].id);
// Stage-start anomaly contract: getRecipe keeps its fallback for
// non-stage callers, but the stage path must use the strict lookup —
// a requested-but-unknown id resolves to null, never to RECIPES[0].
assert.equal(actual.getRecipeOrNull(null), null);
assert.equal(actual.getRecipeOrNull('unknown'), null);
assert.equal(actual.getRecipeOrNull('exp028-sound-front-no-such-id'), null);
assert.notEqual(actual.getRecipeOrNull('unknown'), actual.RECIPES[0]);
for (const r of actual.RECIPES) assert.equal(actual.getRecipeOrNull(r.id).id, r.id);
assert.ok(viewer.includes('getRecipeOrNull'), 'viewer imports/uses strict lookup');
assert.ok(viewer.includes('getRecipeOrNull(requestedId) === null'), 'stage path checks strict lookup before resolving');
assert.ok(viewer.includes('unknown stage: ${requestedId}'), 'unknown stage error message');
assert.ok(viewer.includes('__stageError'), 'unknown stage error exposed on window');
assert.ok(viewer.indexOf('getRecipeOrNull(requestedId) === null') < viewer.indexOf('const recipe = getRecipe(requestedId)'), 'unknown check precedes fallback resolution');
assert.ok(new Set(Array.from({length:10}, (_, i) => actual.seededRank(i,139,35))).size > 1);
console.log('PASS: actual seededRank determinism/range and recipe fallback logic');
console.log('PASS: stage path strict lookup — unknown requested id does not resolve to RECIPES[0]');

// Execute the real timeline implementation: camera semantics, easing, loop/hold.
const stageCode = stripTypeScriptTypes(read('src/stage.ts')).replace(/^import .*;$/m, '').replaceAll('export ', '');
const recipeCode = stripTypeScriptTypes(recipes).replaceAll('export ', '');
const timeline = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, RECIPES, PLACES, frontDistanceAt, frontIntersectionPoints, aerialPerspectiveUpdate, shadowTestCondition, shadowModelProps, SHADOW_TEST_SUN_ISO, tintSpikeCondition, tintStepCondition});');
const performances = timeline.RECIPES.filter(r => r.performance);
assert.equal(performances.length, 66);
for (const recipe of performances.filter(r => r.performance.progressCurve !== 'tide' && !r.performance.water)) {
  // The house form is 3 shots. EXP-051 session 2 is the one
  // scoped exception: its 8 shots are beat-aligned (a travel +
  // a hold per usage beat), pinned in its contract block below;
  // the generic timeline semantics here cover it in generalised
  // form (the non-loop end state is the LAST shot, whichever
  // index that is).
  // EXP-070 session 2 is the second scoped exception: its 2
  // shots only tile the slowed 34 s band cycle (the published
  // camera comes from the tracking law, never from the shots),
  // pinned in its contract block below.
  // EXP-081 is the third scoped exception: its 5 shots are
  // the pocket tour (wide assemble + three act closes + the
  // Ueno micro close, for six pockets spread over a 6.5 km
  // field), pinned in its contract block below.
  if (recipe.id !== 'exp051-usage-ridge' && recipe.id !== 'exp070-skytree-band-track' && recipe.id !== 'exp081-pocket-routes') assert.equal(recipe.performance.shots.length, 3);
  const total = recipe.performance.shots.reduce((n, shot) => {
    assert.ok(Number.isFinite(shot.durationSec) && shot.durationSec > 0);
    for (const value of Object.values(shot.camera)) assert.ok(Number.isFinite(value));
    return n + shot.durationSec;
  }, 0);
  assert.ok(recipe.id === 'exp070-skytree-band-track' ? total === 34 : (total >= 18 && total <= 30));
  assert.equal(timeline.stageFrame(recipe, total + 1).progress, 1 / total);
  const once = {...recipe, performance: {...recipe.performance, loop: false}};
  const end = timeline.stageFrame(once, total + 10);
  assert.equal(end.playing, false); assert.equal(end.progress, 1); assert.equal(end.shotIndex, recipe.performance.shots.length - 1);
  assert.equal(JSON.stringify(end), JSON.stringify(timeline.stageFrame(once, total + 100)));
}
const tide = performances.find(r => r.id === 'exp021-breath-core');
assert.ok(tide);
assert.equal(tide.performance.shots.length, 2);
const tideTotal = tide.performance.shots.reduce((sum, shot) => sum + shot.durationSec, 0);
assert.equal(tideTotal, 48);
assert.equal(timeline.stageFrame(tide, 0).progress, 0);
assert.equal(timeline.stageFrame(tide, tideTotal / 2).progress, 1);
assert.ok(Math.abs(timeline.stageFrame(tide, tideTotal).progress) < 1e-12);
let previous = 0;
for (let elapsed = 1; elapsed <= tideTotal; elapsed++) {
  const progress = timeline.stageFrame(tide, elapsed).progress;
  assert.ok(elapsed <= tideTotal / 2 ? progress >= previous : progress <= previous);
  previous = progress;
}
const tideOnce = {...tide, performance: {...tide.performance, loop: false}};
const tideEnd = timeline.stageFrame(tideOnce, tideTotal);
assert.equal(tideEnd.progress, 0);
assert.equal(tideEnd.playing, false);
assert.equal(JSON.stringify(tideEnd), JSON.stringify(timeline.stageFrame(tideOnce, tideTotal + 100)));
const linear = {...tide, performance: {...tide.performance, progressCurve: 'linear'}};
const defaultLinear = {...tide, performance: {...tide.performance, progressCurve: undefined}};
for (const elapsed of [0, 12, 24, 36, 48, 49]) {
  assert.equal(timeline.stageFrame(linear, elapsed).progress, (elapsed % tideTotal) / tideTotal);
  assert.equal(JSON.stringify(timeline.stageFrame(linear, elapsed)), JSON.stringify(timeline.stageFrame(defaultLinear, elapsed)));
}
for (const elapsed of [0, 12, 24, 36, 48]) {
  const frame = timeline.stageFrame(tide, elapsed);
  assert.equal(JSON.stringify(frame.camera), JSON.stringify(timeline.stageFrame(linear, elapsed).camera));
  assert.equal(frame.camera.lng, 139.7585);
  assert.equal(frame.camera.lat, 35.6858);
}
console.log('PASS: tide rise/fall, loop wrap, single-pass hold, linear default and shot lng/lat overrides');
// EXP-022: the water level curve is a pure function of elapsed/total —
// smoothstep rise over 0-45%, hold at maxHeight over 45-65%, smoothstep
// fall over 65-100%. Non-water performances always report level 0.
const water = performances.find(r => r.id === 'exp022-sink-core');
assert.ok(water);
assert.equal(water.performance.water.maxHeight, 12);
const waterTotal = water.performance.shots.reduce((sum, shot) => sum + shot.durationSec, 0);
assert.equal(waterTotal, 48);
assert.equal(timeline.stageFrame(water, 0).waterLevel, 0);
assert.equal(timeline.stageFrame(water, waterTotal * 0.45).waterLevel, 12);
assert.equal(timeline.stageFrame(water, waterTotal * 0.5).waterLevel, 12);
assert.equal(timeline.stageFrame(water, waterTotal * 0.55).waterLevel, 12);
assert.equal(timeline.stageFrame(water, waterTotal * 0.65).waterLevel, 12);
assert.equal(timeline.stageFrame(water, waterTotal).waterLevel, 0);
let prevLevel = 0;
for (let e = 0; e <= waterTotal * 0.45; e += 1.2) {
  const level = timeline.stageFrame(water, e).waterLevel;
  assert.ok(level >= prevLevel - 1e-9 && level <= 12, `rise monotonic at ${e}s`);
  prevLevel = level;
}
prevLevel = 12;
for (let e = waterTotal * 0.65; e < waterTotal; e += 1.2) {
  const level = timeline.stageFrame(water, e).waterLevel;
  assert.ok(level <= prevLevel + 1e-9 && level >= 0, `fall monotonic at ${e}s`);
  prevLevel = level;
}
// Mid-rise and mid-fall are smoothstep midpoints: half the max height.
assert.ok(Math.abs(timeline.stageFrame(water, waterTotal * 0.225).waterLevel - 6) < 1e-9);
assert.ok(Math.abs(timeline.stageFrame(water, waterTotal * 0.825).waterLevel - 6) < 1e-9);
// Loop wrap restarts the curve; a non-loop run finishes dry and stopped.
assert.equal(timeline.stageFrame(water, waterTotal + waterTotal * 0.55).waterLevel, 12);
const waterOnce = {...water, performance: {...water.performance, loop: false}};
assert.equal(timeline.stageFrame(waterOnce, waterTotal + 10).waterLevel, 0);
assert.equal(timeline.stageFrame(waterOnce, waterTotal + 10).playing, false);
assert.equal(timeline.stageFrame(tide, 10).waterLevel, 0);
assert.equal(timeline.stageFrame(water, 12).camera.lng, 139.7780);
assert.equal(timeline.stageFrame(water, 12).camera.lat, 35.6680);
console.log('PASS: EXP-022 water level curve (rise/hold/fall, loop wrap, dry finish)');
assert.ok(viewer.includes('view.addMesh('), 'water plane created via addMesh');
assert.ok(viewer.includes('heightReference: "ellipsoid"'), 'water plane placed on ellipsoid height');
assert.ok(viewer.includes('waterPlane.update({ geodetic: { height: WATER_GROUND_DATUM + waterLevel } }'), 'stage tick drives water plane height');
assert.ok(viewer.includes('height <= waterLevel'), 'submerged split keyed on measured height vs level');
assert.ok(viewer.includes('0x2e4d4a'), 'submerged treatment colour present');
console.log('PASS: EXP-022 viewer wiring (water plane + per-frame submerged split)');
const base = timeline.PLACES.tokyo.camera;
const sample = {place:'tokyo', mode:'standard', cameraOverride:{heading:350}, performance:{shots:[{camera:{heading:10,distance:720},durationSec:10}]}};
const middle = timeline.stageFrame(sample,5);
assert.equal(middle.camera.heading,0); assert.equal(middle.camera.distance,(base.distance+720)/2);
assert.equal(middle.camera.lng,base.lng); assert.equal(middle.camera.lat,base.lat);
assert.equal(timeline.stageFrame(sample,10).camera.heading,10);
sample.performance.shots[0].ease = 'out';
assert.ok(timeline.stageFrame(sample,5).camera.distance > middle.camera.distance);
assert.ok(viewer.includes('stage && stageReady && !stageStarted'));
assert.ok(viewer.includes('view.setCamera(frame.camera)'));
console.log('PASS: stage definitions, interpolation, heading wrap, easing, loop and final hold');
assert.ok(viewer.includes('aerialPerspectiveUpdate(inscatterOff)'), 'stage AP update built by the stage.ts law');
assert.ok(viewer.includes('lit: false'), 'stage runs terrain unlit');
assert.ok(viewer.includes('hazeDensityScale: 0'), 'stage zeroes cloud haze density');
assert.ok(viewer.includes('stage-probe') && viewer.includes('sampleProbe'), 'stage luminance probe present');
console.log('PASS: EXP-016 stage grade (unlit ground, no transmittance, no haze) + luminance probe');
// B1 diagnostic (EXP-050 addendum): the ?inscatter=off opt-in. The
// payload law is pure (stage.ts), so both states are pinned exactly:
// flag on adds inscatter:false alongside the EXP-016 transmittance
// cut; flag off — the default for every existing URL — reproduces the
// EXP-016 payload with no inscatter key at all. The viewer wiring and
// the probe read-back field are pinned as source contracts.
assert.equal(JSON.stringify(timeline.aerialPerspectiveUpdate(false)), '{"aerialPerspective":{"transmittance":false}}');
assert.equal(JSON.stringify(timeline.aerialPerspectiveUpdate(true)), '{"aerialPerspective":{"transmittance":false,"inscatter":false}}');
assert.ok(!('inscatter' in timeline.aerialPerspectiveUpdate(false).aerialPerspective), 'default payload carries no inscatter key');
assert.ok(viewer.includes('params.get("inscatter") === "off"'), 'viewer reads the inscatter query flag');
assert.ok(viewer.includes('_instance?.inscatter'), 'viewer reads the effective inscatter back from the live pass');
assert.ok(viewer.includes('apInscatter'), 'probe publishes the apInscatter read-back');
console.log('PASS: B1 inscatter diagnostic flag (payload law, query parsing, probe read-back)');
// EXP-026 shadow diagnostic (?shadowtest=) + EXP-065 production law.
// The laws are pure (stage.ts): parsing accepts exactly the four
// named conditions, and the layer payload per condition is pinned
// exactly — since EXP-065 the unflagged (production) payload carries
// depthWrite: true and dwtrue equals it, base and depthfix keep the
// pre-fix payload byte-identical to what production shipped before
// EXP-065 (base is the historical baseline, differing only in the
// frozen sun; depthfix only in the runtime patch), and opaque drops
// the invisibility terms entirely.
assert.equal(timeline.shadowTestCondition('opaque'), 'opaque');
assert.equal(timeline.shadowTestCondition('depthfix'), 'depthfix');
assert.equal(timeline.shadowTestCondition('dwtrue'), 'dwtrue');
assert.equal(timeline.shadowTestCondition('base'), 'base');
assert.equal(timeline.shadowTestCondition(null), undefined);
assert.equal(timeline.shadowTestCondition(undefined), undefined);
assert.equal(timeline.shadowTestCondition(''), undefined);
assert.equal(timeline.shadowTestCondition('off'), undefined);
assert.equal(JSON.stringify(timeline.shadowModelProps(undefined)), '{"castShadow":true,"transparent":true,"opacity":0,"depthWrite":true}', 'unflagged payload is the EXP-065 production payload (depthWrite: true)');
assert.equal(JSON.stringify(timeline.shadowModelProps('dwtrue')), '{"castShadow":true,"transparent":true,"opacity":0,"depthWrite":true}', 'dwtrue payload equals the production payload');
assert.equal(JSON.stringify(timeline.shadowModelProps('base')), '{"castShadow":true,"transparent":true,"opacity":0,"depthWrite":false}', 'base payload byte-identical to the pre-fix production payload (historical baseline)');
assert.equal(JSON.stringify(timeline.shadowModelProps('depthfix')), '{"castShadow":true,"transparent":true,"opacity":0,"depthWrite":false}', 'depthfix payload equals the pre-fix (base) payload');
assert.equal(JSON.stringify(timeline.shadowModelProps('opaque')), '{"castShadow":true}', 'opaque payload is castShadow only');
assert.equal(timeline.SHADOW_TEST_SUN_ISO, '2026-10-01T15:30:00+09:00', 'shadowtest sun freeze instant');
assert.ok(viewer.includes('shadowTestCondition(params.get("shadowtest"))'), 'viewer parses the shadowtest query flag');
assert.ok(viewer.includes('recipe.performance?.shadowOnly ? shadowTestCondition'), 'shadowtest gated on shadowOnly recipes');
assert.ok(viewer.includes('shadowModelProps(shadowTest)'), 'layer props built by the stage.ts law');
assert.ok(viewer.includes('customDepthMaterial'), 'depthfix traversal reaches customDepthMaterial');
assert.ok(viewer.includes('setInterval(patchShadowDepthMaterials, 500)'), 'depthfix patch re-applies on an interval');
assert.ok(viewer.includes('shadowPatched'), 'probe publishes the patched count');
assert.ok(viewer.includes('` · shadowtest ${'), 'probe line carries the shadowtest segment');
assert.ok(viewer.includes('(stageState as any).shadowTest = shadowTest'), 'probe publishes the parsed condition verbatim (base probes as "shadowtest base")');
assert.ok(viewer.includes('SHADOW_TEST_SUN_ISO'), 'sun freeze wired through the pinned instant');
assert.ok(viewer.includes('shadowTest ? SHADOW_TEST_SUN_ISO : frame.sunDate'), 'sun frozen for every flagged condition, base included');
console.log('PASS: EXP-026/EXP-065 shadowtest diagnostic + production law (condition parsing, per-condition payloads, sun freeze, probe fields)');
// EXP-030: the frozen-instant contract, pinned after CHECK 1's
// brightness anomaly turned out to be look-blend sampling rather
// than any per-shot state (see EXP-030.md session 2). The contract:
// all three shots carry the identical camera, stageFrame's camera
// never moves across the whole loop, the atmosphere date is never
// driven (sunDate undefined — no sunSweep), and the look state is a
// pure function of the loop phase (identical at the same phase one
// loop later), so brightness-relevant state cannot depend on which
// shot a look happens to land in.
const exp030 = performances.find(r => r.id === 'exp030-looks');
assert.ok(exp030, 'exp030-looks performance exists');
assert.equal(exp030.performance.shots.length, 3);
const exp030Cam = JSON.stringify(timeline.stageFrame(exp030, 0).camera);
for (let e = 0; e < 24; e += 0.5) {
  const frame = timeline.stageFrame(exp030, e);
  assert.equal(JSON.stringify(frame.camera), exp030Cam, `camera frozen at ${e}s`);
  assert.equal(frame.sunDate, undefined, `sun never driven at ${e}s`);
}
for (const [e, idx] of [[2, 0], [8, 1], [14, 2], [20, 3]]) {
  const frame = timeline.stageFrame(exp030, e);
  assert.equal(frame.lookIndex, idx, `pure-phase centre ${e}s is look ${idx}`);
  assert.equal(frame.lookBlend, 0, `pure-phase centre ${e}s has blend 0`);
}
for (const e of [0, 3.7, 5, 11.3, 17, 23.5]) {
  const a = timeline.stageFrame(exp030, e);
  const b = timeline.stageFrame(exp030, e + 24);
  assert.equal(a.lookIndex, b.lookIndex, `look index phase-only at ${e}s`);
  assert.ok(Math.abs(a.lookBlend - b.lookBlend) < 1e-9, `look blend phase-only at ${e}s`);
  assert.equal(a.lookLabel, b.lookLabel, `look label phase-only at ${e}s`);
}
// Session-2 adaptations are declared for porcelain / gold / crystal
// only; ice passed CHECK 1 and must stay verbatim.
const adapt = exp030.performance.looks.adapt;
assert.ok(adapt && adapt.porcelain && adapt.gold && adapt.crystal, 'session-2 adaptations declared');
assert.equal(adapt.ice, undefined, 'ice stays unadapted');
assert.ok(viewer.includes('performance.looks.adapt'), 'viewer resolves looks adaptations');
assert.ok(viewer.includes('renderProbeText'), 'probe text composition unified for caption sync');
console.log('PASS: EXP-030 frozen instant (camera/sun invariant, look state phase-only) + session-2 adaptations');
// EXP-031: the free-fall clock. The landing law is exact physics with
// no time compression — landingTimeSec(h) = sqrt(2h/9.8) — pinned at
// the heights measured on the actual tilesets (EXP-031.md): the
// dataset minimum 3.0 m, the exact 4-second height 78.4 m (= 4.9 x
// 4^2), and the district maximum 235.2 m (= 4.9 x 48, so its landing
// time is exactly sqrt(48)). stageFrame's drop outputs are pure
// functions of elapsed: dropElapsed restarts at each 12 s cycle
// boundary inside the 24 s loop, dropCycle counts the cycles, the
// loop wrap restarts cycle 0, and control recipes never expose them.
const tl031 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({landingTimeSec});');
assert.ok(Math.abs(tl031.landingTimeSec(3.0) - 0.7825) < 1e-3, 'lowest measured building lands at ~0.78s');
assert.ok(Math.abs(tl031.landingTimeSec(78.4) - 4.0) < 1e-9, 'a 78.4 m building lands at exactly 4.00s');
assert.ok(Math.abs(tl031.landingTimeSec(235.2) - Math.sqrt(48)) < 1e-9, 'the tallest building (235.2 m) lands at sqrt(48) ~ 6.93s');
assert.ok(Math.abs(tl031.landingTimeSec(235.2, 9.8) - tl031.landingTimeSec(235.2)) < 1e-12, 'g defaults to 9.8');
const exp031 = performances.find(r => r.id === 'exp031-seconds');
assert.ok(exp031, 'exp031-seconds performance exists');
assert.equal(exp031.performance.drop.g, 9.8);
assert.equal(exp031.performance.drop.flashSec, 0.45);
assert.equal(exp031.performance.drop.cycleSec, 12);
for (const [e, cyc, el] of [[0, 0, 0], [6.93, 0, 6.93], [11.99, 0, 11.99], [12, 1, 0], [18.93, 1, 6.93], [23.5, 1, 11.5], [24, 0, 0], [30.93, 0, 6.93]]) {
  const frame = timeline.stageFrame(exp031, e);
  assert.equal(frame.dropCycle, cyc, `drop cycle at ${e}s`);
  assert.ok(Math.abs(frame.dropElapsed - el) < 1e-9, `drop elapsed at ${e}s`);
}
const exp031Once = {...exp031, performance: {...exp031.performance, loop: false}};
const exp031End = timeline.stageFrame(exp031Once, 30);
assert.equal(exp031End.playing, false, 'non-loop run finishes');
assert.equal(exp031End.dropCycle, 2, 'finished hold clamps to the loop end (cycle counter at total/cycleSec)');
assert.equal(exp031End.dropElapsed, 0, 'finished hold clamps to the loop end (elapsed wrapped to 0)');
assert.equal(timeline.stageFrame(performances.find(r => r.id === 'exp028-sound-front'), 5).dropElapsed, undefined, 'control recipe exposes no drop state');
assert.equal(timeline.stageFrame(performances.find(r => r.id === 'exp030-looks'), 5).dropElapsed, undefined, 'control recipe exposes no drop state');
assert.ok(viewer.includes('landingTimeSec(height, recipe.performance.drop.g)'), 'viewer keys landings on the stage.ts law');
assert.ok(viewer.includes('dropLandedSet'), 'viewer counts landed features truthfully');
console.log('PASS: EXP-031 free-fall clock (exact landing law, cycle restart, controls untouched)');

// EXP-032 contract: the sight corridor is opt-in, its sight test is
// the single pure implementation in stage.ts, and its phases are
// pinned. The geometry anchors are REAL features from the tileset
// census in EXP-032.md (Chiyoda + Chuo leaf B3DMs): the station
// itself, the corridor's first blocker, its final gate, an edge
// non-blocker 3.4 m outside the half-width, a sub-line building on
// the axis itself, and a building behind the station. (Session 2:
// the camera pitch was recomputed from -2 deg to -3 deg after
// CHECK 1 — see EXP-032.md; the anchors below are the new
// geometry's real features.)
const tl032 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, sightLineFromCamera, corridorClass});');
const exp032 = performances.find(r => r.id === 'exp032-corridor');
assert.ok(exp032, 'exp032-corridor performance exists');
assert.equal(exp032.performance.corridor.targetLng, 139.7672512);
assert.equal(exp032.performance.corridor.targetLat, 35.6813235);
assert.equal(exp032.performance.corridor.targetHeight, 18.6, "the station's real measured height");
assert.equal(exp032.performance.corridor.halfWidth, 30);
assert.equal(exp032.performance.corridor.stationId, 'bldg_ee9399f7-2000-42f7-b2d3-1442504b4374');
assert.equal(exp032.performance.corridor.flagFrom, 0.25);
assert.equal(exp032.performance.corridor.openFrom, 0.46);
assert.equal(exp032.performance.corridor.holdFrom, 0.79);
assert.equal(exp032.performance.clouds, 'off');
assert.equal(exp032.time, 'night');
// The camera is frozen: cameraOverride and all three shots identical
// (the corridor is defined from this one camera, the EXP-030 rule).
const cam032 = { ...timeline.PLACES.tokyo.camera, ...exp032.cameraOverride };
for (const shot of exp032.performance.shots) assert.deepEqual({ ...timeline.PLACES.tokyo.camera, ...shot.camera }, cam032, 'frozen camera across all shots');
// Sight-line derivation from the recipe camera: distance 1200,
// pitch -3 deg -> camera height 1200 x sin(3 deg) = 62.80 m, ground
// axis 1200 x cos(3 deg) = 1198.36 m.
const sight032 = tl032.sightLineFromCamera(cam032, 139.7672512, 35.6813235);
assert.ok(Math.abs(sight032.camH - 62.80) < 0.05, `camH ${sight032.camH}`);
assert.ok(Math.abs(sight032.axisLen - 1198.36) < 0.5, `axisLen ${sight032.axisLen}`);
const cls032 = (x, y, h) => tl032.corridorClass(sight032, 139.7672512, 35.6813235, 18.6, 30, x, y, h);
// The final gate: Gran Tokyo North Tower, 202.3 m, ~160 m before the
// station — blocks.
const gate032 = cls032(139.76902691094244, 35.68153644845603, 202.3);
assert.equal(gate032.blocks, true, 'Gran Tokyo North Tower blocks');
assert.ok(Math.abs(gate032.along - 1038) < 3 && Math.abs(gate032.perp - 23.5) < 1 && Math.abs(gate032.lineH - 24.5) < 0.3, JSON.stringify(gate032));
// The first blocker from the camera: 82.3 m at along ~200 m, dead on
// the axis (perp -0.5 m) — blocks.
const first032 = cls032(139.77828886656306, 35.6813185535065, 82.3);
assert.equal(first032.blocks, true, 'first blocker blocks');
assert.ok(Math.abs(first032.along - 200) < 3 && Math.abs(first032.perp + 0.5) < 1, JSON.stringify(first032));
// Mid-axis named tower: Nihonbashi Takashimaya Mitsui Building,
// 172.9 m at along ~603 m — blocks.
assert.equal(cls032(139.77383372386623, 35.6813211905163, 172.9).blocks, true, 'Takashimaya Mitsui blocks');
// Edge non-blocker: 38.7 m, above its sight line (32.8 m) but with
// perp -33.4 m — 3.4 m outside the half-width, so it STANDS.
const edge032 = cls032(139.77151921610243, 35.681021096320784, 38.7);
assert.equal(edge032.blocks, false, 'edge building stands');
assert.ok(Math.abs(edge032.perp + 33.4) < 1 && edge032.lineH < 38.7, JSON.stringify(edge032));
// Sub-line non-blocker: 6.1 m at perp +0.4 m — dead centre of the
// corridor but below the sight line (25.3 m), so it STANDS.
const sub032 = cls032(139.7692477138556, 35.68132754770754, 6.1);
assert.equal(sub032.blocks, false, 'sub-line building stands');
assert.ok(Math.abs(sub032.perp - 0.4) < 1 && Math.abs(sub032.lineH - 25.3) < 0.3, JSON.stringify(sub032));
// The station itself sits AT the target (along = axisLen): never a
// blocker, never hidden.
assert.equal(cls032(139.76725119307451, 35.68132354731679, 18.6).blocks, false, 'the station never blocks');
// Behind the station: 12.3 m at along ~1214 m > axisLen — untouched.
const behind032 = cls032(139.76708718492932, 35.68133773930495, 12.3);
assert.equal(behind032.blocks, false, 'behind-station building untouched');
assert.ok(behind032.along > sight032.axisLen, JSON.stringify(behind032));
// No measured height: can never block, even dead centre.
assert.equal(cls032(139.7692477138556, 35.68132754770754, null).blocks, false, 'null height never blocks');
// No centroid: null class, never blocks.
assert.equal(tl032.corridorClass(sight032, 139.7672512, 35.6813235, 18.6, 30, undefined, undefined, 100), null);
// Phases: 24 s loop, flagFrom 0.25 (6.0 s), openFrom 0.46 (11.04 s),
// holdFrom 0.79 (18.96 s).
assert.equal(tl032.stageFrame(exp032, 0).corridorPhase, 0);
assert.equal(tl032.stageFrame(exp032, 5.9).corridorPhase, 0);
assert.equal(tl032.stageFrame(exp032, 6).corridorPhase, 1);
assert.equal(tl032.stageFrame(exp032, 11).corridorPhase, 1);
assert.equal(tl032.stageFrame(exp032, 11.04).corridorPhase, 2);
assert.equal(tl032.stageFrame(exp032, 15).corridorPhase, 2);
assert.ok(Math.abs(tl032.stageFrame(exp032, 15).corridorProgress - (15 / 24 - 0.46) / (0.79 - 0.46)) < 1e-9);
assert.equal(tl032.stageFrame(exp032, 18.96).corridorPhase, 3);
assert.equal(tl032.stageFrame(exp032, 23.9).corridorPhase, 3);
// control recipes never expose corridor state
assert.equal(tl032.stageFrame(performances.find(r => r.id === 'exp028-sound-front'), 3).corridorPhase, undefined, 'control recipe exposes no corridor state');
assert.equal(tl032.stageFrame(performances.find(r => r.id === 'exp031-seconds'), 3).corridorPhase, undefined, 'control recipe exposes no corridor state');
assert.ok(viewer.includes('corridorClass(') && viewer.includes('sightLineFromCamera'), 'viewer wires the shared sight test');
// Tick-side loop reset (review fix): at the loop boundary the
// corridor tick must clear corridorHiddenSet BEFORE refresh()
// publishes counts, so phases 0/1 of every loop start from
// hidden = 0 and phase 2 counts up truthfully. The pageshow reset
// also clears the set, so a whole-file includes() would pass even
// without the fix — assert on the corridor tick block specifically.
const corridorTick032 = viewer.slice(
  viewer.indexOf('if (frame.corridorPhase !== undefined)'),
  viewer.indexOf('if (frame.auditStep !== undefined)'),
);
assert.ok(corridorTick032.length > 0, 'corridor tick block located');
assert.ok(corridorTick032.includes('corridorHiddenSet.clear()'), 'corridor tick clears the hidden set at the loop boundary');
assert.ok(corridorTick032.indexOf('corridorHiddenSet.clear()') < corridorTick032.indexOf('refresh();'), 'hidden set clears before the refresh() call publishes counts');
assert.ok(corridorTick032.includes('frame.corridorPhase === 0') && corridorTick032.includes('frame.corridorPhase < corridorPhaseNow'), 'reset is keyed on the phase returning to 0 / wrapping');
console.log('PASS: EXP-032 sight corridor (real-feature anchors, frozen camera, phases pinned, controls untouched)');

// EXP-043 contract: the re-draw of EXP-032 under its recorded
// prescription. Same shipped sight test, same phase boundaries;
// the differences are exactly two: corridor.lift = true (the
// standing city carries the EXP-029 survivor lift from frame 0)
// and the re-searched geometry (heading 270 / distance 900 /
// pitch -4 deg / half-width 60 m — see EXP-043.md's scan). The
// geometry anchors are REAL features from the same census as
// EXP-032's: the shipped corridorClass re-applied to the full
// 25,184-feature census with this recipe's exact values yields
// EXACTLY 12 blockers (recorded in EXP-043.md); here the anchors
// pin the function's behaviour on the new geometry.
const tl043 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, sightLineFromCamera, corridorClass});');
const exp043 = performances.find(r => r.id === 'exp043-corridor-lift');
assert.ok(exp043, 'exp043-corridor-lift performance exists');
assert.equal(exp043.performance.corridor.targetLng, 139.7672512);
assert.equal(exp043.performance.corridor.targetLat, 35.6813235);
assert.equal(exp043.performance.corridor.targetHeight, 18.6, "the station's real measured height");
assert.equal(exp043.performance.corridor.halfWidth, 60);
assert.equal(exp043.performance.corridor.stationId, 'bldg_ee9399f7-2000-42f7-b2d3-1442504b4374');
assert.equal(exp043.performance.corridor.flagFrom, 0.25);
assert.equal(exp043.performance.corridor.openFrom, 0.46);
assert.equal(exp043.performance.corridor.holdFrom, 0.79);
assert.equal(exp043.performance.corridor.lift, true, 'the re-draw carries the survivor lift from the start');
assert.equal(exp043.performance.clouds, 'off');
assert.equal(exp043.time, 'night');
// Isolation: the retained take is unchanged — exp032-corridor has
// NO lift, so its standing city stays the dark base mass.
assert.equal(exp032.performance.corridor.lift, undefined, 'exp032-corridor keeps its original unlit standing city');
// Frozen camera (the corridor is defined from this one camera).
const cam043 = { ...timeline.PLACES.tokyo.camera, ...exp043.cameraOverride };
for (const shot of exp043.performance.shots) assert.deepEqual({ ...timeline.PLACES.tokyo.camera, ...shot.camera }, cam043, 'frozen camera across all shots');
// Sight-line derivation: distance 900, pitch -4 deg -> camera
// height 900 x sin(4 deg) = 62.78 m, ground axis 900 x cos(4 deg)
// = 897.81 m.
const sight043 = tl043.sightLineFromCamera(cam043, 139.7672512, 35.6813235);
assert.ok(Math.abs(sight043.camH - 62.78) < 0.05, `camH ${sight043.camH}`);
assert.ok(Math.abs(sight043.axisLen - 897.81) < 0.5, `axisLen ${sight043.axisLen}`);
const cls043 = (x, y, h) => tl043.corridorClass(sight043, 139.7672512, 35.6813235, 18.6, 60, x, y, h);
// The final gate: Gran Tokyo North Tower, 202.3 m, ~160 m before
// the station — blocks.
const gate043 = cls043(139.76902691094244, 35.68153644845603, 202.3);
assert.equal(gate043.blocks, true, 'Gran Tokyo North Tower blocks');
assert.ok(Math.abs(gate043.along - 737.2) < 3 && Math.abs(gate043.perp - 23.5) < 1 && Math.abs(gate043.lineH - 26.5) < 0.3, JSON.stringify(gate043));
// The first blocker: Tokyo Nihonbashi Tower, 181.6 m at along
// ~259 m, perp +58.4 m (inside the widened 60 m half-width) —
// blocks.
const first043 = cls043(139.77432060933478, 35.68185211303601, 181.6);
assert.equal(first043.blocks, true, 'Tokyo Nihonbashi Tower blocks');
assert.ok(Math.abs(first043.along - 258.6) < 3 && Math.abs(first043.perp - 58.4) < 1, JSON.stringify(first043));
// Mid-axis named tower: Nihonbashi Takashimaya Mitsui Building,
// 172.9 m dead on the axis (perp -0.3 m) — blocks.
const taka043 = cls043(139.77383372386623, 35.6813211905163, 172.9);
assert.equal(taka043.blocks, true, 'Takashimaya Mitsui blocks');
assert.ok(Math.abs(taka043.perp + 0.3) < 1, JSON.stringify(taka043));
// Edge non-blocker: 44.7 m, above its sight line (39.5 m) but with
// perp -60.8 m — 0.8 m outside the half-width, so it STANDS (and
// with the lift, it stands as a lit wall of the corridor).
const edge043 = cls043(139.77194857976463, 35.680773653166035, 44.7);
assert.equal(edge043.blocks, false, 'edge building stands');
assert.ok(Math.abs(edge043.perp + 60.8) < 1 && edge043.lineH < 44.7, JSON.stringify(edge043));
// Sub-line non-blocker: 15 m at perp -2.5 m — dead centre of the
// corridor, ~16 m before the station, but below the sight line
// (19.4 m), so it STANDS.
const sub043 = cls043(139.7674296986582, 35.68130109816452, 15);
assert.equal(sub043.blocks, false, 'sub-line building stands');
assert.ok(Math.abs(sub043.perp + 2.5) < 1 && Math.abs(sub043.lineH - 19.4) < 0.3, JSON.stringify(sub043));
// The station itself sits AT the target: never a blocker.
assert.equal(cls043(139.76725119307451, 35.68132354731679, 18.6).blocks, false, 'the station never blocks');
// No measured height: can never block, even dead centre.
assert.equal(cls043(139.7674296986582, 35.68130109816452, null).blocks, false, 'null height never blocks');
// No centroid: null class, never blocks.
assert.equal(tl043.corridorClass(sight043, 139.7672512, 35.6813235, 18.6, 60, undefined, undefined, 100), null);
// Phases are EXP-032's verbatim: 24 s loop, flagFrom 0.25 (6.0 s),
// openFrom 0.46 (11.04 s), holdFrom 0.79 (18.96 s).
assert.equal(tl043.stageFrame(exp043, 0).corridorPhase, 0);
assert.equal(tl043.stageFrame(exp043, 6).corridorPhase, 1);
assert.equal(tl043.stageFrame(exp043, 11.04).corridorPhase, 2);
assert.ok(Math.abs(tl043.stageFrame(exp043, 15).corridorProgress - (15 / 24 - 0.46) / (0.79 - 0.46)) < 1e-9);
assert.equal(tl043.stageFrame(exp043, 18.96).corridorPhase, 3);
assert.equal(tl043.stageFrame(exp043, 23.9).corridorPhase, 3);
// Viewer wiring: the corridor style branch derives its standing
// style from c.lift, and the lift values are the EXP-029 survivor
// lift (porcelain 0xbfc9d9 x 0.75).
const corridorBranch043 = viewer.slice(viewer.indexOf('if (recipe.performance?.corridor) {'), viewer.indexOf('if (recipe.performance?.audit) {'));
assert.ok(corridorBranch043.length > 0, 'corridor style branch located');
assert.ok(corridorBranch043.includes('c.lift'), 'corridor branch keys the standing style on c.lift');
assert.ok(corridorBranch043.includes('0xbfc9d9') && corridorBranch043.includes('emissiveIntensity: 0.75'), 'the lift is the EXP-029 survivor lift values');
console.log('PASS: EXP-043 corridor re-draw (lift from frame 0, re-searched geometry = 12 census blockers, anchors pinned, exp032 untouched)');

// EXP-033 contract: the record portrait is opt-in, its classification
// is the single pure implementation in stage.ts (recordClassOf,
// shared with the viewer), its cycle clock is a pure function of
// elapsed, and its framings are EXP-031's verified framings verbatim.
// The classification anchors are REAL features from the tileset
// census in EXP-033.md (Chiyoda + Chuo leaf B3DMs, 28,174 buildings):
// the shipped function re-applied to the full census reproduces the
// prep's independently computed counts EXACTLY (wide FULL 24,591 /
// PARTIAL 605 / NONE 2,978 = 87.3 / 2.1 / 10.6%; near <=1,200 m
// 4,354 / 73 / 689) — that agreement is recorded in EXP-033.md; here
// the per-feature anchors pin the function's behaviour.
const tl033 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, recordClassOf});');
const exp033 = performances.find(r => r.id === 'exp033-record-density');
assert.ok(exp033, 'exp033-record-density performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp033.performance.record)), { cycleSec: 12, fullFromSec: 2, partialFromSec: 5, holdFromSec: 8 });
assert.equal(exp033.performance.clouds, 'off');
assert.equal(exp033.time, 'night');
// Framings verbatim from EXP-031: cameraOverride and every shot
// camera deep-equal exp031-seconds'.
const exp031r = performances.find(r => r.id === 'exp031-seconds');
assert.deepEqual(exp033.cameraOverride, exp031r.cameraOverride, 'near framing verbatim from EXP-031');
assert.deepEqual(exp033.performance.shots.map(s => s.camera), exp031r.performance.shots.map(s => s.camera), 'shot cameras verbatim from EXP-031');
assert.deepEqual(exp033.performance.shots.map(s => s.durationSec), exp031r.performance.shots.map(s => s.durationSec));
// Cycle clock: 24 s loop, two 12 s cycles, wrap restarts cycle 0.
for (const [e, cyc, el] of [[0, 0, 0], [1.99, 0, 1.99], [11.99, 0, 11.99], [12, 1, 0], [20, 1, 8], [23.5, 1, 11.5], [24, 0, 0], [38, 1, 2]]) {
  const frame = tl033.stageFrame(exp033, e);
  assert.equal(frame.recordCycle, cyc, `record cycle at ${e}s`);
  assert.ok(Math.abs(frame.recordElapsed - el) < 1e-9, `record elapsed at ${e}s`);
}
assert.equal(tl033.stageFrame(exp031r, 5).recordElapsed, undefined, 'control recipe exposes no record state');
assert.equal(tl033.stageFrame(performances.find(r => r.id === 'exp028-sound-front'), 5).recordElapsed, undefined, 'control recipe exposes no record state');
// Classification anchors (recordClassOf(usage, storeys, height,
// address, roofEdge) -> 0 FULL / 1 PARTIAL / 2 NONE):
const rc033 = tl033.recordClassOf;
// FULL: Tokyo Station itself (bldg_ee9399f7-2000-42f7-b2d3-1442504b4374)
// — every attribute present in the census.
assert.equal(rc033('運輸倉庫施設', 2, 18.6, '東京都千代田区丸の内一丁目', 5657.90265), 0, 'Tokyo Station is FULL');
// storeys 0 is a recorded value, not a missing one.
assert.equal(rc033('住宅', 0, 4.8, '東京都千代田区東神田二丁目', 31.009), 0, 'storeys 0 counts as present');
// NONE: the district's tallest tower (bldg_25d370de-2c35-457b-b756-
// 3444a3d02eb3, 235.2 m, ~297 m from the station) — measured height
// present, but usage / storeys / address / roof all null: the
// no-detail signature ignores height, so the tower is NONE.
assert.equal(rc033(null, null, 235.2, null, null), 2, 'the 235.2 m tower is NONE');
// NONE with no height either: same signature.
assert.equal(rc033(null, null, null, null, null), 2, 'all-null is NONE');
// PARTIAL, height only missing (real: bldg_60f3aab4-852e-4c40-b205-
// 46a368edaed6 — detail record present, height unrecorded).
assert.equal(rc033('店舗等併用住宅', 4, null, '東京都千代田区外神田三丁目', 56.1738), 1, 'height-only missing is PARTIAL');
// PARTIAL, usage only missing (real: bldg_42824d4e-bbae-4714-8461-
// daf179ad0165).
assert.equal(rc033(null, 1, 4.8, '東京都千代田区東神田二丁目', 31.009), 1, 'usage-only missing is PARTIAL');
// PARTIAL, usage + height missing (real: bldg_3aec4247-c2f4-49a0-
// b834-e65ff830c053; note its recorded storeys 0).
assert.equal(rc033(null, 0, null, '東京都千代田区神田和泉町', 13.4216), 1, 'usage+height missing is PARTIAL');
// The explicit 不明 usage category is never FULL (and not NONE
// while a detail record exists).
assert.equal(rc033('不明', 3, 12.0, '東京都中央区日本橋', 100), 1, 'usage 不明 is PARTIAL, not FULL');
// Viewer wiring: the shared classification, the truthful per-class
// sets, and the transparent layer opt-in for the ghost class.
assert.ok(viewer.includes('recordClassOf('), 'viewer wires the shared classification');
assert.ok(viewer.includes('recordClassSets'), 'viewer counts evaluated features per class');
assert.ok(viewer.includes('...(recipe.performance?.record ? { transparent: true } : {})'), 'record layers opt into transparent for the ghost class');
assert.ok(viewer.includes('0xbfc9d9'), 'FULL lift is the EXP-029 survivor-lift value');
console.log('PASS: EXP-033 record portrait (census anchors, cycle clock, EXP-031 framings verbatim, controls untouched)');

// EXP-034 contract: the two-ruler piece is opt-in, its storeys law
// is the single pure implementation in stage.ts (storeysTimeSec,
// shared with the viewer), its height cycle reuses EXP-031's
// landingTimeSec verbatim, its cycle clock and axis alternation are
// pure functions of elapsed, and its framings are EXP-031's verified
// framings verbatim. The law anchors are REAL features from the
// tileset census in EXP-034.md (Chiyoda + Chuo leaf B3DMs, 28,174
// buildings; storeys coverage 89.4%, median 5, near max 42, wide
// max 54).
const tl034 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, storeysTimeSec, landingTimeSec});');
const exp034 = performances.find(r => r.id === 'exp034-storeys');
assert.ok(exp034, 'exp034-storeys performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp034.performance.floors)), { secPerFloor: 0.2, flashSec: 0.45, cycleSec: 12, g: 9.8 });
assert.equal(exp034.performance.clouds, 'off');
assert.equal(exp034.time, 'night');
// Framings verbatim from EXP-031.
assert.deepEqual(exp034.cameraOverride, exp031r.cameraOverride, 'near framing verbatim from EXP-031');
assert.deepEqual(exp034.performance.shots.map(s => s.camera), exp031r.performance.shots.map(s => s.camera), 'shot cameras verbatim from EXP-031');
assert.deepEqual(exp034.performance.shots.map(s => s.durationSec), exp031r.performance.shots.map(s => s.durationSec));
// The storeys law: t = 0.2 s per recorded floor (counting, not
// falling). Anchors from the measured distribution:
// - a 1-floor building ignites at 0.2 s (Gran Tokyo North Tower,
//   bldg_b5b4d7d4-a078-4ca9-8ec3-87e5bdc63cde, 202.3 m tall but ONE
//   recorded floor — the record is read as recorded);
// - 0 floors is a recorded value: ignites at the cycle start;
// - Gran Tokyo South Tower (bldg_cbea6733-379b-4490-b641-
//   a1e68192107d, 42 floors, the near-field maximum, ~284 m from
//   the station) ignites at 8.4 s, the cycle-A finale, 0.8 s after
//   the 38-floor group at 7.6 s;
// - the wide-field maximum (bldg_7aa9b49b-e1b4-4d50-96ff-
//   6893e645cdd9, 54 floors, Tsukida) ignites at 10.8 s — inside
//   the 12 s cycle (k = 0.25 would put it at 13.5 s and silently
//   truncate the law; that is why 0.2 was chosen).
assert.ok(Math.abs(tl034.storeysTimeSec(1, 0.2) - 0.2) < 1e-12, 'one floor ignites at 0.2s');
assert.equal(tl034.storeysTimeSec(0, 0.2), 0, 'zero floors ignite at the cycle start');
assert.ok(Math.abs(tl034.storeysTimeSec(42, 0.2) - 8.4) < 1e-9, 'the 42-floor near maximum ignites at 8.4s');
assert.ok(Math.abs(tl034.storeysTimeSec(38, 0.2) - 7.6) < 1e-9, 'the 38-floor group ignites at 7.6s');
assert.ok(Math.abs(tl034.storeysTimeSec(54, 0.2) - 10.8) < 1e-9, 'the 54-floor wide maximum ignites at 10.8s');
// The ruler disagreement, pinned on real features:
// - Gran Tokyo North Tower (202.3 m, 1 floor): storeys 0.2 s vs
//   height ~6.43 s — first by floors, nearly last by height.
// - bldg_dc5474c1-dd52-4e65-8ae8-912818c0358b (25.5 m, 38 floors):
//   storeys 7.6 s vs height ~2.28 s — the mirror image.
// - the district's tallest tower (bldg_25d370de-2c35-457b-b756-
//   3444a3d02eb3, 235.2 m) records NO floors (all detail attributes
//   null, EXP-033's NONE signature), so it never ignites in a
//   storeys cycle, and in a height cycle it ignites last, at
//   sqrt(48) ~ 6.93 s.
assert.ok(Math.abs(tl034.landingTimeSec(202.3, 9.8) - 6.4254) < 1e-3, 'the 202.3 m tower falls at ~6.43s in a height cycle');
assert.ok(Math.abs(tl034.landingTimeSec(25.5, 9.8) - 2.2810) < 1e-3, 'the 25.5 m / 38-floor building falls at ~2.28s in a height cycle');
assert.ok(Math.abs(tl034.landingTimeSec(235.2, 9.8) - Math.sqrt(48)) < 1e-9, 'the 235.2 m tower falls last at sqrt(48) in a height cycle');
// Cycle clock and axis alternation: 24 s loop, two 12 s cycles —
// cycle 0 reads by storeys, cycle 1 by height, the loop wrap
// restarts the storeys reading.
for (const [e, cyc, el, axis] of [[0, 0, 0, 'storeys'], [8.4, 0, 8.4, 'storeys'], [11.99, 0, 11.99, 'storeys'], [12, 1, 0, 'height'], [18.93, 1, 6.93, 'height'], [23.5, 1, 11.5, 'height'], [24, 0, 0, 'storeys'], [36, 1, 0, 'height']]) {
  const frame = tl034.stageFrame(exp034, e);
  assert.equal(frame.floorsCycle, cyc, `floors cycle at ${e}s`);
  assert.ok(Math.abs(frame.floorsElapsed - el) < 1e-9, `floors elapsed at ${e}s`);
  assert.equal(frame.floorsAxis, axis, `floors axis at ${e}s`);
}
assert.equal(tl034.stageFrame(exp031r, 5).floorsElapsed, undefined, 'control recipe exposes no floors state');
assert.equal(tl034.stageFrame(exp033, 5).floorsElapsed, undefined, 'control recipe exposes no floors state');
assert.equal(tl034.stageFrame(performances.find(r => r.id === 'exp028-sound-front'), 5).floorsElapsed, undefined, 'control recipe exposes no floors state');
// Viewer wiring: the shared laws, the truthful lit set, and the
// axis-named caption.
assert.ok(viewer.includes('storeysTimeSec(axisValue, fl.secPerFloor)'), 'viewer keys storeys ignitions on the stage.ts law');
assert.ok(viewer.includes('landingTimeSec(axisValue, fl.g)'), 'viewer keys height ignitions on the EXP-031 law');
assert.ok(viewer.includes('floorsLitSet'), 'viewer counts ignited features truthfully');
assert.ok(viewer.includes('階数で読む') && viewer.includes('高さで読み直す'), 'caption names the active ruler');
console.log('PASS: EXP-034 two rulers (storeys law anchors, ruler disagreement pinned, cycle/axis clock, controls untouched)');

// EXP-035 contract: the camera-relative gate is opt-in, its centre
// and its inside/outside test are the single pure implementations
// in stage.ts (cameraGroundPoint / withinRadius, shared with the
// viewer), the centre is derived from the INTERPOLATED stage camera
// (never re-interpolated in the viewer), and the camera path is the
// measured closed loop pinned below. The gate anchors are REAL
// features from the tileset census in EXP-035.md (Chiyoda + Chuo
// leaf B3DMs, 28,174 buildings), measured from the B keyframe's
// camera ground point (139.77423, 35.67472).
const tl035 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, cameraGroundPoint, withinRadius, sightLineFromCamera});');
const exp035 = performances.find(r => r.id === 'exp035-radius');
assert.ok(exp035, 'exp035-radius performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp035.performance.radius)), { radiusM: 800, flashSec: 0.45 });
assert.equal(exp035.performance.clouds, 'off');
assert.equal(exp035.time, 'night');
// The path is a closed loop: cameraOverride is the A keyframe and
// shot 3 returns to it exactly, so the loop wraps without a cut.
const keyA035 = { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 };
const keyB035 = { lng: 139.7671, lat: 35.6812, distance: 1500, heading: 318, pitch: -50 };
const keyC035 = { lng: 139.7585, lat: 35.6878, distance: 1400, heading: 295, pitch: -50 };
assert.deepEqual(JSON.parse(JSON.stringify(exp035.cameraOverride)), keyA035, 'cameraOverride is the A keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp035.performance.shots.map(s => s.camera))), [keyB035, keyC035, keyA035], 'shot keyframes pinned (A -> B -> C -> A)');
assert.deepEqual(JSON.parse(JSON.stringify(exp035.performance.shots.map(s => s.durationSec))), [8, 8, 8]);
// Ground-point derivation at the B keyframe: distance 1500,
// pitch -50 deg -> height 1500 x sin(50 deg) = 1149.1 m, horizontal
// offset 1500 x cos(50 deg) = 964.2 m behind the station target.
const camB035 = { ...timeline.PLACES.tokyo.camera, ...keyB035 };
const groundB035 = tl035.cameraGroundPoint(camB035);
assert.ok(Math.abs(groundB035.height - 1149.1) < 0.5, `camera height ${groundB035.height}`);
assert.ok(Math.abs(groundB035.horiz - 964.2) < 0.5, `horizontal offset ${groundB035.horiz}`);
assert.ok(Math.abs(groundB035.lng - 139.77423) < 0.0001 && Math.abs(groundB035.lat - 35.67472) < 0.0001, `ground point ${groundB035.lng}, ${groundB035.lat}`);
// The derivation agrees with the shipped EXP-032 sight line when
// the target is the camera's own target (camE/camN are the ground
// point's offset from the target, in metres).
const sightB035 = tl035.sightLineFromCamera(camB035, camB035.lng, camB035.lat);
const kxB035 = 111320 * Math.cos(camB035.lat * Math.PI / 180);
assert.ok(Math.abs((groundB035.lng - camB035.lng) * kxB035 - sightB035.camE) < 1e-6, 'ground point E agrees with sightLineFromCamera');
assert.ok(Math.abs((groundB035.lat - camB035.lat) * 110540 - sightB035.camN) < 1e-6, 'ground point N agrees with sightLineFromCamera');
assert.ok(Math.abs(groundB035.height - sightB035.camH) < 1e-9, 'ground point height agrees with sightLineFromCamera');
// Gate anchors (withinRadius from ground B, R = 800): real
// features at measured distances — 18.9 m and 300.2 m inside, the
// district's tallest tower (235.2 m) inside at 668.1 m, a
// Nihonbashi building inside near the rim at 700.2 m, a Tsukiji
// building outside near the rim at 850.1 m, and Tokyo Station
// itself outside at 964.9 m (it enters the light mid-loop, below).
const wr035 = (x, y) => tl035.withinRadius(groundB035.lng, groundB035.lat, x, y, 800);
assert.equal(wr035(139.77423080343377, 35.67489069098842), true, 'bldg_c12e9ea4 (18.9 m) is inside');
assert.equal(wr035(139.77672259064167, 35.67651349406773), true, 'bldg_6cbd6c16 (300.2 m) is inside');
assert.equal(wr035(139.7690955618694, 35.67906639075454), true, 'the 235.2 m tower (668.1 m) is inside at the B keyframe');
assert.equal(wr035(139.78031238122725, 35.678639252272326), true, 'bldg_10dc0890 (700.2 m) is inside near the rim');
assert.equal(wr035(139.7738647199803, 35.66703516997018), false, 'bldg_755e1543 (850.1 m) is outside near the rim');
assert.equal(wr035(139.76725119307451, 35.68132354731679), false, 'Tokyo Station (964.9 m) is outside at the B keyframe');
// No centroid: never inside.
assert.equal(tl035.withinRadius(groundB035.lng, groundB035.lat, undefined, undefined, 800), false, 'no centroid is never inside');
// Stage state: the centre comes from the interpolated camera — at
// 0 s it is the A keyframe's ground point, at 12 s it has travelled
// to the measured mid-leg position, and the closed loop wraps to
// the identical centre. The station feature, tested against each
// frame's own centre, is outside at 0 s and inside at 14 s (the
// disc passes over the station mid-loop, EXP-035.md).
const frame035a = tl035.stageFrame(exp035, 0);
const groundA035 = tl035.cameraGroundPoint({ ...timeline.PLACES.tokyo.camera, ...keyA035 });
assert.ok(Math.abs(frame035a.radiusCenter.lng - groundA035.lng) < 1e-9 && Math.abs(frame035a.radiusCenter.lat - groundA035.lat) < 1e-9, 'centre at 0 s is the A ground point');
assert.equal(frame035a.radiusElapsed, 0);
const frame035mid = tl035.stageFrame(exp035, 12);
assert.ok(Math.abs(frame035mid.radiusCenter.lng - 139.77109) < 0.0005 && Math.abs(frame035mid.radiusCenter.lat - 35.67948) < 0.0005, `centre at 12 s ${frame035mid.radiusCenter.lng}, ${frame035mid.radiusCenter.lat}`);
assert.equal(frame035mid.radiusElapsed, 12);
assert.deepEqual(tl035.stageFrame(exp035, 24).radiusCenter, frame035a.radiusCenter, 'closed loop wraps to the identical centre');
assert.equal(tl035.withinRadius(frame035a.radiusCenter.lng, frame035a.radiusCenter.lat, 139.76725119307451, 35.68132354731679, 800), false, 'station outside the disc at 0 s');
const frame035st = tl035.stageFrame(exp035, 14);
assert.equal(tl035.withinRadius(frame035st.radiusCenter.lng, frame035st.radiusCenter.lat, 139.76725119307451, 35.68132354731679, 800), true, 'station inside the disc at 14 s');
// Control recipes never expose radius state.
assert.equal(tl035.stageFrame(exp031r, 5).radiusCenter, undefined, 'control recipe exposes no radius centre');
assert.equal(tl035.stageFrame(exp034, 5).radiusCenter, undefined, 'control recipe exposes no radius centre');
assert.equal(tl035.stageFrame(performances.find(r => r.id === 'exp028-sound-front'), 5).radiusElapsed, undefined, 'control recipe exposes no radius clock');
// Viewer wiring: the shared gate, the truthful lit set, the entry
// state, and the radius caption.
assert.ok(viewer.includes('withinRadius('), 'viewer wires the shared gate');
assert.ok(viewer.includes('radiusLitSet'), 'viewer counts currently-lit features truthfully');
assert.ok(viewer.includes('radiusEnteredMap'), 'viewer tracks per-feature entry for the flash');
assert.ok(viewer.includes('灯りはカメラから半径'), 'caption states the rule and the radius');
console.log('PASS: EXP-035 camera-relative gate (ground-point derivation, real-feature anchors, closed-loop path pinned, controls untouched)');
// EXP-036 contract: the usage rotation is opt-in, its phase clock
// is the single pure implementation in stage.ts (usagePhaseAt,
// shared with the viewer), exactly one category is active at any
// moment, and the anchors are REAL features from the tileset
// census in EXP-036.md (Chiyoda + Chuo leaf B3DMs, 28,098
// buildings within 3000 m of the station by centroid distance).
const tl036 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, usagePhaseAt});');
const exp036 = performances.find(r => r.id === 'exp036-usage');
assert.ok(exp036, 'exp036-usage performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp036.performance.usage)), { categories: ['業務施設', '住宅', '共同住宅', '商業施設', '店舗等併用住宅', '運輸倉庫施設'], phaseSec: 4, flashSec: 0.45 });
assert.equal(exp036.performance.clouds, 'off');
assert.equal(exp036.time, 'night');
// The framing is EXP-031's wide framing frozen: cameraOverride and
// every shot are the identical keyframe, so the loop never moves.
const key036 = { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 };
assert.deepEqual(JSON.parse(JSON.stringify(exp036.cameraOverride)), key036, 'cameraOverride is the frozen wide keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp036.performance.shots.map(s => s.camera))), [key036, key036, key036], 'all shots frozen on the wide keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp036.performance.shots.map(s => s.durationSec))), [8, 8, 8]);
// Phase clock: six phases of 4 s tile the 24 s loop exactly, with
// no gap and no overlap — at every instant exactly one index is
// active, and the wrap returns to phase 0.
for (let e = 0; e < 24; e += 0.25) {
  const ph = tl036.usagePhaseAt(e, 6, 4);
  assert.equal(ph.index, Math.floor(e / 4), `phase index at ${e}s`);
  assert.ok(ph.phaseElapsed >= 0 && ph.phaseElapsed < 4, `phase elapsed at ${e}s`);
}
const wrap036 = tl036.usagePhaseAt(24, 6, 4);
assert.equal(wrap036.index, 0, 'the rotation wraps with the loop');
assert.equal(wrap036.phaseElapsed, 0, 'the rotation wraps with the loop');
assert.equal(tl036.usagePhaseAt(23.999, 6, 4).index, 5, 'the last phase runs to the seam');
// Stage state: the active category at each phase's midpoint is the
// recipe's category in order, and stageFrame at 24 s equals 0 s.
const cats036 = exp036.performance.usage.categories;
for (let i = 0; i < 6; i++) {
  const fr = tl036.stageFrame(exp036, i * 4 + 2);
  assert.equal(fr.usageIndex, i, `phase ${i} index`);
  assert.equal(fr.usageCategory, cats036[i], `phase ${i} category`);
  assert.equal(fr.usageElapsed, 2, `phase ${i} elapsed`);
}
assert.equal(tl036.stageFrame(exp036, 24).usageCategory, cats036[0], 'loop wrap restarts the rotation');
// Real-feature anchors: one representative building per shown
// category (usage as recorded in the census). Each anchor's usage
// equals exactly one phase's category — so it is lit in that
// phase and dark in every other — and Tokyo Station itself
// (bldg_ee9399f7, usage 運輸倉庫施設) is the final phase's anchor.
const anchors036 = [
  ['bldg_eac91745-fb36-49d7-972d-032abcc8a745', '業務施設', 211.6, 'the tallest office (Akashicho)'],
  ['bldg_429c881f-3930-406d-9612-67f154b69337', '住宅', 34.7, 'the tallest house (Sotokanda)'],
  ['bldg_fdcee253-7ae9-43a1-a69d-f220b83b94e8', '共同住宅', 203.5, 'the tallest apartment tower (Kachidoki)'],
  ['bldg_f0028aa3-e666-4608-8b70-4e981a45d6b5', '商業施設', 205.2, 'the tallest commercial building (Marunouchi)'],
  ['bldg_45237837-9f44-4e96-a489-aad446f1d740', '店舗等併用住宅', 141.8, 'the tallest shop-house (Ningyocho)'],
  ['bldg_ee9399f7-2000-42f7-b2d3-1442504b4374', '運輸倉庫施設', 18.6, 'Tokyo Station itself'],
];
for (const [id, usage] of anchors036) {
  const litPhases = cats036.filter(c => c === usage);
  assert.equal(litPhases.length, 1, `${id} (${usage}) lights in exactly one phase`);
}
// The honest missingness: the district's tallest tower
// (bldg_25d370de, 235.2 m) has usage null in the census, and null
// is not a category — nor is the explicit 不明, nor any of the six
// omitted categories. None of them can ever be the active
// category, so none can ever light.
for (const never of [null, '不明', '文教厚生施設', '作業所併用住宅', '官公庁施設', '宿泊施設', '供給処理施設', '工場']) {
  assert.ok(!cats036.includes(never), `${never} is never shown`);
}
// Control recipes never expose usage state.
assert.equal(tl036.stageFrame(exp031r, 5).usageCategory, undefined, 'control recipe exposes no usage category');
assert.equal(tl036.stageFrame(exp034, 5).usageIndex, undefined, 'control recipe exposes no usage index');
assert.equal(tl036.stageFrame(performances.find(r => r.id === 'exp035-radius'), 5).usageElapsed, undefined, 'control recipe exposes no usage clock');
// Viewer wiring: the shared phase clock's published state, the
// strict usage comparison, the truthful per-phase lit set, and
// the captions (per-phase name + count; the final phase names the
// omission).
assert.ok(viewer.includes('usagePhaseAt') || viewer.includes('usageCategoryNow'), 'viewer consumes the published usage state');
assert.ok(viewer.includes('p?.["bldg:usage"] !== usageCategoryNow'), 'viewer lights only the active usage');
assert.ok(viewer.includes('usageLitSet'), 'viewer counts the active category truthfully');
assert.ok(viewer.includes('残り6用途と、用途の記録がない棟は光らない'), 'final caption names the omission honestly');
console.log('PASS: EXP-036 usage rotation (phase clock pinned, real-feature anchors, never-lit set pinned, controls untouched)');

// EXP-037 contract: the skyline is opt-in (performance.skyline +
// performance.voidGround), its step clock and per-feature state
// are the single pure implementations in stage.ts (skylinePhaseAt
// / skylineStateAt, shared with the viewer), the thresholds are
// the census-measured descent of EXP-037.md (wide field <=3000 m:
// cumulative >=200 m 10 / >=150 m 52 / >=100 m 156 / >=75 m 245 /
// >=60 m 406 / >=50 m 698), and the void switch touches ONLY this
// recipe — every other recipe keeps its time preset's groundTint.
const tl037 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, skylinePhaseAt, skylineStateAt, RECIPES});');
const exp037 = performances.find(r => r.id === 'exp037-skyline');
assert.ok(exp037, 'exp037-skyline performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp037.performance.skyline)), { thresholds: [200, 150, 100, 75, 60, 50], stepSec: 4, flashSec: 0.45 });
assert.equal(exp037.performance.voidGround, true, 'exp037 opts into the void ground');
// The void began as this recipe's alone; EXP-039's volume ridge
// legitimately shares the voidGround opt-in (its prisms stand in
// the same void — EXP-039.md), EXP-044's storeys terrain
// shares it too (the same void, the mechanism's second quantity
// — EXP-044.md), EXP-050's storeys map shares it as well
// (the same void, the same quantity's flat channel —
// EXP-050.md), and EXP-051's usage ridge shares it again (the
// same void, the volume field split by usage — EXP-051.md), and
// EXP-052's radius ridge shares it once more (the same void, the
// volume field gated by the camera's radius — EXP-052.md), and
// EXP-055's Shinjuku storeys map shares it again (the same void,
// the storeys field's second field — EXP-055.md), and
// EXP-056's tallest map shares it once more (the same void,
// the same field's third quantity — EXP-056.md), and
// EXP-058's calendar ridge shares it again (the same void,
// the same field under the calendar's standing rule —
// EXP-058.md), and
// EXP-059's lens ridge shares it once more (the same void, the
// volume field inside two walkers' overlap — EXP-059.md), and
// EXP-062's Shinjuku tallest map shares it once more (the same
// void, the storeys field's second quantity on its second
// field — EXP-062.md), so the pin
// now names exactly the eleven void recipes. skyline
// remains exp037's alone, and no other recipe's ground or
// behaviour can change (the regression pin for the spike).
for (const r of tl037.RECIPES) {
  if (r.id === 'exp037-skyline' || r.id === 'exp039-volume-ridge' || r.id === 'exp044-storeys-terrain' || r.id === 'exp050-storeys-map' || r.id === 'exp051-usage-ridge' || r.id === 'exp052-radius-ridge' || r.id === 'exp055-shinjuku-storeys' || r.id === 'exp056-tallest-map' || r.id === 'exp058-calendar-ridge' || r.id === 'exp059-lens' || r.id === 'exp062-shinjuku-tallest') continue;
  assert.equal(r.performance?.voidGround, undefined, `${r.id} must not set voidGround`);
  assert.equal(r.performance?.skyline, undefined, `${r.id} must not set skyline`);
}
// Viewer wiring for the void: the raster tint is the flag's zero
// or the time preset's groundTint — the only ground change.
assert.ok(viewer.includes('recipe.performance?.voidGround ? 0x000000 : time.groundTint'), 'viewer zeroes the ground tint only for voidGround recipes');
// Step clock: six steps of 4 s tile the 24 s loop exactly, with
// the boundary on the new step, and wrap back to step 0.
for (let e = 0; e < 24; e += 0.25) {
  const st = tl037.skylinePhaseAt(e, 6, 4);
  assert.equal(st.index, Math.floor(e / 4), `step index at ${e}s`);
  assert.ok(Math.abs(st.stepElapsed - (e % 4)) < 1e-9, `step elapsed at ${e}s`);
}
const wrap037 = tl037.skylinePhaseAt(24, 6, 4);
assert.equal(wrap037.index, 0, 'loop wraps to step 0');
assert.equal(wrap037.stepElapsed, 0, 'loop wraps to step elapsed 0');
assert.equal(tl037.skylinePhaseAt(23.999, 6, 4).index, 5, 'last step holds to the seam');
// stageFrame publishes the descending threshold sequence and the
// step clock across the loop.
const seq037 = [0, 4, 8, 12, 16, 20].map(s => tl037.stageFrame(exp037, s + 0.1).skylineThreshold);
assert.deepEqual(seq037, [200, 150, 100, 75, 60, 50], 'threshold descends 200 -> 50 across the loop');
assert.equal(tl037.stageFrame(exp037, 24.1).skylineThreshold, 200, 'wrap restarts the descent at 200 m');
assert.equal(tl037.stageFrame(exp037, 8.2).skylineIndex, 2);
assert.ok(Math.abs(tl037.stageFrame(exp037, 8.2).skylineElapsed - 0.2) < 1e-9);
// Real-feature anchors (census heights, EXP-037.md): the state
// function against the recipe's actual thresholds.
// - The district's tallest tower (bldg_25d370de, 235.2 m) is
//   admitted at step 0: flashes at the step's start, then lit for
//   the whole loop, never re-flashing at later steps.
const TH037 = [200, 150, 100, 75, 60, 50];
assert.equal(tl037.skylineStateAt(235.2, TH037, 0, 0.2, 0.45), 'flash', 'tallest tower flashes on admission at step 0');
assert.equal(tl037.skylineStateAt(235.2, TH037, 0, 0.46, 0.45), 'lit', 'tallest tower settles after flashSec');
assert.equal(tl037.skylineStateAt(235.2, TH037, 3, 0.2, 0.45), 'lit', 'tallest tower never re-flashes at later steps');
assert.equal(tl037.skylineStateAt(235.2, TH037, 5, 3.9, 0.45), 'lit', 'tallest tower lit at the final step');
// - A 129.5 m tower (bldg_b3f4c119) is dark through the 200/150 m
//   steps and admitted at the 100 m step.
assert.equal(tl037.skylineStateAt(129.5, TH037, 0, 1, 0.45), 'dark');
assert.equal(tl037.skylineStateAt(129.5, TH037, 1, 1, 0.45), 'dark');
assert.equal(tl037.skylineStateAt(129.5, TH037, 2, 0.2, 0.45), 'flash', '129.5 m tower admitted at the 100 m step');
assert.equal(tl037.skylineStateAt(129.5, TH037, 2, 1, 0.45), 'lit');
// - A 67.0 m building (bldg_aba9926d) waits for the 60 m step; a
//   51.9 m building (bldg_2f7fb7d8) lights ONLY at the last step.
assert.equal(tl037.skylineStateAt(67.0, TH037, 3, 1, 0.45), 'dark');
assert.equal(tl037.skylineStateAt(67.0, TH037, 4, 0.2, 0.45), 'flash', '67 m building admitted at the 60 m step');
assert.equal(tl037.skylineStateAt(51.9, TH037, 4, 1, 0.45), 'dark', '51.9 m building still dark at the 60 m step');
assert.equal(tl037.skylineStateAt(51.9, TH037, 5, 0.2, 0.45), 'flash', '51.9 m building admitted only at the last step');
assert.equal(tl037.skylineStateAt(51.9, TH037, 5, 3.9, 0.45), 'lit');
// - Below the final threshold (29.7 m, bldg_ce8048fb) and with no
//   measured height at all (bldg_577c07aa, null): dark at EVERY
//   step — the descent's honesty.
for (let i = 0; i < 6; i++) {
  assert.equal(tl037.skylineStateAt(29.7, TH037, i, 0.2, 0.45), 'dark', `29.7 m building dark at step ${i}`);
  assert.equal(tl037.skylineStateAt(null, TH037, i, 0.2, 0.45), 'dark', `null height dark at step ${i}`);
  assert.equal(tl037.skylineStateAt(undefined, TH037, i, 0.2, 0.45), 'dark', `missing height dark at step ${i}`);
}
// Control recipes never expose skyline state.
assert.equal(tl037.stageFrame(exp031r, 5).skylineThreshold, undefined, 'control recipe exposes no skyline threshold');
assert.equal(tl037.stageFrame(exp036, 5).skylineIndex, undefined, 'control recipe exposes no skyline index');
assert.equal(tl037.stageFrame(exp034, 5).skylineElapsed, undefined, 'control recipe exposes no skyline clock');
// Viewer wiring: the shared state function, the truthful
// per-step lit set, and the caption (threshold + count).
assert.ok(viewer.includes('skylineStateAt'), 'viewer uses the shared skyline state function');
assert.ok(viewer.includes('skylineLitSet'), 'viewer counts the lit set truthfully');
assert.ok(viewer.includes('稜線 — ${frame.skylineThreshold}m以上 ${skylineLitSet.size}棟'), 'caption names the threshold and the count');
console.log('PASS: EXP-037 skyline (void opt-in pinned to one recipe, step clock pinned, real-feature anchors, controls untouched)');

// EXP-038 contract: the volume piece is opt-in (performance.volume),
// its mapping and clock are the single pure implementations in
// stage.ts (volumeOf / brightnessForLog / volumePhaseAt, shared with
// the viewer), the normalisation anchors are the census-measured
// log-medians of EXP-038.md (field <=3000 m, both records present
// n=24,795: log10 volume median 3.19, log10 height median 1.25), and
// the ground stays the PHOTO — exp038 does NOT opt into voidGround
// (that was EXP-037's stage picture; the decision is in EXP-038.md).
const tl038 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, volumeOf, brightnessForLog, volumePhaseAt, RECIPES});');
const exp038 = performances.find(r => r.id === 'exp038-volume');
assert.ok(exp038, 'exp038-volume performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp038.performance.volume)), { cycleSec: 12, fadeSec: 1.5, volRefLog: 3.19, heightRefLog: 1.25, refIntensity: 0.32, volSlope: 0.226, heightSlope: 0.634, minIntensity: 0.1, capIntensity: 1 });
assert.equal(exp038.performance.voidGround, undefined, 'exp038 keeps the photo ground (no voidGround)');
// The volume flag is this recipe's alone: no other recipe sets it,
// so no other recipe's behaviour can change.
for (const r of tl038.RECIPES) {
  if (r.id === 'exp038-volume') continue;
  assert.equal(r.performance?.volume, undefined, `${r.id} must not set volume`);
}
// volumeOf: the product exists only when BOTH records exist and
// are positive. The district's tallest tower (bldg_25d370de,
// 235.2 m, roof record null) has NO volume — it never lights
// under either reading.
assert.ok(Math.abs(tl038.volumeOf(15495.4279, 60.9) - 943671.6) < 0.5, 'volume is roof x height');
assert.equal(tl038.volumeOf(null, 235.2), null, 'tallest tower: height without a roof record has no volume');
assert.equal(tl038.volumeOf(5000, null), null, 'roof without a height record has no volume');
assert.equal(tl038.volumeOf(undefined, 30), null);
assert.equal(tl038.volumeOf(0, 30), null, 'zero roof is no volume');
assert.equal(tl038.volumeOf(100, -3), null, 'negative height is no volume');
// The two-readings clock: 12 s cycles tile the 24 s loop; each
// cycle holds its pure reading, then blends toward the next over
// the final fadeSec (smoothstep: midpoint of the fade is 0.5).
const phase038 = (t) => tl038.volumePhaseAt(t, 12, 1.5);
assert.equal(phase038(0).cycle, 0); assert.equal(phase038(0).blend, 0);
assert.equal(phase038(10.4).cycle, 0); assert.equal(phase038(10.4).blend, 0, 'volume cycle holds pure until the fade');
assert.ok(Math.abs(phase038(11.25).blend - 0.5) < 1e-9, 'fade midpoint is 0.5');
assert.equal(phase038(12).cycle, 1); assert.equal(phase038(12).blend, 0, 'height cycle starts pure');
assert.equal(phase038(23.9).cycle, 1);
assert.ok(phase038(23.99).blend > 0.99, 'height cycle fades back at the seam');
assert.equal(phase038(24).cycle, 0); assert.equal(phase038(24).blend, 0, 'loop wraps to the volume reading');
// stageFrame publishes the height-reading weight (0 = pure
// volume, 1 = pure height) and the dominant reading's name,
// flipping at the weight's halfway.
assert.equal(tl038.stageFrame(exp038, 5).volumeWeight, 0, 'mid volume cycle: pure volume');
assert.equal(tl038.stageFrame(exp038, 5).volumeLabel, '体積');
assert.equal(tl038.stageFrame(exp038, 17).volumeWeight, 1, 'mid height cycle: pure height');
assert.equal(tl038.stageFrame(exp038, 17).volumeLabel, '高さ');
assert.ok(Math.abs(tl038.stageFrame(exp038, 11.25).volumeWeight - 0.5) < 1e-9, 'fade midpoint weight 0.5');
assert.ok(Math.abs(tl038.stageFrame(exp038, 23.25).volumeWeight - 0.5) < 1e-9, 'wrap fade midpoint weight 0.5');
assert.equal(tl038.stageFrame(exp038, 11.2).volumeLabel, '体積', 'volume keeps the name before the midpoint');
assert.equal(tl038.stageFrame(exp038, 11.3).volumeLabel, '高さ', 'height takes the name after the midpoint');
// Mapping anchors (census values, EXP-038.md; the recipe's own
// normalisation constants):
const V038 = exp038.performance.volume;
const intVol = (roof, h) => tl038.brightnessForLog(Math.log10(tl038.volumeOf(roof, h)), V038.volRefLog, V038.refIntensity, V038.volSlope, V038.minIntensity, V038.capIntensity);
const intH = (h) => tl038.brightnessForLog(Math.log10(h), V038.heightRefLog, V038.refIntensity, V038.heightSlope, V038.minIntensity, V038.capIntensity);
// - The wide low giant (bldg_55be59b9, Nihonbashi-Hongokucho:
//   roof 15,495.4 m2 x 60.9 m = 943,672 m3, volume rank 23 /
//   height rank 381 of 24,795) vs the thin tower by the station
//   (bldg_cbea6733, Marunouchi: 209.5 m, height rank 2, roof only
//   2,765.5 m2, volume rank 63). THE INVERSION: under the volume
//   reading the giant OUTSHINES the tower 149 m taller than it;
//   under the height reading the giant visibly recedes and the
//   tower reaches the top. Session-2 compressed mapping (CHECK 1
//   saturated at the session-1 constants — EXP-038.md): the
//   whole field now lands in [0.10, 1.00] with the median at
//   0.32, so these landings sit BELOW the display's clip point
//   and the swap can actually be read.
const giantA = intVol(15495.4279, 60.9), giantB = intH(60.9);
const towerA = intVol(2765.50346, 209.5), towerB = intH(209.5);
assert.ok(Math.abs(giantA - 0.95) < 0.01, `giant volume intensity ${giantA}`);
assert.ok(Math.abs(giantB - 0.66) < 0.01, `giant height intensity ${giantB}`);
assert.ok(Math.abs(towerA - 0.90) < 0.01, `tower volume intensity ${towerA}`);
assert.ok(Math.abs(towerB - 1.00) < 0.01, `tower height intensity ${towerB} (at the cap)`);
assert.ok(giantA > towerA, 'volume reading: the wide giant outshines the thin tower');
assert.ok(giantB < towerB, 'height reading: the order inverts');
// - The field's volume #1 (bldg_e10b086f, Kioicho: 22,322.6 m2 x
//   113.9 m = 2,542,545 m3, height rank only 113) caps the volume
//   reading and stays below the cap under height.
assert.equal(intVol(22322.60974, 113.9), 1, 'volume #1 caps the volume reading');
assert.ok(Math.abs(intH(113.9) - 0.83) < 0.01, 'volume #1 under the height reading');
// - The field's middle building sits at the anchor intensity
//   under both readings (the shared grammar): median volume
//   1,535.5 m3 -> ~0.32, median height 17.7 m -> ~0.32.
assert.ok(Math.abs(intVol(1535.5 / 17.7, 17.7) - 0.32) < 0.01, 'median volume at the anchor intensity');
assert.ok(Math.abs(intH(17.7) - 0.32) < 0.01, 'median height at the anchor intensity');
// - The smallest recorded volume (7.3 m3) sits at the floor:
//   faint, but not zero — every building in the population is
//   present in the field.
assert.equal(intVol(7.3 / 3, 3), 0.1, 'smallest volume at the intensity floor');
// Control recipes never expose volume state.
assert.equal(tl038.stageFrame(exp031r, 5).volumeWeight, undefined, 'control recipe exposes no volume weight');
assert.equal(tl038.stageFrame(exp037, 5).volumeLabel, undefined, 'control recipe exposes no volume label');
assert.equal(tl038.stageFrame(exp036, 5).volumeCycle, undefined, 'control recipe exposes no volume cycle');
// Viewer wiring: the shared mapping functions, the population
// set, and the captions (each names the reading in force).
assert.ok(viewer.includes('volumeOf'), 'viewer uses the shared volume function');
assert.ok(viewer.includes('brightnessForLog'), 'viewer uses the shared brightness map');
assert.ok(viewer.includes('volumePopSet'), 'viewer counts the population truthfully');
assert.ok(viewer.includes('明るさ ＝ 体積（屋根面積 × 高さ）'), 'caption names the volume reading');
assert.ok(viewer.includes('明るさ ＝ 高さ · 体積の分かる'), 'caption names the height reading and the fixed population');
console.log('PASS: EXP-038 volume (two readings pinned, mapping anchors = the census inversion, null-volume set dark, controls untouched)');

// EXP-039 SPIKE contract (static only — rendering is NOT established
// by this test; the spike's visual CHECK is separate, EXP-039.md):
// exactly one recipe carries the spikeMesh opt-in, the viewer wires
// registerMesh + addMesh for it, and the desc source is a real
// MeshDesc subclass computing geometry from the recipe's volume.
const spikeRecipes = manifest.recipes.filter(r => r.performance && r.performance.spikeMesh);
assert.equal(spikeRecipes.length, 1, 'exactly one spike recipe');
assert.equal(spikeRecipes[0].id, 'exp039-spike-prism');
assert.deepEqual(spikeRecipes[0].performance.spikeMesh, { volume: 2542545, radius: 60 });
const spikeMeshSrc = read('src/spikeMesh.ts');
assert.ok(spikeMeshSrc.includes('extends MeshDesc'), 'spike desc extends the SDK MeshDesc');
assert.ok(spikeMeshSrc.includes('createMesh()'), 'spike desc implements createMesh');
assert.ok(spikeMeshSrc.includes('volume / (Math.PI * radius * radius)'), 'spike geometry is computed from the volume value');
assert.ok(viewer.includes('registerMesh("spikePrism", SpikePrismDesc as any)'), 'viewer registers the spike desc');
assert.ok(viewer.includes('recipe.performance?.spikeMesh'), 'viewer spike block is opt-in on the flag');
assert.ok(viewer.includes('heightReference: "terrain"'), 'spike prism is terrain-referenced');
console.log('PASS: EXP-039 spike (custom MeshDesc wired behind the spikeMesh opt-in; rendering unconfirmed)');

// EXP-039 PIECE contract: the volume ridge is opt-in
// (performance.volumeRidge), its flip clock is the single pure
// implementation in stage.ts (ridgeExtrudeAt, shared with the
// viewer via stageFrame), the buildings are NOT drawn for it
// (viewer skips the tilesets), the ground is the void
// (voidGround), and the caption's counts are the aggregation's
// own (src/volumeCells.ts, generated by
// scripts/aggregate_volume_cells.py from the EXP-033 census —
// the numbers EXP-039.md pre-registers).
const tl039 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, ridgeExtrudeAt, RECIPES});');
const exp039 = performances.find(r => r.id === 'exp039-volume-ridge');
assert.ok(exp039, 'exp039-volume-ridge performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp039.performance.volumeRidge)), { riseAtSec: 5, riseSec: 1.5, fallAtSec: 19, fallSec: 1.5 });
assert.equal(exp039.performance.voidGround, true, 'the ridge stands in the void');
assert.equal(exp039.performance.spikeMesh, undefined, 'the piece is not the spike');
// The volumeRidge flag is this recipe's alone.
for (const r of tl039.RECIPES) {
  if (r.id === 'exp039-volume-ridge') continue;
  assert.equal(r.performance?.volumeRidge, undefined, `${r.id} must not set volumeRidge`);
}
// The flip clock: flat map, smoothstep rise, hold, smoothstep
// sink, flat again — one global factor, exact at the seam.
const ridge = (t) => tl039.ridgeExtrudeAt(t, 24, 5, 1.5, 19, 1.5);
const ridgeIs = (t, extrude, phase) => { const r = ridge(t); assert.equal(r.extrude, extrude, `ridge(${t}).extrude`); assert.equal(r.phase, phase, `ridge(${t}).phase`); };
ridgeIs(0, 0, 'flat');
ridgeIs(4.9, 0, 'flat');
ridgeIs(5, 0, 'rise');
assert.ok(Math.abs(ridge(5.75).extrude - 0.5) < 1e-9, 'rise midpoint is 0.5 (smoothstep)');
ridgeIs(6.5, 1, 'hold');
ridgeIs(18.9, 1, 'hold');
ridgeIs(19, 1, 'fall');
assert.ok(Math.abs(ridge(19.75).extrude - 0.5) < 1e-9, 'fall midpoint is 0.5');
ridgeIs(20.5, 0, 'flat');
ridgeIs(24, 0, 'flat'); // loop wraps to the flat map
// stageFrame publishes the factor and the phase for the piece,
// and nothing for control recipes.
assert.equal(tl039.stageFrame(exp039, 2).ridgeExtrude, 0);
assert.equal(tl039.stageFrame(exp039, 2).ridgePhase, 'flat');
assert.equal(tl039.stageFrame(exp039, 12).ridgeExtrude, 1);
assert.equal(tl039.stageFrame(exp039, 12).ridgePhase, 'hold');
assert.equal(tl039.stageFrame(exp031r, 5).ridgeExtrude, undefined, 'control recipe exposes no ridge factor');
assert.equal(tl039.stageFrame(exp037, 5).ridgePhase, undefined, 'control recipe exposes no ridge phase');
// The aggregation module: the caption's numbers are THESE
// numbers (EXP-039.md pre-registration). Dark cells are exactly
// the under-threshold cells, they carry no height, and the
// tallest prism's drawn volume reproduces its cell's measured
// volume sum (height = volume / hexagon base area — the spike
// review's mandatory rule, never pi*r^2).
const cellsCode = stripTypeScriptTypes(read('src/volumeCells.ts')).replaceAll('export ', '');
const cellsMod = vm.runInNewContext(cellsCode + '\n({VOLUME_CELLS, VOLUME_RIDGE_META});');
const meta039 = cellsMod.VOLUME_RIDGE_META;
assert.equal(meta039.aggregatedBuildings, 27445, 'caption count: buildings aggregated');
assert.equal(meta039.excludedNoVolume, 3188, 'caption count: buildings with no volume record');
assert.equal(meta039.cellsTotal, 1173);
assert.equal(meta039.cellsStanding, 1023);
assert.equal(meta039.cellsFlatDark, 150);
assert.equal(meta039.coverageThreshold, 0.5);
assert.equal(meta039.h3Resolution, 10);
assert.equal(cellsMod.VOLUME_CELLS.length, meta039.cellsTotal);
const dark039 = cellsMod.VOLUME_CELLS.filter(c => c.dark === 1);
const standing039 = cellsMod.VOLUME_CELLS.filter(c => c.dark === 0);
assert.equal(dark039.length, meta039.cellsFlatDark);
assert.equal(standing039.length, meta039.cellsStanding);
for (const c of dark039) { assert.equal(c.h, 0, 'dark cell carries no height'); assert.ok(c.cov < 0.5, 'dark cell is under the coverage threshold'); }
for (const c of standing039) assert.ok(c.cov >= 0.5, 'standing cell meets the coverage threshold');
const tallest039 = standing039.reduce((a, b) => (b.h > a.h ? b : a));
assert.equal(tallest039.h, meta039.maxHeightM);
assert.equal(tallest039.h, 219.6, 'tallest cell: Otemachi, 219.6 m');
assert.equal(tallest039.v, 2560042, 'tallest cell volume = the Otemachi 3-building sum (the census #1 building is outside the 2800m area)');
const ring039 = tallest039.ring;
let area039 = 0;
for (let i = 0; i < ring039.length; i++) { const [x1, z1] = ring039[i]; const [x2, z2] = ring039[(i + 1) % ring039.length]; area039 += x1 * z2 - x2 * z1; }
area039 = Math.abs(area039 / 2);
assert.ok(Math.abs(area039 * tallest039.h - tallest039.v) / tallest039.v < 0.01, 'prism volume == cell volume (hexagon base area, to module rounding)');
// Viewer + desc wiring: opt-in registration, no tilesets for the
// piece, the tick drives setExtrude, the caption publishes the
// aggregation counts, and the desc is a selective-effect MeshDesc
// whose height lives in the vertex shader.
assert.ok(viewer.includes('recipe.performance?.volumeRidge ? [] : place.tilesets'), 'viewer draws no buildings for the ridge');
assert.ok(viewer.includes('registerMesh("volumeRidge", VolumeRidgeDesc as any)'), 'viewer registers the ridge desc');
assert.ok(viewer.includes('ridgeMesh.ref.setExtrude(frame.ridgeExtrude)'), 'tick drives the flip through the handle ref');
assert.ok(viewer.includes('VOLUME_RIDGE_META.aggregatedBuildings'), 'caption publishes the aggregated count');
assert.ok(viewer.includes('VOLUME_RIDGE_META.excludedNoVolume'), 'caption publishes the excluded count');
const ridgeMeshSrc = read('src/volumeRidgeMesh.ts');
assert.ok(ridgeMeshSrc.includes('extends MeshDescWithSelectiveEffect'), 'ridge desc extends the selective-effect MeshDesc');
assert.ok(ridgeMeshSrc.includes('setupMaterialForMRT'), 'ridge material is MRT-wired for selective bloom');
assert.ok(ridgeMeshSrc.includes('setExtrude(v: number)'), 'ridge desc exposes the flip driver');
assert.ok(ridgeMeshSrc.includes('uExtrude'), 'height is decided in the vertex shader');
console.log('PASS: EXP-039 volume ridge (flip clock pinned, aggregation counts pinned, dark cells honest, no buildings drawn, controls untouched)');

// EXP-040 contract: the calendar piece is opt-in
// (performance.calendar), its day clock is the single pure
// implementation in stage.ts (calendarDayAt, shared with the
// viewer via stageFrame), the per-feature decision is stage.ts's
// calendarLit, and the baked month (src/lightingCalendar.ts,
// October 2026) is pinned for integrity — row count, sequential
// dates, a kind on every day, a real name on every "other" day,
// and the type counts the pre-registered month-selection rule in
// EXP-040.md records （粋 10 / 雅 8 / other 13, specials 4 =
// 12.9% <= 25%).
const tl040 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, calendarDayAt, calendarLit, RECIPES});');
const exp040 = performances.find(r => r.id === 'exp040-two-colours');
assert.ok(exp040, 'exp040-two-colours performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp040.performance.calendar)), { dayCount: 31, towerThresholdM: 100 });
assert.equal(exp040.performance.clouds, 'off');
assert.equal(exp040.time, 'night');
assert.equal(exp040.performance.voidGround, undefined, 'the photo ground stays (dark days read against it)');
// The framing is EXP-036's frozen wide verbatim: cameraOverride
// and every shot are the identical keyframe, so the frame never
// moves and the day states compare in one fixed picture.
const key040 = { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 };
assert.deepEqual(JSON.parse(JSON.stringify(exp040.cameraOverride)), key040, 'cameraOverride is the frozen wide keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp040.performance.shots.map(s => s.camera))), [key040, key040, key040], 'all shots frozen on the wide keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp040.performance.shots.map(s => s.durationSec))), [8, 8, 8]);
assert.deepEqual(JSON.parse(JSON.stringify(exp040.cameraOverride)), JSON.parse(JSON.stringify(exp036.cameraOverride)), 'framing verbatim from EXP-036');
// The calendar flag is this recipe's alone.
for (const r of tl040.RECIPES) {
  if (r.id === 'exp040-two-colours') continue;
  assert.equal(r.performance?.calendar, undefined, `${r.id} must not set calendar`);
}
// Day clock: 31 hard cuts tile the 24 s loop exactly — day k
// starts at k x 24/31 s (no crossfade, no gap), the last day
// runs to the seam, and the wrap returns to day 0.
const daySec040 = 24 / 31;
for (let k = 0; k < 31; k++) {
  const at = tl040.calendarDayAt(k * daySec040, 24, 31);
  assert.equal(at.index, k, `day ${k} starts at its nominal second`);
  assert.ok(at.dayElapsed >= 0 && at.dayElapsed < 1e-6, `day ${k} elapsed ~0 at its start`);
  assert.equal(tl040.calendarDayAt(k * daySec040 + daySec040 / 2, 24, 31).index, k, `day ${k} holds mid-day`);
  if (k > 0) assert.equal(tl040.calendarDayAt(k * daySec040 - 0.01, 24, 31).index, k - 1, `day ${k} does not start early`);
}
assert.equal(tl040.calendarDayAt(23.999, 24, 31).index, 30, 'the last day runs to the seam');
assert.equal(tl040.calendarDayAt(24, 24, 31).index, 0, 'the clock wraps to day 0');
// Stage state: stageFrame publishes the day index through the
// month in order and wraps at the seam; control recipes expose
// no calendar state.
for (let k = 0; k < 31; k++) assert.equal(tl040.stageFrame(exp040, k * daySec040 + 0.1).calendarIndex, k, `stage day ${k}`);
assert.equal(tl040.stageFrame(exp040, 24).calendarIndex, 0, 'loop wrap returns to Oct 1');
assert.equal(tl040.stageFrame(exp036, 5).calendarIndex, undefined, 'control recipe exposes no calendar index');
assert.equal(tl040.stageFrame(exp039, 5).calendarElapsed, undefined, 'control recipe exposes no calendar clock');
// Per-feature law (stage.ts's calendarLit) on REAL census
// features (EXP-033 census scratch, EXP-040.md): the stratum
// boundary is the measured one — the lowest >=100 m building is
// 100.1 m, the highest below is 99.9 m.
assert.equal(tl040.calendarLit('miyabi', 235.2, 100), true, 'the 235.2 m tower (bldg_25d370de) is in the stratum');
assert.equal(tl040.calendarLit('miyabi', 100.1, 100), true, 'the lowest >=100 m building (bldg_90245bdd, 100.1 m) lights');
assert.equal(tl040.calendarLit('miyabi', 99.9, 100), false, 'the highest <100 m building (bldg_142417a7, 99.9 m) stays dark');
assert.equal(tl040.calendarLit('miyabi', 18.6, 100), false, 'Tokyo Station (18.6 m) stays dark on 雅 days');
assert.equal(tl040.calendarLit('miyabi', null, 100), false, 'no measured height never enters the stratum');
assert.equal(tl040.calendarLit('miyabi', undefined, 100), false, 'missing height never enters the stratum');
// 粋 days light EVERY building — including the height-less ones
// (the asymmetry EXP-040.md specifies: full portrait vs stratum).
assert.equal(tl040.calendarLit('iki', 18.6, 100), true, 'Tokyo Station lights on 粋 days');
assert.equal(tl040.calendarLit('iki', null, 100), true, 'height-less buildings light on 粋 days');
assert.equal(tl040.calendarLit('iki', 235.2, 100), true, 'the tallest tower lights on 粋 days');
// Other days light NOTHING, whatever the building.
for (const h of [235.2, 100.1, 18.6, null]) assert.equal(tl040.calendarLit('other', h, 100), false, `other day: ${h} stays dark`);
// The baked table: integrity pins (EXP-040.md). The module is
// evaluated directly, like EXP-039's volumeCells.
const calCode = stripTypeScriptTypes(read('src/lightingCalendar.ts')).replaceAll('export ', '');
const calMod = vm.runInNewContext(calCode + '\n({LIGHTING_CALENDAR_2026_10, LIGHTING_CALENDAR_META});');
const table040 = calMod.LIGHTING_CALENDAR_2026_10;
const meta040 = calMod.LIGHTING_CALENDAR_META;
assert.equal(meta040.sourceUrl, 'https://www.tokyo-skytree.jp/enjoy/lighting/', 'the resolved official schedule URL is pinned');
assert.equal(meta040.retrieved, '2026-12-02', 'the retrieval date is pinned');
assert.equal(meta040.year, 2026); assert.equal(meta040.month, 10);
assert.equal(table040.length, 31, 'one row per day of October 2026');
assert.equal(table040.length, meta040.daysInMonth, 'row count == days in month');
for (let d = 0; d < 31; d++) {
  const row = table040[d];
  assert.equal(row.date, `2026-10-${String(d + 1).padStart(2, '0')}`, `row ${d} is Oct ${d + 1}, in order`);
  assert.ok(['iki', 'miyabi', 'other'].includes(row.kind), `row ${d} has a kind`);
  if (row.kind === 'other') assert.ok(typeof row.name === 'string' && row.name.length > 0, `other day ${row.date} names its real lighting`);
}
const counts040 = { iki: 0, miyabi: 0, other: 0 };
for (const row of table040) counts040[row.kind]++;
assert.deepEqual(counts040, { iki: 10, miyabi: 8, other: 13 }, 'type counts match the selection-rule record');
assert.deepEqual(JSON.parse(JSON.stringify(meta040.counts)), counts040, 'module header counts match the table');
// The selection rule itself （粋 >= 8, 雅 >= 8, 幟+special >= 2,
// specials <= 25%): the special days are exactly the four
// officially announced ones; the other nine "other" days are 幟.
const specials040 = table040.filter(r => r.kind === 'other' && r.name !== '幟');
assert.deepEqual(JSON.parse(JSON.stringify(specials040.map(r => r.date))), ['2026-10-01', '2026-10-28', '2026-10-29', '2026-10-31'], 'the four announced special days');
assert.equal(table040.filter(r => r.kind === 'other' && r.name === '幟').length, 9, 'nine 幟 days');
assert.ok(counts040.iki >= 8 && counts040.miyabi >= 8 && counts040.other >= 2, 'selection rule: minima');
assert.ok(specials040.length / table040.length <= 0.25, 'selection rule: specials <= 25%');
// Rotation spot checks (the anchor reconstruction, EXP-040.md):
// Oct 3 is the month's first 粋 day, Oct 23 a 幟 day, Oct 30 粋.
assert.equal(table040[2].kind, 'iki', 'Oct 3 = 粋');
assert.equal(table040[3].kind, 'miyabi', 'Oct 4 = 雅');
assert.deepEqual(JSON.parse(JSON.stringify(table040[22])), { date: '2026-10-23', kind: 'other', name: '幟' }, 'Oct 23 = 幟');
assert.equal(table040[29].kind, 'iki', 'Oct 30 = 粋');
// Viewer wiring: the tick reads the baked table, the style keys
// on the shared calendarLit law, the lit set is counted
// truthfully, and the captions carry the doc's exact honesty
// strings (the real name on dark days + the standing subtitle).
assert.ok(viewer.includes('LIGHTING_CALENDAR_2026_10'), 'viewer reads the baked calendar table');
assert.ok(viewer.includes('calendarLit(calendarKindNow'), 'viewer keys features on the stage.ts law');
assert.ok(viewer.includes('calendarLitSet'), 'viewer counts the lit set truthfully');
assert.ok(viewer.includes('の日。本作は二色だけのため消灯で描く'), 'dark-day caption names the real lighting and the omission');
assert.ok(viewer.includes('東京スカイツリー ライティング暦'), 'standing subtitle names the calendar');
assert.ok(viewer.includes('スカイツリー通常ライティング'), 'regular-day captions name the regular lightings');
console.log('PASS: EXP-040 two colours (day clock pinned, calendarLit anchors = the census boundary, baked table integrity + selection rule pinned, controls untouched)');

// EXP-041 contract: the volume-classes piece is opt-in
// (performance.volumeClasses), its class law and clock are the
// single pure implementations in stage.ts (volumeClassOf /
// volumeClassCycleAt / volumeClassMoved, shared with the
// viewer), the thresholds are the census-measured percentile
// landmarks of EXP-041.md (field <=3000 m, fixed population =
// buildings with a computable volume, n=24,795: volume
// [50/90/99/99.9] percentiles 1,535.46 / 15,785.67 / 159,963.93
// / 937,121.72 m3; height 17.7 / 37.7 / 73.1 / 176.0 m), and the
// ground stays the PHOTO with EXP-031/038's verbatim framing —
// a re-draw is compared under identical conditions. EXP-038's
// own recipe keeps its continuous mechanism untouched (the
// retained take): exp041 must NOT set performance.volume, and
// exp038 must NOT set performance.volumeClasses.
const tl041 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, volumeOf, volumeClassOf, volumeClassCycleAt, volumeClassMoved, RECIPES});');
const exp041 = performances.find(r => r.id === 'exp041-volume-classes');
assert.ok(exp041, 'exp041-volume-classes performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp041.performance.volumeClasses)), { cycleSec: 12, flashSec: 0.45, volThresholds: [1535.46, 15785.67, 159963.93, 937121.72], heightThresholds: [17.7, 37.7, 73.1, 176], intensities: [0.12, 0.3, 0.65, 1.15, 1.8], baseColors: [0x141c2c, 0x141c2c, 0x141c2c, 0x232f42, 0x35455c] });
assert.equal(exp041.performance.volume, undefined, 'exp041 does not set EXP-038\'s continuous volume flag');
assert.equal(exp041.performance.voidGround, undefined, 'exp041 keeps the photo ground (no voidGround)');
assert.equal(exp038.performance.volumeClasses, undefined, 'exp038 (retained take) does not set volumeClasses');
// Identical conditions to EXP-038: same cameraOverride, same shots.
assert.deepEqual(JSON.parse(JSON.stringify(exp041.cameraOverride)), JSON.parse(JSON.stringify(exp038.cameraOverride)), 'exp041 framing = exp038 cameraOverride verbatim');
assert.deepEqual(JSON.parse(JSON.stringify(exp041.performance.shots)), JSON.parse(JSON.stringify(exp038.performance.shots)), 'exp041 shots = exp038 shots verbatim');
// The volumeClasses flag is this recipe's alone.
for (const r of tl041.RECIPES) {
  if (r.id === 'exp041-volume-classes') continue;
  assert.equal(r.performance?.volumeClasses, undefined, `${r.id} must not set volumeClasses`);
}
const VT041 = exp041.performance.volumeClasses.volThresholds;
const HT041 = exp041.performance.volumeClasses.heightThresholds;
// volumeClassOf: the class is the count of thresholds reached;
// thresholds are inclusive at their value (the percentile's
// first value belongs to the upper class). No positive finite
// value, no class.
assert.equal(tl041.volumeClassOf(1535.45, VT041), 0, 'just below the median threshold: class 0');
assert.equal(tl041.volumeClassOf(1535.46, VT041), 1, 'at the median threshold: class 1');
assert.equal(tl041.volumeClassOf(17.6, HT041), 0);
assert.equal(tl041.volumeClassOf(17.7, HT041), 1, 'at the median height: class 1');
assert.equal(tl041.volumeClassOf(7.3, VT041), 0, 'the smallest recorded volume is class 0');
assert.equal(tl041.volumeClassOf(null, VT041), -1, 'no value, no class');
assert.equal(tl041.volumeClassOf(undefined, VT041), -1);
assert.equal(tl041.volumeClassOf(0, VT041), -1, 'zero has no class');
assert.equal(tl041.volumeClassOf(-5, VT041), -1, 'negative has no class');
// Anchor classes (census values, EXP-041.md — computed BEFORE
// the recipe was written):
// - The wide low giant (bldg_55be59b9: 943,672 m3 / 60.9 m,
//   volume rank 23 / height rank 381) is TOP class by volume
//   and drops TWO classes by height — the deciding event.
assert.equal(tl041.volumeClassOf(943672, VT041), 4, 'giant: top volume class');
assert.equal(tl041.volumeClassOf(60.9, HT041), 2, 'giant: height class 2');
// - The thin tower (bldg_cbea6733: 579,373 m3 / 209.5 m,
//   volume rank 63 / height rank 2) rises one class into the
//   crown under the height reading.
assert.equal(tl041.volumeClassOf(579373, VT041), 3, 'thin tower: volume class 3');
assert.equal(tl041.volumeClassOf(209.5, HT041), 4, 'thin tower: top height class');
// - Volume #1 (bldg_e10b086f: 2,542,545 m3 / 113.9 m) leaves
//   the crown under height; height #1 (bldg_eac91745:
//   1,010,691 m3 / 211.6 m) holds it under both readings.
assert.equal(tl041.volumeClassOf(2542545, VT041), 4);
assert.equal(tl041.volumeClassOf(113.9, HT041), 3, 'volume #1: height class 3');
assert.equal(tl041.volumeClassOf(1010691, VT041), 4);
assert.equal(tl041.volumeClassOf(211.6, HT041), 4, 'height #1: top under both readings');
// - The district's tallest tower (bldg_25d370de, 235.2 m, roof
//   record null) has no volume (stage.ts's volumeOf) and so no
//   class under either reading — dark in both.
assert.equal(tl041.volumeOf(null, 235.2), null, 'dark tower: no volume, no class, dark in both readings');
// volumeClassMoved: the re-sort's headlines — a jump of 2+
// classes, or any crossing of the top class's boundary. All
// three headline anchors flash; an ordinary one-class move
// does not (it is read from the class steps themselves).
assert.equal(tl041.volumeClassMoved(4, 2, 4), true, 'giant flashes (two-class drop)');
assert.equal(tl041.volumeClassMoved(3, 4, 4), true, 'thin tower flashes (enters the crown)');
assert.equal(tl041.volumeClassMoved(4, 3, 4), true, 'volume #1 flashes (leaves the crown)');
assert.equal(tl041.volumeClassMoved(4, 4, 4), false, 'height #1 holds the crown: no flash');
assert.equal(tl041.volumeClassMoved(1, 2, 4), false, 'one-class move without the crown: no flash');
assert.equal(tl041.volumeClassMoved(0, 2, 4), true, 'two-class jump flashes');
assert.equal(tl041.volumeClassMoved(2, 3, 4), false);
assert.equal(tl041.volumeClassMoved(-1, 3, 4), false, 'no class, no flash');
// The hard two-readings clock: 12 s cycles tile the 24 s loop
// with an instant re-sort at each boundary (no blend, no fade).
const cyc041 = (t) => tl041.volumeClassCycleAt(t, 12);
assert.equal(cyc041(0).cycle, 0); assert.equal(cyc041(0).inCycle, 0);
assert.equal(cyc041(11.99).cycle, 0);
assert.equal(cyc041(12).cycle, 1, 'hard re-sort at 12 s'); assert.equal(cyc041(12).inCycle, 0);
assert.ok(Math.abs(cyc041(12.45).inCycle - 0.45) < 1e-9, 'inCycle is the flash clock');
assert.equal(cyc041(23.99).cycle, 1);
assert.equal(cyc041(24).cycle, 0, 'loop wraps to the volume reading'); assert.equal(cyc041(24).inCycle, 0);
// stageFrame publishes the cycle, the flash clock and the
// reading's name.
assert.equal(tl041.stageFrame(exp041, 5).volumeClassCycle, 0, 'mid volume cycle');
assert.equal(tl041.stageFrame(exp041, 5).volumeClassLabel, '体積');
assert.equal(tl041.stageFrame(exp041, 5).volumeClassElapsed, 5);
assert.equal(tl041.stageFrame(exp041, 17).volumeClassCycle, 1, 'mid height cycle');
assert.equal(tl041.stageFrame(exp041, 17).volumeClassLabel, '高さ');
assert.ok(Math.abs(tl041.stageFrame(exp041, 12.3).volumeClassElapsed - 0.3) < 1e-9, 'flash clock restarts at the re-sort');
// Control recipes never expose volume-class state.
assert.equal(tl041.stageFrame(exp038, 5).volumeClassCycle, undefined, 'exp038 exposes no class cycle');
assert.equal(tl041.stageFrame(exp031r, 5).volumeClassLabel, undefined, 'control recipe exposes no class label');
assert.equal(tl041.stageFrame(exp036, 5).volumeClassElapsed, undefined, 'control recipe exposes no class clock');
// Viewer wiring: the shared class functions, the truthful
// per-class sets for both readings, and the captions (each
// names the reading in force and publishes the class counts).
assert.ok(viewer.includes('volumeClassOf'), 'viewer uses the shared class function');
assert.ok(viewer.includes('volumeClassMoved'), 'viewer uses the shared moved predicate');
assert.ok(viewer.includes('volClassSets'), 'viewer counts volume-reading classes truthfully');
assert.ok(viewer.includes('heightClassSets'), 'viewer counts height-reading classes truthfully');
assert.ok(viewer.includes('vclassPopSet'), 'viewer counts the fixed population truthfully');
assert.ok(viewer.includes('明るさ ＝ 体積の級'), 'caption names the volume-class reading');
assert.ok(viewer.includes('明るさ ＝ 高さの級'), 'caption names the height-class reading');
console.log('PASS: EXP-041 volume classes (percentile thresholds pinned, anchor classes = the census re-sort, hard clock + flash predicate pinned, controls untouched)');

// EXP-042 contract: the combination is opt-in and composes the
// two proven pure functions — stageFrame publishes EXP-035's
// ground point (cameraGroundPoint, the same centre the radius
// gate uses) and EXP-036's phase state (usagePhaseAt) side by
// side; the viewer conjoins them per feature via withinRadius.
// The grammar (shown set, order, station placement) was measured
// on the real path first (EXP-042.md): the disc x usage matrix
// over the EXP-035 loop, census 28,174 buildings — every phase
// has substance in its own window (min 32 in-disc, the transport
// phase, anchored by Tokyo Station itself).
const tl042 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, withinRadius});');
const exp042 = performances.find(r => r.id === 'exp042-radius-usage');
assert.ok(exp042, 'exp042-radius-usage performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp042.performance.radiusUsage)), { radiusM: 800, categories: ["店舗等併用住宅", "業務施設", "共同住宅", "運輸倉庫施設", "商業施設", "住宅"], phaseSec: 4, flashSec: 0.45 });
assert.equal(exp042.performance.clouds, 'off');
assert.equal(exp042.time, 'night');
// The combination is its own flag: exp042 sets neither parent
// flag, and neither parent recipe sets radiusUsage.
assert.equal(exp042.performance.radius, undefined, 'exp042 does not set EXP-035\'s radius flag');
assert.equal(exp042.performance.usage, undefined, 'exp042 does not set EXP-036\'s usage flag');
assert.equal(exp035.performance.radiusUsage, undefined, 'exp035 does not set the combined flag');
assert.equal(exp036.performance.radiusUsage, undefined, 'exp036 does not set the combined flag');
// Framing is EXP-035's verbatim (cameraOverride + shot cameras +
// durations deep-equal) — the combination is compared under
// identical conditions.
assert.deepEqual(JSON.parse(JSON.stringify(exp042.cameraOverride)), JSON.parse(JSON.stringify(exp035.cameraOverride)), 'framing = EXP-035 verbatim (cameraOverride)');
assert.deepEqual(JSON.parse(JSON.stringify(exp042.performance.shots)), JSON.parse(JSON.stringify(exp035.performance.shots)), 'framing = EXP-035 verbatim (shots)');
// The published centre is the same point EXP-035's gate uses at
// the same instant (one interpolation source, never re-derived).
for (const t of [0, 5, 10, 14, 20]) {
  assert.deepEqual(JSON.parse(JSON.stringify(tl042.stageFrame(exp042, t).ruCenter)), JSON.parse(JSON.stringify(tl035.stageFrame(exp035, t).radiusCenter)), `ruCenter = radius centre at t=${t}`);
}
// Phase clock: the six categories tile the 24 s loop in the
// measured order and wrap at 24 s.
const cats042 = ["店舗等併用住宅", "業務施設", "共同住宅", "運輸倉庫施設", "商業施設", "住宅"];
for (let k = 0; k < 6; k++) {
  const f = tl042.stageFrame(exp042, k * 4 + 2);
  assert.equal(f.ruCategory, cats042[k], `phase ${k} category`);
  assert.equal(f.ruIndex, k, `phase ${k} index`);
  assert.ok(Math.abs(f.ruPhaseElapsed - 2) < 1e-9, `phase ${k} clock`);
  assert.ok(Math.abs(f.ruElapsed - (k * 4 + 2)) < 1e-9, 'ruElapsed is the loop clock');
}
assert.equal(tl042.stageFrame(exp042, 24).ruCategory, cats042[0], 'loop wraps to phase 0');
assert.equal(tl042.stageFrame(exp042, 24).ruIndex, 0);
// Conjunction anchors (REAL features from the census in
// EXP-042.md): lit(t, feature) = inside the disc at t AND the
// feature's usage is the active category at t.
const lit042 = (t, lng, lat, usage) => { const f = tl042.stageFrame(exp042, t); return f.ruCategory === usage && tl042.withinRadius(f.ruCenter.lng, f.ruCenter.lat, lng, lat, 800); };
// Each shown category has a real building that lights in its own
// phase (measured distances from the phase-midpoint centres are
// 14-62 m — these stand at the disc's heart, not its rim).
assert.equal(lit042(2, 139.77821548278314, 35.67026758262005, '店舗等併用住宅'), true, 'shop-res anchor lights in phase 0 (bldg_9709a7f4)');
assert.equal(lit042(6, 139.77504671193316, 35.674014589235384, '業務施設'), true, 'office anchor lights in phase 1 (bldg_6ce61b98)');
assert.equal(lit042(10, 139.7738748383506, 35.67588935203392, '共同住宅'), true, 'apartment anchor lights in phase 2 (bldg_0798989a)');
assert.equal(lit042(18, 139.76902691094244, 35.68153644845603, '商業施設'), true, 'commerce anchor lights in phase 4 (Gran Tokyo North Tower, bldg_b5b4d7d4)');
assert.equal(lit042(22, 139.77770452773134, 35.67154099254675, '住宅'), true, 'house anchor lights in phase 5 (bldg_d1be3e18)');
// The station event: Tokyo Station (bldg_ee9399f7, usage
// 運輸倉庫施設) is inside the disc from t=10 to t~20 but lights
// ONLY in the transport phase [12,16) — the conjunction, not
// either gate alone.
assert.equal(lit042(10, 139.76725119307451, 35.68132354731679, '運輸倉庫施設'), false, 'station inside at t=10 but the category is 共同住宅 — dark');
assert.equal(lit042(14, 139.76725119307451, 35.68132354731679, '運輸倉庫施設'), true, 'station lights at t=14 (inside, 210.7 m from the centre, category active)');
assert.equal(lit042(2, 139.76725119307451, 35.68132354731679, '運輸倉庫施設'), false, 'station outside the disc at t=2 — dark');
assert.equal(lit042(22, 139.76725119307451, 35.68132354731679, '運輸倉庫施設'), false, 'station outside the disc at t=22 — dark');
// Inside but never lit: the 235.2 m tower (usage null) stands
// inside the disc at t=14 and stays dark; an omitted category
// (文教厚生施設) inside at t=14 stays dark too.
assert.equal(lit042(14, 139.7690955618694, 35.67906639075454, null), false, 'the 235.2 m tower (usage null) never lights');
assert.equal(lit042(14, 139.77217910008255, 35.682425038158755, '文教厚生施設'), false, 'omitted category inside the disc never lights');
// Cross-phase darkness: the phase-0 anchor is inside again at
// t=22, but its category is not the active one — dark.
assert.equal(lit042(22, 139.77821548278314, 35.67026758262005, '店舗等併用住宅'), false, 'shop-res anchor inside at t=22 but the category is 住宅 — dark');
// Control recipes never expose combined state, and exp042 does
// not publish either parent's state.
assert.equal(tl042.stageFrame(exp035, 5).ruCategory, undefined, 'exp035 exposes no combined state');
assert.equal(tl042.stageFrame(exp036, 5).ruCategory, undefined, 'exp036 exposes no combined state');
assert.equal(tl042.stageFrame(exp031r, 5).ruCenter, undefined, 'control recipe exposes no combined centre');
assert.equal(tl042.stageFrame(exp042, 5).radiusCenter, undefined, 'exp042 does not publish EXP-035 state');
assert.equal(tl042.stageFrame(exp042, 5).usageCategory, undefined, 'exp042 does not publish EXP-036 state');
// Viewer wiring: the conjunction via the shared withinRadius,
// the entered-map (becoming lit for either reason flashes), the
// current-state lit set, and the captions (the rule; the final
// phase names the omission).
assert.ok(viewer.includes('ruLitSet'), 'viewer counts combined lit features truthfully');
assert.ok(viewer.includes('ruEnteredMap'), 'viewer tracks becoming-lit for the flash');
assert.ok(viewer.includes('withinRadius(ruCenterNow.lng'), 'viewer applies the shared radius gate to the published centre');
assert.ok(viewer.includes('の中で光るのは'), 'caption names the rule (radius + active usage + count)');
assert.ok(viewer.includes('円の外と、残り6用途と、用途の記録がない棟は光らない'), 'final caption names the omission');
console.log('PASS: EXP-042 radius x usage combination (measured grammar pinned, conjunction anchors = the census, station event pinned, controls untouched)');

// EXP-044 contract: the storeys terrain is opt-in
// (performance.storeysRidge), its flip clock is stage.ts's shared
// pure ridgeExtrudeAt published as storeysExtrude / storeysPhase
// ONLY for this recipe (EXP-039's ridgeExtrude stays its own),
// its mesh is EXP-039's VolumeRidgeDesc subclassed on the single
// ridgeCells() hook and fed by the baked aggregation
// (src/storeysCells.ts), and the aggregation itself is pinned
// against the census measurement of EXP-044.md: the SAME 27,445
// buildings in the SAME 1,173 H3 resolution-10 cells as EXP-039
// (cell-for-cell), 24,633 storeys-known buildings, 2,812 excluded
// (no storeys record), 141,344 recorded storeys in total, one
// standard floor = the field's median floor plate 85.2 m2 x
// median floor height 3.578 m = 304.7 m3, 1,048 standing cells,
// 125 flat-dark (coverage < 0.5), 7 standing cells whose records
// are all 0 storeys, tallest cell Ginza 1-chome (411 storeys,
// 10.7 m) — and the inversion: EXP-039's tallest cell (Otemachi,
// 219.6 m of volume) stands only 2.1 m in the storeys terrain.
const tl044 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, ridgeExtrudeAt, RECIPES});');
const exp044 = performances.find(r => r.id === 'exp044-storeys-terrain');
assert.ok(exp044, 'exp044-storeys-terrain performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp044.performance.storeysRidge)), { riseAtSec: 5, riseSec: 1.5, fallAtSec: 19, fallSec: 1.5 }, 'storeys flip clock = EXP-039 clock');
assert.equal(exp044.performance.voidGround, true, 'exp044 stands in the void');
assert.equal(exp044.performance.volumeRidge, undefined, 'the storeys piece is not the volume piece');
for (const r of tl044.RECIPES) {
  if (r.id === 'exp044-storeys-terrain') continue;
  assert.equal(r.performance?.storeysRidge, undefined, `${r.id} must not set storeysRidge`);
}
// Framing: the wide shot is EXP-039's adjusted wide verbatim;
// the medium shot is recomputed for THIS piece's peak cell.
assert.deepEqual(JSON.parse(JSON.stringify(exp044.cameraOverride)), JSON.parse(JSON.stringify(exp039.cameraOverride)), 'cameraOverride = EXP-039 wide verbatim');
assert.deepEqual(JSON.parse(JSON.stringify(exp044.performance.shots[0].camera)), JSON.parse(JSON.stringify(exp039.performance.shots[0].camera)), 'wide shot verbatim from EXP-039');
assert.deepEqual(JSON.parse(JSON.stringify(exp044.performance.shots[2].camera)), JSON.parse(JSON.stringify(exp039.performance.shots[2].camera)), 'return shot verbatim from EXP-039');
assert.deepEqual(JSON.parse(JSON.stringify(exp044.performance.shots[1].camera)), { lng: 139.77082, lat: 35.67146, distance: 250, heading: 270, pitch: -12 }, 'medium targets the Ginza peak south edge (session 2: the step, close and low)');
// stageFrame publishes storeys state only for exp044; exp044
// publishes no ridge state; controls publish no storeys state.
assert.equal(tl044.stageFrame(exp044, 2).storeysExtrude, 0);
assert.equal(tl044.stageFrame(exp044, 2).storeysPhase, 'flat');
assert.equal(tl044.stageFrame(exp044, 12).storeysExtrude, 1);
assert.equal(tl044.stageFrame(exp044, 12).storeysPhase, 'hold');
assert.equal(tl044.stageFrame(exp044, 12).ridgeExtrude, undefined, 'exp044 does not publish EXP-039 state');
assert.equal(tl044.stageFrame(exp039, 12).storeysExtrude, undefined, 'exp039 exposes no storeys factor');
assert.equal(tl044.stageFrame(exp031r, 12).storeysExtrude, undefined, 'control recipe exposes no storeys factor');
// The aggregation module, pinned against the census measurement.
const scellsCode = stripTypeScriptTypes(read('src/storeysCells.ts')).replaceAll('export ', '');
const scellsMod = vm.runInNewContext(scellsCode + '\n({STOREYS_CELLS, STOREYS_RIDGE_META});');
const meta044 = scellsMod.STOREYS_RIDGE_META;
assert.equal(meta044.h3Resolution, 10);
assert.equal(meta044.coverageThreshold, 0.5);
assert.equal(meta044.aggregatedBuildings, 27445, 'same field as EXP-039');
assert.equal(meta044.storeysKnownBuildings, 24633);
assert.equal(meta044.excludedNoStoreys, 2812);
assert.equal(meta044.totalStoreys, 141344);
assert.equal(meta044.floorPlateM2, 85.2, 'one standard floor: median floor plate');
assert.equal(meta044.floorHeightM, 3.578, 'one standard floor: median floor height');
assert.equal(meta044.floorVolumeM3, 304.7, 'one standard floor priced as a solid');
assert.equal(meta044.cellsTotal, 1173);
assert.equal(meta044.cellsStanding, 1048);
assert.equal(meta044.cellsFlatDark, 125);
assert.equal(meta044.zeroHeightStandingCells, 7);
assert.equal(meta044.maxHeightM, 10.7);
assert.equal(meta044.tallestCell.lng, 139.77088);
assert.equal(meta044.tallestCell.lat, 35.67249);
assert.equal(meta044.tallestCell.storeys, 411);
assert.equal(meta044.tallestCell.buildings, 81);
assert.equal(scellsMod.STOREYS_CELLS.length, 1173);
assert.equal(scellsMod.STOREYS_CELLS.reduce((a, c) => a + c.n, 0), 27445, 'every field building is in exactly one cell');
assert.equal(scellsMod.STOREYS_CELLS.reduce((a, c) => a + c.s, 0), 141344, 'every recorded storey is in exactly one cell');
// Cell-for-cell with EXP-039: same centres, same building counts.
assert.equal(scellsMod.STOREYS_CELLS.length, cellsMod.VOLUME_CELLS.length);
for (let i = 0; i < scellsMod.STOREYS_CELLS.length; i++) {
  // Element-wise: the two modules are evaluated in separate vm
  // realms, so deepStrictEqual would reject equal arrays on
  // prototype grounds.
  assert.equal(scellsMod.STOREYS_CELLS[i].c[0], cellsMod.VOLUME_CELLS[i].c[0], `cell ${i} centre x matches EXP-039`);
  assert.equal(scellsMod.STOREYS_CELLS[i].c[1], cellsMod.VOLUME_CELLS[i].c[1], `cell ${i} centre z matches EXP-039`);
  assert.equal(scellsMod.STOREYS_CELLS[i].n, cellsMod.VOLUME_CELLS[i].n, `cell ${i} building count matches EXP-039`);
}
const dark044 = scellsMod.STOREYS_CELLS.filter(c => c.dark === 1);
const standing044 = scellsMod.STOREYS_CELLS.filter(c => c.dark === 0);
assert.equal(dark044.length, 125);
assert.equal(standing044.length, 1048);
for (const c of dark044) {
  assert.equal(c.h, 0, 'dark cells never rise');
  assert.ok(c.cov < 0.5, 'dark cells are below the coverage threshold');
}
for (const c of standing044) assert.ok(c.cov >= 0.5, 'standing cells meet the coverage threshold');
// The honest zeros are pinned on the storeys sum (an exact int
// in the module): 7 standing cells record only 0-storey
// buildings. The module's h is rounded to 0.1 m (EXP-039's
// baking), so 26 further cells with 1-2 recorded storeys round
// to h = 0.0 — immaterial on screen, where every prism under
// the shader's 1.2 m tile floor renders at the floor anyway.
assert.equal(standing044.filter(c => c.s === 0).length, 7, 'seven standing cells record only 0-storey buildings (honest zeros, not missing data)');
assert.equal(standing044.filter(c => c.h === 0).length, 33, 'module rounding: 33 standing cells bake to h = 0.0 (7 truly zero + 26 with 1-2 storeys)');
// Tallest cell: Ginza (411 storeys). A second cell (Kanda, 408)
// rounds to the same 10.7 m; the storeys sum disambiguates.
const tall044 = standing044.reduce((a, b) => (b.h > a.h ? b : a));
assert.equal(tall044.h, meta044.maxHeightM);
assert.equal(tall044.s, 411, 'tallest cell is the Ginza cell (411 storeys)');
// The invariant: drawn base area x height == storeys x one
// standard floor's volume (to module rounding) — the prism's
// solid volume IS the cell's standard-floor volume.
const ring044 = tall044.ring;
let area044 = 0;
for (let i = 0; i < ring044.length; i++) {
  const [x1, z1] = ring044[i];
  const [x2, z2] = ring044[(i + 1) % ring044.length];
  area044 += x1 * z2 - x2 * z1;
}
area044 = Math.abs(area044 / 2);
assert.ok(Math.abs(area044 * tall044.h - tall044.s * meta044.floorVolumeM3) / (tall044.s * meta044.floorVolumeM3) < 0.02, 'prism volume == cell standard-floor volume');
// The inversion, pinned: EXP-039's tallest cell (Otemachi) is
// nearly flat here, below the storeys field's median height.
const otemachi044 = scellsMod.STOREYS_CELLS.find(c => c.c[0] === tallest039.c[0] && c.c[1] === tallest039.c[1]);
assert.ok(otemachi044, 'the Otemachi cell exists in the storeys field');
assert.equal(otemachi044.h, 2.1, 'Otemachi: 219.6 m of volume, 2.1 m of storeys');
const heights044 = standing044.map(c => c.h).sort((a, b) => a - b);
const median044 = heights044[Math.floor(heights044.length / 2)];
assert.ok(median044 >= 2.9 && median044 <= 3.3, `storeys median height ~3.1 m (got ${median044})`);
assert.ok(otemachi044.h < median044, 'the volume peak stands below the storeys median — the geographies differ');
// Viewer + desc wiring: no buildings for this recipe, the
// subclass registration, the flip driver, the honest caption.
assert.ok(viewer.includes('recipe.performance?.storeysMap ? [] : recipe.performance?.storeysRidge ? [] : recipe.performance?.volumeRidge ? [] : place.tilesets'), 'viewer draws no buildings for the storeys terrain');
assert.ok(viewer.includes('registerMesh("storeysRidge", StoreysRidgeDesc as any)'), 'viewer registers the storeys desc');
assert.ok(viewer.includes('storeysMesh.ref.setExtrude(frame.storeysExtrude)'), 'tick drives the storeys flip');
assert.ok(viewer.includes('STOREYS_RIDGE_META.aggregatedBuildings'), 'caption publishes the aggregated count');
assert.ok(viewer.includes('STOREYS_RIDGE_META.excludedNoStoreys'), 'caption publishes the excluded count');
assert.ok(viewer.includes('STOREYS_RIDGE_META.totalStoreys'), 'caption publishes the total storeys');
const sridgeMeshSrc = read('src/storeysRidgeMesh.ts');
assert.ok(sridgeMeshSrc.includes('extends VolumeRidgeDesc'), 'storeys desc parameterises the proven ridge desc');
assert.ok(sridgeMeshSrc.includes('STOREYS_CELLS'), 'storeys desc draws the storeys cells');
assert.ok(ridgeMeshSrc.includes('ridgeCells()'), 'the ridge desc exposes the cell-field hook');
// Session 2 (presentation only): the shading constants are a
// per-desc hook whose defaults are EXP-039's proven literals
// (its rendering unchanged); the storeys desc overrides them
// with softer caps and darker walls so the low prisms' step
// reads. And the stage caption must stay visible on screen
// during playback — the shared stylesheet's .playing fade
// (opacity 0) hid every piece's caption in the browser while
// its text stayed correct in the DOM (EXP-044 CHECK 1).
assert.ok(ridgeMeshSrc.includes('ridgeShading()'), 'the ridge desc exposes the shading hook');
assert.ok(ridgeMeshSrc.includes('capBase: 0.70, capSlope: 0.22'), 'EXP-039 shading defaults are its proven literals');
assert.ok(ridgeMeshSrc.includes('wallBase: 0.38, wallSlope: 0.42'), 'EXP-039 wall defaults are its proven literals');
assert.ok(sridgeMeshSrc.includes('ridgeShading()'), 'storeys desc overrides the shading hook');
assert.ok(sridgeMeshSrc.includes('capBase: 0.56, capSlope: 0.20'), 'storeys caps are softened (session 2)');
assert.ok(sridgeMeshSrc.includes('wallBase: 0.16, wallSlope: 0.36'), 'storeys walls are darkened (session 2)');
assert.ok(!html.includes('#stage-caption.playing{opacity:0}'), 'stage caption is not faded out during playback (EXP-044 session 2)');
// Queue-3 C1: the caption carries ONE contrast treatment — a
// layered dark text-shadow — so white caption text stays
// legible over bright porcelain / photo ground in low-angle
// shots (EXP-044 CHECK 2, EXP-051/052 CHECK 1). The shadow
// colour is the page's own dark tone, so over dark ground it
// disappears instead of halating; no chip, no layout change.
assert.ok(html.includes('text-shadow:0 1px 2px rgba(4,6,12,.85),0 0 6px rgba(4,6,12,.6),0 0 18px rgba(4,6,12,.45)'), 'stage caption carries the C1 layered text-shadow for bright-ground legibility (queue-3 C1)');
console.log('PASS: EXP-044 storeys terrain (aggregation pinned cell-for-cell vs EXP-039, standard-floor invariant, inversion pinned, flip published only for exp044)');

// EXP-045 contract: the Tocho calendar piece is opt-in
// (performance.tochoCalendar — a flag SEPARATE from EXP-040's
// performance.calendar; the two calendars share only the pure
// clock, stage.ts's calendarDayAt), the per-feature decision is
// stage.ts's tochoLit, and the baked month (src/tochoCalendar.ts,
// October 2025) is pinned for integrity — row count, sequential
// dates, a kind on every day, real programme names + published
// colours on every special day, and the type counts the
// pre-registered month-selection rule in EXP-045.md records
// (special 16 / none 15 / programmes 6). The data verdict is
// DATA PARTIAL (EXP-045.md): the official diary determines the
// dated special programmes but not every date's state, so
// no-record days are an honest designed state and the captions
// say 記録がない — never that the real building is dark.
const tl045 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, calendarDayAt, tochoLit, RECIPES, PLACES});');
const exp045 = performances.find(r => r.id === 'exp045-tocho-calendar');
assert.ok(exp045, 'exp045-tocho-calendar performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp045.performance.tochoCalendar)), { dayCount: 31, towerThresholdM: 100 });
assert.equal(exp045.performance.calendar, undefined, 'exp045 does not set EXP-040\'s calendar flag');
assert.equal(exp045.performance.clouds, 'off');
assert.equal(exp045.time, 'night');
assert.equal(exp045.place, 'tocho');
assert.equal(exp045.performance.voidGround, undefined, 'the photo ground stays (no-record days read against it)');
// Framing: PLACES tocho's target / heading / pitch verbatim,
// distance widened to 1600 m on the EXP-045 census measurement
// (the >=100 m stratum's 90% radius around Tocho is 765 m);
// cameraOverride and every shot are the identical keyframe, so
// the frame never moves and the day states compare in one
// fixed picture (the EXP-030/036/040 freeze contract).
const key045 = { lng: 139.6917, lat: 35.6896, distance: 1600, heading: 40, pitch: -46 };
assert.deepEqual(JSON.parse(JSON.stringify(exp045.cameraOverride)), key045, 'cameraOverride is the frozen keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp045.performance.shots.map(s => s.camera))), [key045, key045, key045], 'all shots frozen on the keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp045.performance.shots.map(s => s.durationSec))), [8, 8, 8]);
const place045 = tl045.PLACES.tocho.camera;
assert.equal(key045.lng, place045.lng, 'target lng verbatim from PLACES tocho');
assert.equal(key045.lat, place045.lat, 'target lat verbatim from PLACES tocho');
assert.equal(key045.heading, place045.heading, 'heading verbatim from PLACES tocho');
assert.equal(key045.pitch, place045.pitch, 'pitch verbatim from PLACES tocho');
// The tochoCalendar flag is this recipe's alone, and EXP-040's
// calendar flag stays EXP-040's alone.
for (const r of tl045.RECIPES) {
  if (r.id === 'exp045-tocho-calendar') continue;
  assert.equal(r.performance?.tochoCalendar, undefined, `${r.id} must not set tochoCalendar`);
}
// Day clock: stageFrame publishes the Tocho day index through
// the month in order and wraps at the seam (the shared
// calendarDayAt tiles the 24 s loop in 31 hard cuts — pinned
// exhaustively in the EXP-040 block); control recipes expose
// no Tocho state, and exp045 exposes no EXP-040 calendar state.
const daySec045 = 24 / 31;
for (let k = 0; k < 31; k++) assert.equal(tl045.stageFrame(exp045, k * daySec045 + 0.1).tochoIndex, k, `stage day ${k}`);
assert.equal(tl045.stageFrame(exp045, 24).tochoIndex, 0, 'loop wrap returns to Oct 1');
assert.equal(tl045.stageFrame(exp045, 5).calendarIndex, undefined, 'exp045 exposes no EXP-040 calendar state');
assert.equal(tl045.stageFrame(exp040, 5).tochoIndex, undefined, 'control recipe exposes no Tocho index');
assert.equal(tl045.stageFrame(exp036, 5).tochoElapsed, undefined, 'control recipe exposes no Tocho clock');
// Per-feature law (stage.ts's tochoLit) on REAL census features
// (the EXP-045 census of the Shinjuku tileset the viewer reads,
// EXP-045.md): the stratum boundary is the measured one — the
// field has a real empty band at the threshold (highest below:
// 96.6 m; lowest above: 101.5 m).
assert.equal(tl045.tochoLit('special', 226.0, 100), true, '都庁第一本庁舎 itself (226.0 m, bldg_94caaf2f) is in the stratum');
assert.equal(tl045.tochoLit('special', 101.5, 100), true, 'the lowest >=100 m building (bldg_2f0dc7ab, 101.5 m) lights');
assert.equal(tl045.tochoLit('special', 96.6, 100), false, 'the highest <100 m building (bldg_1a5c5048, 96.6 m) stays dark');
assert.equal(tl045.tochoLit('special', 94.1, 100), false, '新宿エルタワー (94.1 m, named) stays dark');
assert.equal(tl045.tochoLit('special', 103.3, 100), true, 'ヒルトン東京 (103.3 m, named) lights');
assert.equal(tl045.tochoLit('special', null, 100), false, 'no measured height never enters the stratum');
assert.equal(tl045.tochoLit('special', undefined, 100), false, 'missing height never enters the stratum');
// No-record days light NOTHING, whatever the building — not
// even the anchor whose diary drives the piece.
for (const h of [226.0, 101.5, 18.6, null]) assert.equal(tl045.tochoLit('none', h, 100), false, `none day: ${h} stays dark`);
// The baked table: integrity pins (EXP-045.md). The module is
// evaluated directly, like EXP-040's lightingCalendar.
const tochoCode = stripTypeScriptTypes(read('src/tochoCalendar.ts')).replaceAll('export ', '');
const tochoMod = vm.runInNewContext(tochoCode + '\n({TOCHO_CALENDAR_2025_10, TOCHO_CALENDAR_META});');
const table045 = tochoMod.TOCHO_CALENDAR_2025_10;
const meta045 = tochoMod.TOCHO_CALENDAR_META;
assert.equal(meta045.sourceUrl, 'https://www.koho.metro.tokyo.lg.jp/diary/oshirase/light-up.html', 'the official light-up list URL is pinned');
assert.equal(meta045.retrieved, '2026-12-02', 'the retrieval date is pinned');
assert.equal(meta045.year, 2025); assert.equal(meta045.month, 10);
assert.equal(table045.length, 31, 'one row per day of October 2025');
assert.equal(table045.length, meta045.daysInMonth, 'row count == days in month');
for (let d = 0; d < 31; d++) {
  const row = table045[d];
  assert.equal(row.date, `2025-10-${String(d + 1).padStart(2, '0')}`, `row ${d} is Oct ${d + 1}, in order`);
  assert.ok(['special', 'none'].includes(row.kind), `row ${d} has a kind`);
  if (row.kind === 'special') {
    assert.ok(Array.isArray(row.programmes) && row.programmes.length >= 1, `special day ${row.date} names its programme(s)`);
    for (const pr of row.programmes) {
      assert.ok(typeof pr.name === 'string' && pr.name.length > 0, `${row.date} programme has a real name`);
      assert.ok(typeof pr.colour === 'string' && pr.colour.length > 0, `${row.date} programme has its published colour`);
    }
  } else {
    assert.equal(row.programmes, undefined, `none day ${row.date} carries no programme`);
  }
}
const counts045 = { special: 0, none: 0 };
for (const row of table045) counts045[row.kind]++;
assert.deepEqual(counts045, { special: 16, none: 15 }, 'type counts match the selection-rule record');
assert.deepEqual(JSON.parse(JSON.stringify(meta045.counts)), counts045, 'module header counts match the table');
// The selection rule itself (special >= 10, none >= 7,
// distinct programmes >= 3): the special days are exactly the
// sixteen the six official programmes cover, and the programme
// set is exactly the six entry-verified ones.
const specialDates045 = table045.filter(r => r.kind === 'special').map(r => r.date);
assert.deepEqual(JSON.parse(JSON.stringify(specialDates045)), ['2025-10-06', '2025-10-07', '2025-10-08', '2025-10-09', '2025-10-10', '2025-10-11', '2025-10-12', '2025-10-13', '2025-10-14', '2025-10-15', '2025-10-16', '2025-10-20', '2025-10-21', '2025-10-22', '2025-10-23', '2025-10-24'], 'the sixteen special days');
const programmeNames045 = [...new Set(table045.flatMap(r => (r.programmes ?? []).map(p => p.name)))].sort();
assert.deepEqual(JSON.parse(JSON.stringify(programmeNames045)), ['Baby Loss Awareness Week', 'グリーンリボンデー', '世界メンタルヘルスデー', '世界脳性まひの日', '東京2025デフリンピック開催1カ月前記念', '脳卒中月間'].sort(), 'the six official programmes');
assert.ok(counts045.special >= 10 && counts045.none >= 7 && programmeNames045.length >= 3, 'selection rule: minima');
// Overlap honesty: the multi-programme days are exactly the
// officially time-shared ones — Oct 9-13 （メンタルヘルス +
// Baby Loss, complementary slots) and Oct 15 (Baby Loss +
// Deaflympics, complementary slots) — and ALL their programmes
// are named, none suppressed.
const multi045 = table045.filter(r => (r.programmes ?? []).length > 1);
assert.deepEqual(JSON.parse(JSON.stringify(multi045.map(r => r.date))), ['2025-10-09', '2025-10-10', '2025-10-11', '2025-10-12', '2025-10-13', '2025-10-15'], 'the six time-shared days');
assert.deepEqual(JSON.parse(JSON.stringify(table045[14].programmes.map(p => p.name))), ['Baby Loss Awareness Week', '東京2025デフリンピック開催1カ月前記念'], 'Oct 15 names both programmes');
// Viewer wiring: the tick reads the baked table, the style keys
// on the shared tochoLit law, the lit set is counted truthfully,
// and the captions carry the doc's exact honesty strings (the
// real programme names on special days, the no-record wording
// on none days, the standing subtitle naming the calendar).
assert.ok(viewer.includes('TOCHO_CALENDAR_2025_10'), 'viewer reads the baked Tocho calendar table');
assert.ok(viewer.includes('tochoLit(tochoKindNow'), 'viewer keys features on the stage.ts law');
assert.ok(viewer.includes('tochoLitSet'), 'viewer counts the lit set truthfully');
assert.ok(viewer.includes('特別ライトアップの記録がない日'), 'no-record caption states the record honestly');
assert.ok(viewer.includes('都庁舎ライトアップ暦'), 'standing subtitle names the calendar');
assert.ok(viewer.includes('都庁第一本庁舎ライトアップ'), 'special-day captions name the anchor building');
console.log('PASS: EXP-045 Tocho calendar (day clock shared with EXP-040, tochoLit anchors = the Shinjuku census boundary, baked table integrity + selection rule + time-shared overlaps pinned, controls untouched)');

// EXP-047 contract: EXP-030's form under its own recorded
// prescription. The looks cycle is STRUCTURAL
// (performance.looks.structural): four interpretations separated
// ONLY by structure — opacity / emissive on-off / lightness /
// stratum presence — never by hue, on the NIGHT preset (EXP-030:
// a glow identity needs a dark preset). The freeze contract is
// EXP-030's, on EXP-036's frozen wide verbatim. The timing /
// label machinery is the shared looks clock (stage.ts), extended
// to publish lookLine (the dominant structural look's one-line
// definition) alongside lookLabel.
const tl047 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, RECIPES});');
const exp047 = performances.find(r => r.id === 'exp047-structural-looks');
assert.ok(exp047, 'exp047-structural-looks performance exists');
assert.equal(exp047.time, 'night', 'the prescription requires the dark preset');
assert.equal(exp047.place, 'tokyo');
assert.equal(exp047.performance.clouds, 'off', 'the frozen instant admits no self-moving element');
assert.equal(exp047.performance.looks.cycle, undefined, 'no MATERIALS cycle — the set is rebuilt structurally');
assert.equal(exp047.performance.looks.adapt, undefined, 'no MATERIALS adaptations');
// Framing: EXP-036's frozen wide verbatim — cameraOverride and
// every shot are exp036's identical keyframe, so the frame never
// moves and the four interpretations compare in one fixed
// picture (the EXP-030/036/040 freeze contract).
const exp036r = performances.find(r => r.id === 'exp036-usage');
assert.deepEqual(JSON.parse(JSON.stringify(exp047.cameraOverride)), JSON.parse(JSON.stringify(exp036r.cameraOverride)), 'cameraOverride verbatim from EXP-036');
assert.deepEqual(JSON.parse(JSON.stringify(exp047.performance.shots.map(s => s.camera))), JSON.parse(JSON.stringify(exp036r.performance.shots.map(s => s.camera))), 'shot cameras verbatim from EXP-036');
assert.deepEqual(JSON.parse(JSON.stringify(exp047.performance.shots.map(s => s.durationSec))), [8, 8, 8]);
// The structural set itself, pinned as designed (EXP-047.md's
// axes table). Every style value is a proven night value of the
// lab: porcelain lift = EXP-029 survivor lift (0xbfc9d9 x 0.75),
// ghost = session-2 deepened ghost (0x5f7189, opacity 0.7,
// emissive off — began as EXP-033 PARTIAL 0x8b98ab/0.4, which
// CHECK 1 showed vanishing whole-field; see EXP-047.md),
// dark mass = EXP-031 base (0x141c2c); the stratum threshold is
// the EXP-040/045 100 m.
const porcelainStyle = { color: 0x141c2c, emissive: 0xbfc9d9, emissiveIntensity: 0.75, opacity: 1 };
const ghostStyle = { color: 0x5f7189, emissive: 0x000000, emissiveIntensity: 0, opacity: 0.7 };
const massStyle = { color: 0x141c2c, emissive: 0x000000, emissiveIntensity: 0, opacity: 1 };
const structural047 = JSON.parse(JSON.stringify(exp047.performance.looks.structural));
assert.deepEqual(structural047, [
  { key: 'porcelain', label: '磁器リフト Porcelain lift', line: '全棟が不透明に発光する', base: porcelainStyle },
  { key: 'ghost', label: 'ゴースト Ghost', line: '全棟が半透明で発光しない', base: ghostStyle },
  { key: 'mass', label: '暗い塊 Dark mass', line: '全棟が不透明な塊で発光しない', base: massStyle },
  { key: 'towers', label: '塔の灯り Tower light', line: '100m以上の塔だけが発光し、他は暗い塊', base: massStyle, stratum: { thresholdM: 100, above: porcelainStyle } },
], 'the structural look set as designed');
// No-hue audit: across every style in the set, the only
// emissive colours are black (off) and the one porcelain; the
// only base colours are the night family's two blue-greys. No
// look's identity is carried by a hue.
const styles047 = structural047.flatMap(l => l.stratum ? [l.base, l.stratum.above] : [l.base]);
assert.deepEqual([...new Set(styles047.map(s => s.emissive))].sort((a, b) => a - b), [0x000000, 0xbfc9d9], 'emissive hues: off, or the one porcelain');
assert.deepEqual([...new Set(styles047.map(s => s.color))].sort((a, b) => a - b), [0x141c2c, 0x5f7189], 'base colours: the one blue-grey family, two lightness steps');
// Structural separation audit (the prescription as a test):
// derive each look's axis vector from the recipe data and
// require every ADJACENT pair (including the wrap) to differ on
// at least two axes. Axes: opacity (of base), emissive scope
// (all / subset / none), lightness (lit / mid / low), presence
// (all / subset).
const axisOf047 = (look) => ({
  opacity: look.base.opacity,
  emissive: look.base.emissiveIntensity > 0 ? 'all' : (look.stratum && look.stratum.above.emissiveIntensity > 0 ? 'subset' : 'none'),
  lightness: look.base.emissiveIntensity > 0 ? 'lit' : (look.base.color === ghostStyle.color ? 'mid' : 'low'),
  presence: look.stratum ? 'subset' : 'all',
});
for (let i = 0; i < structural047.length; i++) {
  const a = axisOf047(structural047[i]);
  const b = axisOf047(structural047[(i + 1) % structural047.length]);
  const diffs = Object.keys(a).filter(k => a[k] !== b[k]);
  assert.ok(diffs.length >= 2, `adjacent looks ${structural047[i].key} -> ${structural047[(i + 1) % structural047.length].key} differ on >= 2 structural axes (got: ${diffs.join(', ')})`);
}
// Freeze contract + phase-only look state (the EXP-030 pins,
// re-applied): camera identical across the whole loop, sunDate
// never driven, pure-phase centres carry blend 0 with the
// designed label + line, the dominant name switches at the
// blend midpoint, and the state one loop later is identical.
const exp047Cam = JSON.stringify(tl047.stageFrame(exp047, 0).camera);
for (let e = 0; e < 24; e += 0.5) {
  const frame = tl047.stageFrame(exp047, e);
  assert.equal(JSON.stringify(frame.camera), exp047Cam, `camera frozen at ${e}s`);
  assert.equal(frame.sunDate, undefined, `sun never driven at ${e}s`);
}
for (const [e, idx] of [[2, 0], [8, 1], [14, 2], [20, 3]]) {
  const frame = tl047.stageFrame(exp047, e);
  assert.equal(frame.lookIndex, idx, `pure-phase centre ${e}s is structural look ${idx}`);
  assert.equal(frame.lookBlend, 0, `pure-phase centre ${e}s has blend 0`);
  assert.equal(frame.lookLabel, structural047[idx].label, `pure-phase centre ${e}s names ${structural047[idx].key}`);
  assert.equal(frame.lookLine, structural047[idx].line, `pure-phase centre ${e}s carries the structural definition`);
}
assert.equal(tl047.stageFrame(exp047, 5).lookLabel, structural047[1].label, 'at the blend midpoint the incoming look takes the name');
assert.equal(tl047.stageFrame(exp047, 5).lookLine, structural047[1].line, 'the definition follows the dominant look');
for (const e of [0, 3.7, 5, 11.3, 17, 23.5]) {
  const a = tl047.stageFrame(exp047, e);
  const b = tl047.stageFrame(exp047, e + 24);
  assert.equal(a.lookIndex, b.lookIndex, `look index phase-only at ${e}s`);
  assert.ok(Math.abs(a.lookBlend - b.lookBlend) < 1e-9, `look blend phase-only at ${e}s`);
  assert.equal(a.lookLabel, b.lookLabel, `look label phase-only at ${e}s`);
  assert.equal(a.lookLine, b.lookLine, `look line phase-only at ${e}s`);
}
// Isolation: the structural flag is exp047's alone; EXP-030's
// MATERIALS cycle is untouched (cycle intact, no structural,
// no lookLine), and control recipes expose no look state.
for (const r of tl047.RECIPES) {
  if (r.id === 'exp047-structural-looks') continue;
  assert.equal(r.performance?.looks?.structural, undefined, `${r.id} must not set structural looks`);
}
assert.deepEqual(JSON.parse(JSON.stringify(exp030.performance.looks.cycle)), ['porcelain', 'gold', 'ice', 'crystal'], 'EXP-030 MATERIALS cycle untouched');
assert.equal(tl047.stageFrame(exp030, 2).lookLine, undefined, 'EXP-030 frames carry no structural line');
assert.equal(tl047.stageFrame(exp036r, 5).lookIndex, undefined, 'control recipe exposes no look state');
// Viewer wiring: the structural branch resolves the stratum
// per feature before the crossfade, and the caption composes
// name + structural definition from frame.lookLine.
assert.ok(viewer.includes('performance.looks.structural'), 'viewer resolves structural looks');
assert.ok(viewer.includes('def.stratum && finite(height) && height >= def.stratum.thresholdM'), 'stratum resolved per feature on real measured height');
assert.ok(viewer.includes('frame.lookLine'), 'caption composes the structural definition');
console.log('PASS: EXP-047 structural looks (set pinned, no-hue audit, >=2-axis separation per adjacent pair, freeze contract, lookLine published, EXP-030 untouched)');

// D1 contract (EXP-026 appendix): the shadow-blocker diagnostic is
// NOT a piece. exp026-shadow-diag is a verbatim clone of
// exp026-shadow-only (same field, sun, sweep, invisibility) plus
// performance.shadowDiag — a viewer-side-only flag that enables the
// SDK's shadow map debug viewers so a real-Chrome session can
// discriminate the EXP-026 blocker (building depth in the cascade
// maps => receive-side; empty maps => caster-side). stage.ts never
// reads the flag, so the stage timeline must be identical to the
// original piece's, and no other recipe may set it.
const exp026orig = performances.find(r => r.id === 'exp026-shadow-only');
const exp026diag = performances.find(r => r.id === 'exp026-shadow-diag');
assert.ok(exp026orig, 'exp026-shadow-only performance exists');
assert.ok(exp026diag, 'exp026-shadow-diag performance exists');
assert.ok(exp026diag.title.includes('診断用'), 'the diagnostic is labelled as a diagnostic in its title');
// Clone fidelity: everything except id/title/shadowDiag is the
// original's, field for field.
for (const field of ['experiment', 'place', 'time', 'mode', 'seed']) assert.deepEqual(exp026diag[field], exp026orig[field], `diag clone keeps ${field}`);
assert.deepEqual(JSON.parse(JSON.stringify(exp026diag.cameraOverride)), JSON.parse(JSON.stringify(exp026orig.cameraOverride)), 'diag clone keeps cameraOverride');
const diagPerf = JSON.parse(JSON.stringify(exp026diag.performance));
assert.equal(diagPerf.shadowDiag, true, 'diag sets shadowDiag');
delete diagPerf.shadowDiag;
assert.deepEqual(diagPerf, JSON.parse(JSON.stringify(exp026orig.performance)), 'diag performance = original performance + shadowDiag, nothing else');
// Isolation: exactly one recipe in the whole set carries the flag,
// and the original piece does not.
assert.deepEqual(JSON.parse(JSON.stringify(timeline.RECIPES.filter(r => r.performance?.shadowDiag).map(r => r.id))), ['exp026-shadow-diag'], 'shadowDiag is set on the diagnostic recipe alone');
assert.equal(exp026orig.performance.shadowDiag, undefined, 'exp026-shadow-only does not set shadowDiag');
// Timeline parity: the flag is viewer-side only, so stageFrame
// output (camera, sun sweep, shot, progress) is identical.
for (const t of [0, 3.7, 8, 12, 19.3, 24, 31.5]) {
  const a = timeline.stageFrame(exp026orig, t);
  const b = timeline.stageFrame(exp026diag, t);
  assert.deepEqual(JSON.parse(JSON.stringify(b.camera)), JSON.parse(JSON.stringify(a.camera)), `diag camera identical at ${t}s`);
  assert.equal(b.sunDate, a.sunDate, `diag sunDate identical at ${t}s`);
  assert.equal(b.shotIndex, a.shotIndex, `diag shotIndex identical at ${t}s`);
  assert.equal(b.progress, a.progress, `diag progress identical at ${t}s`);
}
// Viewer wiring: the SDK viewers are enabled only under the flag
// (the guard precedes the assignment), the readback and the live
// viewer count are published to the stage state, and the probe
// line carries the shadowdiag segment.
assert.ok(viewer.includes('recipe.performance?.shadowDiag'), 'viewer guards the diagnostic wiring on the flag');
assert.ok(viewer.includes('shadowMapViewersEnabled = true'), 'viewer enables the SDK shadow map viewers');
assert.ok(viewer.indexOf('recipe.performance?.shadowDiag') < viewer.indexOf('shadowMapViewersEnabled = true'), 'the flag guard precedes the enabling assignment');
assert.ok(viewer.includes('shadowViewersEnabled'), 'viewer publishes the enabled readback');
assert.ok(viewer.includes('shadowViewerCount'), 'viewer publishes the live cascade viewer count');
assert.ok(viewer.includes('shadowdiag viewers'), 'probe line carries the shadowdiag segment');
console.log('PASS: D1 shadow diagnostic (verbatim clone + shadowDiag only, flag isolated to one recipe, timeline identical to exp026-shadow-only, viewer wiring guarded)');

// EXP-048 contract: the frontRing opt-in is carried by exactly
// two recipes — the spike (exp048-spike-ring, the gate proof,
// retained as a take with the ORIGINAL fixed 60 m band) and the
// piece (exp048-front-ring『前線の輪』, the same clone plus
// bandScale, the spike proof's large-radius refinement). Both are
// verbatim clones of EXP-028's established piece plus the flag,
// the flag is viewer-side only (stage.ts publishes the same
// frontRadius for all three recipes, so the timeline — camera,
// front radius, place readout — is identical), the ring desc
// follows the proven EXP-039 mechanism class (MeshDescWith-
// SelectiveEffect + shader uniforms + setupMaterialForMRT), and
// EXP-028 itself does not carry the flag. Rendering is NOT
// established by this test; the visual CHECKs are separate
// (EXP-048.md).
const exp028orig = performances.find(r => r.id === 'exp028-sound-front');
const exp048spike = performances.find(r => r.id === 'exp048-spike-ring');
assert.ok(exp028orig, 'exp028-sound-front performance exists');
assert.ok(exp048spike, 'exp048-spike-ring performance exists');
assert.ok(exp048spike.title.includes('スパイク'), 'the spike is labelled as a spike in its title');
assert.ok(exp048spike.title.includes('作品ではない'), 'the spike title states it is not the piece');
// Clone fidelity: everything except id/title/experiment/frontRing
// is the original's, field for field.
for (const field of ['place', 'time', 'mode', 'seed']) assert.deepEqual(exp048spike[field], exp028orig[field], `spike clone keeps ${field}`);
assert.deepEqual(JSON.parse(JSON.stringify(exp048spike.cameraOverride)), JSON.parse(JSON.stringify(exp028orig.cameraOverride)), 'spike clone keeps cameraOverride');
const spikePerf = JSON.parse(JSON.stringify(exp048spike.performance));
assert.deepEqual(spikePerf.frontRing, { bandWidth: 60, height: 15 }, 'spike sets frontRing { bandWidth: 60, height: 15 }');
assert.equal(exp048spike.performance.frontRing.bandScale, undefined, 'spike sets NO bandScale — its band stays the original fixed 60 m');
delete spikePerf.frontRing;
assert.deepEqual(spikePerf, JSON.parse(JSON.stringify(exp028orig.performance)), 'spike performance = original performance + frontRing, nothing else');
// Isolation: exactly three recipes in the whole set carry the
// flag — the spike, the piece, and EXP-049's two-fronts piece
// (whose own contract block below pins its use) — and the
// established EXP-028 piece does not.
assert.deepEqual(JSON.parse(JSON.stringify(timeline.RECIPES.filter(r => r.performance?.frontRing).map(r => r.id))), ['exp048-spike-ring', 'exp048-front-ring', 'exp049-two-fronts', 'exp054-two-fronts', 'exp060-two-fronts-tint', 'exp069-two-fronts-display'], 'frontRing is set on the spike, the piece, exp049 and its exp054/exp060/exp069 re-draws alone');
assert.equal(exp028orig.performance.frontRing, undefined, 'exp028-sound-front does not set frontRing');
// Timeline parity: the flag is viewer-side only, so stageFrame
// output — camera AND the front clock the ring will ride — is
// identical for both recipes.
for (const t of [0, 0.9, 3, 8.75, 11.9, 12, 12.9, 20.75, 24, 31.5]) {
  const a = timeline.stageFrame(exp028orig, t);
  const b = timeline.stageFrame(exp048spike, t);
  assert.deepEqual(JSON.parse(JSON.stringify(b.camera)), JSON.parse(JSON.stringify(a.camera)), `spike camera identical at ${t}s`);
  assert.equal(b.frontRadius, a.frontRadius, `spike frontRadius identical at ${t}s`);
  assert.equal(b.frontPlace, a.frontPlace, `spike frontPlace identical at ${t}s`);
  assert.equal(b.shotIndex, a.shotIndex, `spike shotIndex identical at ${t}s`);
  assert.equal(b.progress, a.progress, `spike progress identical at ${t}s`);
}
// The front clock itself, restated for the spike's record: real
// 343 m/s, no compression, wrapping at the 12 s cycle.
assert.equal(timeline.stageFrame(exp048spike, 3).frontRadius, 343 * 3, 'front radius is 343 m/s x elapsed');
assert.equal(timeline.stageFrame(exp048spike, 12).frontRadius, 0, 'front radius wraps at cycleSec');
// Desc statics: the proven mechanism class, one radius uniform,
// humo's depth-off additive form.
const ringSrc = read('src/frontRingMesh.ts');
assert.ok(ringSrc.includes('extends MeshDescWithSelectiveEffect'), 'ring desc extends MeshDescWithSelectiveEffect');
assert.ok(ringSrc.includes('setupMaterialForMRT'), 'ring desc wires the selective-bloom MRT path');
assert.ok(ringSrc.includes('uniform float uRadius'), 'ring radius is a shader uniform');
assert.ok(ringSrc.includes('uniform float uBandScale'), 'band scale is a shader uniform');
assert.ok(ringSrc.includes('max(uBandWidth, uRadius * uBandScale)'), 'shader band = max(base width, radius x scale)');
assert.ok(ringSrc.includes('uBandScale: { value: bandScale }'), 'desc wires the bandScale uniform from config');
assert.ok(ringSrc.includes('setRadius(v: number)'), 'ring desc exposes the setRadius driver');
assert.ok(ringSrc.includes('AdditiveBlending'), 'ring material is additive (humo form)');
assert.ok(ringSrc.includes('depthTest: false'), 'ring material has depth test off (humo form)');
assert.ok(ringSrc.includes('depthWrite: false'), 'ring material writes no depth');
// Viewer wiring: registration and addMesh only under the flag, the
// tick hands the mesh the frame's own frontRadius, and the reset
// hides the ring alongside frontRadius = -1.
assert.ok(viewer.includes('recipe.performance?.frontRing'), 'viewer guards the ring wiring on the flag');
assert.ok(viewer.includes('registerMesh("frontRing", FrontRingDesc as any)'), 'viewer registers the ring desc');
assert.ok(viewer.includes('heightReference: "terrain"'), 'ring is terrain-referenced');
assert.ok(viewer.includes('ringMesh.ref.setRadius(frame.frontRadius)'), 'tick drives the ring with the published frontRadius');
assert.ok(viewer.includes('ringMesh.ref.setRadius(-1)'), 'pageshow reset hides the ring');
assert.ok(viewer.includes('bandScale: recipe.performance.frontRing.bandScale'), 'viewer passes bandScale through to the desc');
// EXP-048 PIECE 『前線の輪』: the same clone discipline as the
// spike, plus bandScale — and the band arithmetic the shader
// implements, restated in JS and pinned at the radii the design
// turns on (EXP-048.md).
const exp048piece = performances.find(r => r.id === 'exp048-front-ring');
assert.ok(exp048piece, 'exp048-front-ring performance exists');
assert.equal(exp048piece.experiment, 'EXP-048', 'piece belongs to EXP-048');
assert.ok(exp048piece.title.includes('前線の輪'), 'piece title names the piece');
assert.ok(exp048piece.title.includes('輪は音の前線そのもの'), 'piece caption names the ring as the sound front itself, drawn');
assert.ok(!exp048piece.title.includes('スパイク') && !exp048piece.title.includes('作品ではない'), 'piece is not labelled as a spike');
for (const field of ['place', 'time', 'mode', 'seed']) assert.deepEqual(exp048piece[field], exp028orig[field], `piece clone keeps ${field}`);
assert.deepEqual(JSON.parse(JSON.stringify(exp048piece.cameraOverride)), JSON.parse(JSON.stringify(exp028orig.cameraOverride)), 'piece clone keeps cameraOverride');
const piecePerf = JSON.parse(JSON.stringify(exp048piece.performance));
assert.deepEqual(piecePerf.frontRing, { bandWidth: 60, height: 15, bandScale: 0.04 }, 'piece sets frontRing { bandWidth: 60, height: 15, bandScale: 0.04 }');
delete piecePerf.frontRing;
assert.deepEqual(piecePerf, JSON.parse(JSON.stringify(exp028orig.performance)), 'piece performance = original performance + frontRing, nothing else');
// Timeline parity: the piece rides the identical front clock and
// framing as the original (the flag is viewer-side only).
for (const t of [0, 0.9, 3, 8.75, 11.9, 12, 12.9, 20.75, 24, 31.5]) {
  const a = timeline.stageFrame(exp028orig, t);
  const b = timeline.stageFrame(exp048piece, t);
  assert.deepEqual(JSON.parse(JSON.stringify(b.camera)), JSON.parse(JSON.stringify(a.camera)), `piece camera identical at ${t}s`);
  assert.equal(b.frontRadius, a.frontRadius, `piece frontRadius identical at ${t}s`);
  assert.equal(b.frontPlace, a.frontPlace, `piece frontPlace identical at ${t}s`);
  assert.equal(b.shotIndex, a.shotIndex, `piece shotIndex identical at ${t}s`);
  assert.equal(b.progress, a.progress, `piece progress identical at ${t}s`);
}
// Band arithmetic (the shader's max(uBandWidth, uRadius x
// uBandScale), restated): the spike (scale 0) is the fixed 60 m
// at every radius; the piece is identical inside the 1,500 m
// crossover, then grows as 4% of the radius — 2.07x at the
// ~3.1 km data edge, 2.33x at 3,500 m, 2.74x at the 4,116 m
// cycle end — and stays narrower than the ignition wake
// (343 m/s x 0.45 s = 154.35 m) everywhere buildings exist.
const bandAt = (scale, r) => Math.max(60, r * scale);
for (const r of [0, 500, 1500, 3100, 3500, 4116]) assert.equal(bandAt(0, r), 60, `spike band fixed at 60 m (r=${r})`);
assert.equal(bandAt(0.04, 0), 60, 'piece band starts at the base width');
assert.equal(bandAt(0.04, 1500), 60, 'piece band = spike band at the 1,500 m crossover');
assert.equal(bandAt(0.04, 3100), 124, 'piece band at the data edge');
assert.equal(bandAt(0.04, 3500), 140, 'piece band at 3,500 m');
assert.ok(Math.abs(bandAt(0.04, 4116) - 164.64) < 0.01, 'piece band at the cycle end');
assert.ok(bandAt(0.04, 3500) / 60 >= 2 && bandAt(0.04, 3500) / 60 <= 3, 'piece band at 3,500 m is 2-3x the spike band');
assert.ok(bandAt(0.04, 3100) < 343 * 0.45, 'piece band stays narrower than the ignition wake inside the building field');
console.log('PASS: EXP-048 spike + piece (frontRing clones of EXP-028, flag isolated to spike + piece + exp049, spike band fixed / piece band radius-scaled, front clock identical, ring desc = proven MeshDesc class, viewer wiring guarded)');

// EXP-049 contract: 『二つの前線』 — EXP-028's law with TWO
// simultaneous strikes (front.centers: Tokyo Station and
// Akihabara, 2,014 m apart, chosen by census measurement —
// EXP-049.md). stageFrame publishes the strike centers with the
// radius (frontCenters); the viewer's front style measures each
// building's distance to the NEAREST center via stage.ts's pure
// frontDistanceAt, so a building flashes when the FIRST front
// reaches it; both rings are drawn (two FrontRingDesc instances,
// the EXP-048 piece's band treatment on each). Single-center
// behaviour is regression-pinned: exp028/exp048 publish the
// single recipe target, and frontDistanceAt with one center is
// the EXP-028 style formula verbatim. Rendering is NOT
// established by this test; the visual CHECKs are separate
// (EXP-049.md).
const exp049 = performances.find(r => r.id === 'exp049-two-fronts');
assert.ok(exp049, 'exp049-two-fronts performance exists');
assert.equal(exp049.experiment, 'EXP-049', 'piece belongs to EXP-049');
assert.ok(exp049.title.includes('二つの前線'), 'title names the piece');
assert.ok(exp049.title.includes('東京駅と秋葉原'), 'caption names both strike places');
assert.ok(exp049.title.includes('届いた方の前線で光る'), 'caption states the law: a building lights on the front that reaches it');
// Clone fidelity vs the EXP-048 piece: field, ring config and
// the front clock are verbatim; front.centers, the radius
// readout bands and the title are new. The FRAMING was verbatim
// in session 1 and was RE-AUTHORED in session 2 (CHECK 2: the
// single-front framing never held both intersection points in
// frame together, and the ESE point's Sumida crossing fell at
// the frame's right edge) — the pins below are the session-2
// measured framing, not EXP-048 parity (EXP-049.md).
for (const field of ['place', 'time', 'mode', 'seed']) assert.deepEqual(exp049[field], exp048piece[field], `exp049 keeps ${field}`);
assert.deepEqual(JSON.parse(JSON.stringify(exp049.cameraOverride)), { lng: 139.7671, lat: 35.6812, distance: 2800, heading: 355, pitch: -47 }, 'session-2 framing: the override target stays on strike A (viewer.ts anchors ring A and the markers at the recipe target), pulled back to 2,800 m looking NNE');
assert.deepEqual(JSON.parse(JSON.stringify(exp049.performance.shots)), [
  { camera: { lng: 139.7702, lat: 35.6899, distance: 2800, heading: 10, pitch: -47 }, durationSec: 8, ease: 'inout' },
  { camera: { lng: 139.7702, lat: 35.6899, distance: 2800, heading: 25, pitch: -47 }, durationSec: 8, ease: 'inout' },
  { camera: { lng: 139.7856, lat: 35.6863, distance: 1700, heading: 105, pitch: -46 }, durationSec: 8, ease: 'inout' },
], 'session-2 framing: shots 1-2 are the journey framing centred on the strike midpoint M (Uchikanda); shot 3 is the closer Sumida-crossing shot (ease inout — measured: ease out breaks the priority window, EXP-049.md)');
assert.deepEqual(JSON.parse(JSON.stringify(exp049.performance.frontRing)), { bandWidth: 60, height: 15, bandScale: 0.04 }, 'exp049 rings use the EXP-048 piece band treatment');
assert.equal(exp049.performance.loop, true, 'exp049 loops');
assert.equal(exp049.performance.clouds, 'off', 'exp049 keeps clouds off (EXP-028 discipline)');
const front049 = JSON.parse(JSON.stringify(exp049.performance.front));
const centers049 = front049.centers;
delete front049.centers; delete front049.places;
assert.deepEqual(front049, { speed: 343, flashSec: 0.45, cycleSec: 12 }, 'exp049 front clock is EXP-028 verbatim');
assert.deepEqual(centers049, [{ lng: 139.7671, lat: 35.6812, label: '東京駅' }, { lng: 139.7733, lat: 35.6987, label: '秋葉原' }], 'two named strike centers: Tokyo Station, then Akihabara');
// Center A is the recipe target — the same anchor EXP-048's ring
// and style use — so ring A and center A coincide structurally.
assert.deepEqual({ lng: centers049[0].lng, lat: centers049[0].lat }, { lng: exp049.cameraOverride.lng, lat: exp049.cameraOverride.lat }, 'center A = the recipe target');
// front.centers is set on exp049 and its exp054/exp060 re-draws alone in
// the whole recipe set.
assert.deepEqual(JSON.parse(JSON.stringify(timeline.RECIPES.filter(r => r.performance?.front?.centers).map(r => r.id))), ['exp049-two-fronts', 'exp054-two-fronts', 'exp060-two-fronts-tint', 'exp069-two-fronts-display'], 'front.centers is set on exp049, exp054, exp060 and exp069 alone');
// The strike separation, restated through the shipped helper:
// 2,014 m (EXP-049.md's measurement); the rings' intersections
// are born at half of it, at cycle time (D/2)/343 = 2.94 s.
const fd049 = timeline.frontDistanceAt;
const dAB049 = fd049([centers049[0]], centers049[1].lng, centers049[1].lat);
assert.ok(Math.abs(dAB049 - 2014) < 2, `strikes are 2,014 m apart (helper measures ${dAB049.toFixed(1)})`);
assert.ok(Math.abs(dAB049 / 2 / 343 - 2.94) < 0.01, 'intersections are born at 2.94 s');
// stageFrame publication: exp049 publishes both centers; the
// single-center recipes publish the single recipe target — at
// every sampled time, in both cycles.
for (const t of [0, 3, 12.5, 20]) {
  assert.deepEqual(JSON.parse(JSON.stringify(timeline.stageFrame(exp049, t).frontCenters)), centers049, `exp049 publishes both centers at ${t}s`);
  assert.deepEqual(JSON.parse(JSON.stringify(timeline.stageFrame(exp028orig, t).frontCenters)), [{ lng: 139.7671, lat: 35.6812 }], `exp028 publishes the single target at ${t}s`);
  assert.deepEqual(JSON.parse(JSON.stringify(timeline.stageFrame(exp048piece, t).frontCenters)), [{ lng: 139.7671, lat: 35.6812 }], `exp048 piece publishes the single target at ${t}s`);
}
// The front clock is unchanged by the second strike: radius,
// shot index and progress parity with the EXP-048 piece at every
// sample (frontPlace differs by design — the readout bands are
// re-authored for the two-front geography). The CAMERA no longer
// has parity: session 2 re-authored the framing (see the pins
// above), and its measured expectation is pinned below instead.
for (const t of [0, 0.9, 3, 8.75, 11.9, 12, 12.9, 20.75, 24, 31.5]) {
  const a = timeline.stageFrame(exp048piece, t);
  const b = timeline.stageFrame(exp049, t);
  assert.equal(b.frontRadius, a.frontRadius, `exp049 frontRadius identical at ${t}s`);
  assert.equal(b.shotIndex, a.shotIndex, `exp049 shotIndex identical at ${t}s`);
  assert.equal(b.progress, a.progress, `exp049 progress identical at ${t}s`);
}
// Session-2 framing expectation, measured in EXP-049.md with
// this same model: through the PRIORITY WINDOW (front radius
// 1,007..1,765 m — the intersections' birth at M through the
// ESE point's Sumida crossing) BOTH published intersection
// points AND BOTH strike centres are in frame at every sample,
// in both cycles. Pinhole model = the EXP-028 adjustment
// round's: vertical FOV 45, aspect 1.6, margin 1.0 (frame edge);
// points are ground points (z = 0) in A-relative metres.
const proj049 = (cam, lng, lat) => {
  const kx = 111320 * Math.cos(35.6812 * Math.PI / 180);
  const tx = (cam.lng - 139.7671) * kx, ty = (cam.lat - 35.6812) * 110540;
  const px = (lng - 139.7671) * kx, py = (lat - 35.6812) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: px - E.x, y: py - E.y, z: -E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return false;
  const tanV = Math.tan(22.5 * Math.PI / 180);
  return Math.abs((v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV)) <= 1.0 &&
    Math.abs((v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV)) <= 1.0;
};
for (const cyc of [0, 12]) {
  for (let tau = 1007 / 343 + 0.05; tau <= 1765 / 343; tau += 0.1) {
    const frame = timeline.stageFrame(exp049, tau + cyc);
    assert.equal(frame.frontIntersections.length, 2, `two intersections published in the priority window (cycle ${cyc / 12 + 1}, tau ${tau.toFixed(2)})`);
    for (const c of frame.frontCenters) assert.ok(proj049(frame.camera, c.lng, c.lat), `strike centre ${c.label} in frame in the priority window (cycle ${cyc / 12 + 1}, tau ${tau.toFixed(2)})`);
    for (const p of frame.frontIntersections) assert.ok(proj049(frame.camera, p.lng, p.lat), `intersection in frame in the priority window (cycle ${cyc / 12 + 1}, tau ${tau.toFixed(2)})`);
  }
}
// The radius readout names the two-front events at their
// measured radii: intersection birth at r = 1,007 m (t = 3 s),
// the ESE intersection's Sumida crossing at r = 1,765 m.
assert.equal(timeline.stageFrame(exp049, 1).frontPlace, '東京駅・秋葉原', 'readout at r=343 m names both strikes');
assert.equal(timeline.stageFrame(exp049, 3).frontPlace, '内神田で二つの輪が触れる', 'readout at r=1,029 m: the intersections exist (born at 1,007 m)');
assert.equal(timeline.stageFrame(exp049, 5.2).frontPlace, '交点が隅田川を渡る', 'readout at r=1,784 m: past the Sumida crossing (1,765 m)');
assert.equal(timeline.stageFrame(exp049, 10).frontPlace, '前線は街の端へ', 'readout at r=3,430 m');
// Two-center arrival math — the shipped frontDistanceAt the
// viewer's style calls. Anchors are the census buildings the
// design measurement turned on (EXP-049.md).
assert.equal(fd049(centers049, centers049[0].lng, centers049[0].lat), 0, 'distance at strike A is 0');
assert.equal(fd049(centers049, centers049[1].lng, centers049[1].lat), 0, 'distance at strike B is 0');
// (1) A building at Akihabara flashes on B's schedule:
// bldg_f4aa8b07 (Kanda-Hanaokacho) is ~11 m from B — arrival
// ~0.03 s — where A's front alone would reach it at ~5.85 s.
const kanda049 = { lng: 139.77320620656414, lat: 35.69863579028683 };
assert.ok(fd049(centers049, kanda049.lng, kanda049.lat) < 30, 'the Akihabara building is ~11 m from strike B');
assert.ok(fd049(centers049, kanda049.lng, kanda049.lat) / 343 < 0.1, 'it flashes at ~0.03 s — B schedule');
assert.ok(fd049([centers049[0]], kanda049.lng, kanda049.lat) / 343 > 5.8, 'on A schedule alone it would flash at ~5.85 s');
// (2) A building on the bisector flashes when the intersections
// pass: bldg_f842a70c (Nihonbashi-Ningyocho), ~1,298 m along the
// ESE leg — the two arrivals coincide there, and the flash time
// equals the intersection passing time sqrt((D/2)^2 + s^2)/343.
const ningyo049 = { lng: 139.78404819560717, lat: 35.68685702579481 };
const dNin049 = fd049(centers049, ningyo049.lng, ningyo049.lat);
assert.ok(Math.abs(dNin049 - 1639) < 40, `bisector anchor distance (measured ${dNin049.toFixed(0)})`);
assert.ok(Math.abs(fd049([centers049[0]], ningyo049.lng, ningyo049.lat) - fd049([centers049[1]], ningyo049.lng, ningyo049.lat)) < 60, 'the two arrivals coincide on the bisector');
assert.ok(Math.abs(dNin049 / 343 - Math.sqrt((dAB049 / 2) ** 2 + 1298 ** 2) / 343) < 0.15, 'its flash time = the intersection passing time');
// (3) Control: a building at the station stays on A's schedule
// (bldg_2b101e06, Marunouchi, ~15 m from A).
const maru049 = { lng: 139.76708718492932, lat: 35.68133773930495 };
assert.ok(fd049(centers049, maru049.lng, maru049.lat) < 30, 'the station building is ~15 m from strike A');
// Single-center regression: frontDistanceAt with one center IS
// the EXP-028 style formula, restated here independently.
const legacy049 = (c, x, y) => Math.hypot((x - c.lng) * 111320 * Math.cos(c.lat * Math.PI / 180), (y - c.lat) * 110540);
for (const [x, y] of [[139.7671, 35.6812], [139.78, 35.67], [139.7513, 35.6939], [139.79, 35.7], [139.7733, 35.6987]]) {
  assert.equal(fd049([centers049[0]], x, y), legacy049(centers049[0], x, y), `single-center distance = legacy formula at ${x},${y}`);
}
// No centroid, no distance, no flash (the EXP-028 discipline).
assert.equal(fd049(centers049, undefined, undefined), Number.POSITIVE_INFINITY, 'missing centroid never flashes');
assert.equal(fd049(centers049, NaN, 35.68), Number.POSITIVE_INFINITY, 'NaN centroid never flashes');
assert.equal(fd049([], 139.7671, 35.6812), Number.POSITIVE_INFINITY, 'no centers = no distance');
// Viewer wiring: the style measures through the shared helper
// over the tick-published centers; ring B is a second addMesh at
// the second center, driven and reset with ring A.
assert.ok(viewer.includes('frontDistanceAt'), 'viewer style uses the shared frontDistanceAt');
assert.ok(viewer.includes('frontCentersNow = frame.frontCenters'), 'tick publishes the centers with the radius');
assert.ok(viewer.includes('(stageState as any).frontCenters = frame.frontCenters'), 'stageState exposes the centers');
assert.ok(viewer.includes('frontCentersNow ?? [{ lng: camera.lng, lat: camera.lat }]'), 'style falls back to the single recipe target');
assert.ok(viewer.includes('ringMeshB'), 'viewer carries the second ring handle');
assert.ok(viewer.includes('strikeCenters[1].lng'), 'second ring anchored at the second center');
assert.ok(viewer.includes('ringMeshB.ref.setRadius(frame.frontRadius)'), 'tick drives ring B with the same radius');
assert.ok(viewer.includes('ringMeshB.ref.setRadius(-1)'), 'pageshow reset hides ring B');
assert.ok(viewer.includes('frontCentersNow = undefined'), 'pageshow reset clears the centers');
// Session 2: the rings' intersection points — stage.ts's pure
// frontIntersectionPoints (the intersections are born at the
// midpoint when the expanding equal circles touch, then travel
// the perpendicular bisector), published by stageFrame for
// two-center fronts only, and marked in the viewer by two
// FrontIntersectionDesc discs. The crease flash is mathematically
// identical to ring arrival (CHECK 1), so the marker makes the
// computed intersection itself visible — it is data, not
// decoration (EXP-049.md).
const fi049 = timeline.frontIntersectionPoints;
// Before the rings touch there are no intersections.
assert.deepEqual(JSON.parse(JSON.stringify(fi049(centers049, 0))), [], 'no intersections at radius 0');
assert.deepEqual(JSON.parse(JSON.stringify(fi049(centers049, 1006))), [], 'no intersections before the rings touch (r < D/2 = 1,007 m)');
assert.deepEqual(JSON.parse(JSON.stringify(fi049([centers049[0]], 2000))), [], 'one center has no intersections');
assert.deepEqual(JSON.parse(JSON.stringify(fi049(centers049, NaN))), [], 'non-finite radius has no intersections');
// At the birth radius exactly one point exists: the midpoint.
const birth049 = fi049(centers049, dAB049 / 2);
assert.equal(birth049.length, 1, 'at r = D/2 the two intersections are one point');
assert.ok(Math.abs(birth049[0].lng - 139.7702) < 0.0002 && Math.abs(birth049[0].lat - 35.68995) < 0.0002, 'the birth point is the midpoint (Uchikanda)');
// At the Sumida-crossing radius (1,765 m) the ESE point is the
// design doc's crossing (s = 1,450 m along the bisector, the
// river's west bank at lng 139.7855 — EXP-049.md).
const cross049 = fi049(centers049, 1765);
assert.equal(cross049.length, 2, 'two intersections at the crossing radius');
assert.ok(Math.abs(cross049[0].lng - 139.7856) < 0.001 && Math.abs(cross049[0].lat - 35.6863) < 0.001, `ESE intersection at the Sumida crossing (got ${cross049[0].lng.toFixed(4)}, ${cross049[0].lat.toFixed(4)})`);
assert.ok(cross049[0].lng > cross049[1].lng, 'east point first, west point second');
// When the bisector anchor flashes, an intersection is AT the
// building: at radius = the Ningyocho building's min distance,
// the nearest intersection is within its off-bisector offset.
const atFlash049 = fi049(centers049, dNin049);
assert.equal(atFlash049.length, 2, 'intersections exist at the bisector flash radius');
assert.ok(Math.min(...atFlash049.map(p => fd049([p], ningyo049.lng, ningyo049.lat))) < 60, 'when the bisector building flashes, an intersection passes the building');
// Publication: exp049 publishes [] before the touch and the pure
// function's points after it; single-center recipes publish
// undefined at every time.
assert.deepEqual(JSON.parse(JSON.stringify(timeline.stageFrame(exp049, 2).frontIntersections)), [], 'exp049 publishes [] before the rings touch');
const frame049s2 = timeline.stageFrame(exp049, 5.2);
assert.equal(frame049s2.frontIntersections.length, 2, 'exp049 publishes both intersections mid-cycle');
assert.deepEqual(JSON.parse(JSON.stringify(frame049s2.frontIntersections)), JSON.parse(JSON.stringify(fi049(centers049, frame049s2.frontRadius))), 'published points = the pure function at the published radius');
assert.equal(timeline.stageFrame(exp028orig, 5).frontIntersections, undefined, 'exp028 publishes no intersections');
assert.equal(timeline.stageFrame(exp048piece, 5).frontIntersections, undefined, 'exp048 publishes no intersections');
// Marker wiring: two FrontIntersectionDesc instances, created
// only under the two-center branch, driven from the published
// points in the front tick, hidden on pageshow reset. The desc
// is the proven selective-effect class with the MRT wiring.
const markerSrc = read('src/frontIntersectionMesh.ts');
assert.ok(markerSrc.includes('FrontIntersectionDesc extends MeshDescWithSelectiveEffect'), 'marker desc = proven selective-effect MeshDesc class');
assert.ok(markerSrc.includes('setupMaterialForMRT'), 'marker desc uses the MRT/bloom wiring');
assert.ok(viewer.includes('registerMesh("frontIntersection", FrontIntersectionDesc as any)'), 'viewer registers the marker desc');
assert.ok(viewer.includes('frontIntersectionsNow = frame.frontIntersections'), 'tick publishes the intersections with the radius');
assert.ok(viewer.includes('(stageState as any).frontIntersections = frame.frontIntersections'), 'stageState exposes the intersections');
assert.ok(viewer.includes('intersectionMeshes[i].ref.setPoint('), 'tick places each marker via setPoint');
assert.ok(viewer.includes('frontIntersectionsNow = undefined'), 'pageshow reset clears the intersections');
assert.ok(viewer.includes('m.ref.setPoint(0, 0, false)'), 'pageshow reset hides the markers');
console.log('PASS: EXP-049 two fronts (centers named on exp049 and its exp054 re-draw, stageFrame publishes frontCenters, min-distance arrival math on census anchors, bisector flash = intersection passing time, single-center regression = EXP-028 formula, front clock parity with EXP-048, two-ring wiring driven + reset, session-2 intersection points: birth at midpoint / Sumida crossing anchor / published two-center only, marker wiring isolated + driven + reset, session-2 framing re-measured: priority window holds both intersections + both centres in frame in both cycles, projection-pinned)');

// EXP-050 contract: the storeys map is opt-in
// (performance.storeysMap), its assembly clock is stage.ts's
// pure storeysMapAt published as storeysMapStep /
// storeysMapStepElapsed / storeysMapMinClass /
// storeysMapFlashClass / storeysMapPhase ONLY for this recipe,
// its mesh is EXP-039's VolumeRidgeDesc subclassed on the
// EXP-050 hooks (ridgeData / ridgeShaders / ridgeUniforms —
// whose base defaults reproduce EXP-039/044 exactly) and fed
// by the SAME baked aggregation as EXP-044
// (src/storeysCells.ts), and the class design is pinned
// against the measured distribution of EXP-050.md: five
// classes on the standing cells' [50 / 80 / 95 / 99]
// storeys-sum percentiles (thresholds 119 / 228 / 319 / 363;
// class counts 524 / 314 / 157 / 42 / 11; class storeys
// 24,560 / 54,182 / 42,038 / 14,298 / 4,218), the Ginza peak
// (411 storeys) in the top class, and the inversion anchor —
// EXP-039's volume peak (Otemachi, 81 storeys, 39th
// percentile) in the BOTTOM class. Coverage-dark cells (125)
// belong to no class and are excluded from every count.
const tl050 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, storeysMapAt, storeysClassOf, RECIPES});');
const exp050 = performances.find(r => r.id === 'exp050-storeys-map');
assert.ok(exp050, 'exp050-storeys-map performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp050.performance.storeysMap)), { classCount: 5, thresholds: [119, 228, 319, 363], shades: [0.282, 0.435, 0.598, 0.773, 0.959], startSec: 2, stepSec: 3.6, flashSec: 0.45 }, 'storeys map config = EXP-050.md design (session-2 shades)');
assert.equal(exp050.performance.voidGround, true, 'exp050 stands in the void');
assert.equal(exp050.performance.storeysRidge, undefined, 'the map is not the terrain (no extrusion)');
assert.equal(exp050.performance.volumeRidge, undefined, 'the map is not the volume ridge');
for (const r of tl050.RECIPES) {
  // EXP-055 is the flag's second user (field: "shinjuku") and
  // EXP-056 its third (field: "tallest") and EXP-062 its fourth
  // (field: "shinjuku-tallest") — their own contract
  // blocks pin them; every other recipe stays out.
  if (r.id === 'exp050-storeys-map' || r.id === 'exp055-shinjuku-storeys' || r.id === 'exp056-tallest-map' || r.id === 'exp062-shinjuku-tallest') continue;
  assert.equal(r.performance?.storeysMap, undefined, `${r.id} must not set storeysMap`);
}
// Framing: the wide shot is EXP-039's adjusted wide verbatim;
// the medium shot is centred on the class>=3 cells' measured
// centroid (Kanda-Nihonbashi) — see EXP-050.md.
assert.deepEqual(JSON.parse(JSON.stringify(exp050.cameraOverride)), JSON.parse(JSON.stringify(exp039.cameraOverride)), 'cameraOverride = EXP-039 wide verbatim');
assert.deepEqual(JSON.parse(JSON.stringify(exp050.performance.shots[0].camera)), JSON.parse(JSON.stringify(exp039.performance.shots[0].camera)), 'wide shot verbatim from EXP-039');
assert.deepEqual(JSON.parse(JSON.stringify(exp050.performance.shots[2].camera)), JSON.parse(JSON.stringify(exp039.performance.shots[2].camera)), 'return shot verbatim from EXP-039');
assert.deepEqual(JSON.parse(JSON.stringify(exp050.performance.shots[1].camera)), { lng: 139.7757, lat: 35.68504, distance: 1800, heading: 315, pitch: -50 }, 'medium targets the high-ground centroid (Kanda-Nihonbashi)');
// The assembly clock, as a pure function: darkness until
// startSec, one class per stepSec descending, accumulating
// (minClass never rises inside a loop), the entering class
// flashing only inside flashSec of its step's start, the
// complete map holding to the wrap, and a hard reset at 24 s.
const cfg050 = exp050.performance.storeysMap;
assert.deepEqual(JSON.parse(JSON.stringify(tl050.storeysMapAt(0, 24, cfg050))), { step: 0, stepElapsed: 0, minClass: 5, flashClass: -1, phase: 'empty' });
assert.equal(tl050.storeysMapAt(1.99, 24, cfg050).step, 0, 'nothing revealed before startSec');
assert.deepEqual(JSON.parse(JSON.stringify(tl050.storeysMapAt(2, 24, cfg050))), { step: 1, stepElapsed: 0, minClass: 4, flashClass: 4, phase: 'assemble' }, 'the top class enters at startSec, flashing');
assert.equal(tl050.storeysMapAt(2.44, 24, cfg050).flashClass, 4, 'still flashing inside flashSec');
assert.equal(tl050.storeysMapAt(2.46, 24, cfg050).flashClass, -1, 'the flash ends at flashSec');
assert.deepEqual([5.6, 9.2, 12.8, 16.4].map(t => tl050.storeysMapAt(t, 24, cfg050).step), [2, 3, 4, 5], 'one class per stepSec');
assert.deepEqual([5.6, 9.2, 12.8, 16.4].map(t => tl050.storeysMapAt(t, 24, cfg050).minClass), [3, 2, 1, 0], 'descending, accumulating');
assert.equal(tl050.storeysMapAt(16.4, 24, cfg050).phase, 'assemble', 'session 2: the bottom class gets its own entry step, not instant hold');
assert.equal(tl050.storeysMapAt(16.4, 24, cfg050).flashClass, 0, 'the last class still gets its entry flash');
assert.equal(tl050.storeysMapAt(19.99, 24, cfg050).phase, 'assemble', 'the bottom entry step runs a full stepSec');
assert.equal(tl050.storeysMapAt(20, 24, cfg050).phase, 'hold', 'hold begins at startSec + stepSec x classCount (20.0 s)');
assert.equal(tl050.storeysMapAt(23.99, 24, cfg050).phase, 'hold', 'the complete map holds to the wrap');
assert.equal(tl050.storeysMapAt(23.99, 24, cfg050).step, 5, 'complete to the wrap');
assert.deepEqual(JSON.parse(JSON.stringify(tl050.storeysMapAt(24, 24, cfg050))), { step: 0, stepElapsed: 0, minClass: 5, flashClass: -1, phase: 'empty' }, 'hard reset at the wrap');
let prevMin050 = 5;
for (let e = 0; e < 24; e += 0.1) {
  const st = tl050.storeysMapAt(e, 24, cfg050);
  assert.ok(st.minClass <= prevMin050, `accumulation: minClass never rises (t=${e})`);
  prevMin050 = st.minClass;
}
// stageFrame publishes map state only for exp050; exp050
// publishes no ridge/storeys-extrude state; controls publish
// no map state.
assert.equal(tl050.stageFrame(exp050, 1).storeysMapStep, 0);
assert.equal(tl050.stageFrame(exp050, 3).storeysMapStep, 1);
assert.equal(tl050.stageFrame(exp050, 3).storeysMapMinClass, 4);
assert.equal(tl050.stageFrame(exp050, 2.2).storeysMapFlashClass, 4, 'the entering class flashes in its first 0.45 s');
assert.equal(tl050.stageFrame(exp050, 3).storeysMapFlashClass, -1, 'the flash is over 0.45 s after entry');
assert.equal(tl050.stageFrame(exp050, 16.4).storeysMapMinClass, 0, 'the bottom class is on the map from 16.4 s');
assert.equal(tl050.stageFrame(exp050, 18).storeysMapPhase, 'assemble', 'session 2: the bottom entry phase is published as assemble');
assert.equal(tl050.stageFrame(exp050, 20).storeysMapPhase, 'hold');
assert.equal(tl050.stageFrame(exp050, 12).ridgeExtrude, undefined, 'exp050 does not publish EXP-039 state');
assert.equal(tl050.stageFrame(exp050, 12).storeysExtrude, undefined, 'exp050 does not publish EXP-044 state');
assert.equal(tl050.stageFrame(exp044, 12).storeysMapStep, undefined, 'exp044 exposes no map state');
assert.equal(tl050.stageFrame(exp039, 12).storeysMapStep, undefined, 'exp039 exposes no map state');
assert.equal(tl050.stageFrame(exp031r, 12).storeysMapStep, undefined, 'control recipe exposes no map state');
// The classifier: honest zero has a class; thresholds are
// inclusive lower bounds; non-values have none.
assert.equal(tl050.storeysClassOf(0, cfg050.thresholds), 0, 'a recorded 0-storey sum is class 0, not missing');
assert.equal(tl050.storeysClassOf(118, cfg050.thresholds), 0);
assert.equal(tl050.storeysClassOf(119, cfg050.thresholds), 1, 'the median value enters class 1');
assert.equal(tl050.storeysClassOf(363, cfg050.thresholds), 4);
assert.equal(tl050.storeysClassOf(411, cfg050.thresholds), 4);
assert.equal(tl050.storeysClassOf(-1, cfg050.thresholds), -1);
assert.equal(tl050.storeysClassOf(NaN, cfg050.thresholds), -1);
assert.equal(tl050.storeysClassOf(undefined, cfg050.thresholds), -1);
// The class table, recomputed from the aggregation module:
// per-class counts and storeys, the percentile placement of
// the thresholds, the cumulative caption rows, the anchors.
const classCounts050 = [0, 0, 0, 0, 0];
const classStoreys050 = [0, 0, 0, 0, 0];
for (const c of scellsMod.STOREYS_CELLS) {
  if (c.dark === 1) continue;
  const k = tl050.storeysClassOf(c.s, cfg050.thresholds);
  assert.ok(k >= 0 && k <= 4, 'every standing cell has a class');
  classCounts050[k]++;
  classStoreys050[k] += c.s;
}
assert.deepEqual(classCounts050, [524, 314, 157, 42, 11], 'class counts = EXP-050.md measurement');
assert.deepEqual(classStoreys050, [24560, 54182, 42038, 14298, 4218], 'class storeys = EXP-050.md measurement');
const sortedS050 = scellsMod.STOREYS_CELLS.filter(c => c.dark === 0).map(c => c.s).sort((a, b) => a - b);
for (const [thr, share] of [[119, 0.5], [228, 0.8], [319, 0.95], [363, 0.99]]) {
  const below = sortedS050.filter(s => s < thr).length / sortedS050.length;
  assert.ok(Math.abs(below - share) < 0.005, `threshold ${thr} sits at the ${(share * 100)}th percentile (got ${(below * 100).toFixed(2)}%)`);
}
const rows050 = [];
for (let step = 1; step <= 5; step++) {
  const entering = 5 - step;
  let cumCells = 0, cumStoreys = 0;
  for (const c of scellsMod.STOREYS_CELLS) {
    if (c.dark === 1) continue;
    if (tl050.storeysClassOf(c.s, cfg050.thresholds) >= entering) { cumCells++; cumStoreys += c.s; }
  }
  rows050.push({ minStoreys: entering === 0 ? 0 : cfg050.thresholds[entering - 1], cumCells, cumStoreys });
}
assert.deepEqual(rows050.map(r => r.cumCells), [11, 53, 210, 524, 1048], 'cumulative cells per reveal step');
assert.deepEqual(rows050.map(r => r.cumStoreys), [4218, 18516, 60554, 114736, 139296], 'cumulative storeys per reveal step');
assert.deepEqual(rows050.map(r => r.minStoreys), [363, 319, 228, 119, 0], 'entering thresholds descend');
// Anchors: the Ginza peak is the top class; the Kanda cell
// (408) joins it; EXP-039's volume peak (Otemachi) is the
// bottom class — the inversion, pinned on the sums.
const ginza050 = scellsMod.STOREYS_CELLS.reduce((a, b) => (b.s > a.s ? b : a));
assert.equal(ginza050.s, 411);
assert.equal(tl050.storeysClassOf(ginza050.s, cfg050.thresholds), 4, 'Ginza peak = top class');
const ote050 = scellsMod.STOREYS_CELLS.find(c => c.c[0] === tallest039.c[0] && c.c[1] === tallest039.c[1]);
assert.ok(ote050, 'the Otemachi cell exists in the storeys field');
assert.equal(ote050.s, 81, 'Otemachi: 219.6 m of volume, 81 storeys');
assert.equal(tl050.storeysClassOf(ote050.s, cfg050.thresholds), 0, 'the volume peak sits in the BOTTOM storeys class — the inversion');
// Base-desc hooks: the defaults reproduce EXP-039/044 exactly
// (same attribute triple, same shader strings, no extra
// uniforms); createMesh consumes all three hooks.
assert.ok(ridgeMeshSrc.includes('protected ridgeData(cell: RidgeCellData): [number, number, number]'), 'the ridge desc exposes the data hook');
assert.ok(ridgeMeshSrc.includes('return [cell.h, cell.vn, cell.dark];'), 'EXP-039/044 attribute triple is the hook default');
assert.ok(ridgeMeshSrc.includes('return { vertexShader, fragmentShader };'), 'EXP-039/044 shader pair is the hook default');
assert.ok(ridgeMeshSrc.includes('data.set(this.ridgeData(cell), v * 3)'), 'createMesh bakes attributes through the hook');
assert.ok(ridgeMeshSrc.includes('const shaders = this.ridgeShaders();'), 'createMesh builds the material through the hook');
assert.ok(ridgeMeshSrc.includes('...this.ridgeUniforms(),'), 'createMesh merges the extra uniforms');
// Desc + viewer wiring: the subclass registration, the reveal
// driver, the pinned flat height, the honest caption.
const mapMeshSrc = read('src/storeysMapMesh.ts');
assert.ok(mapMeshSrc.includes('extends VolumeRidgeDesc'), 'map desc parameterises the proven ridge desc');
assert.ok(mapMeshSrc.includes('STOREYS_CELLS'), 'map desc draws the storeys cells');
assert.ok(mapMeshSrc.includes('vec3 p = vec3(position.x, aInfo.y * uTileHeight, position.z);'), 'the map vertex pins the tile height — no extrusion term');
assert.ok(mapMeshSrc.includes('uMinClass'), 'the map shader gates on the reveal uniform');
assert.ok(mapMeshSrc.includes('setReveal(minClass: number, flashClass: number, flashAge: number)'), 'the desc exposes the reveal driver');
assert.ok(viewer.includes('registerMesh("storeysMap", StoreysMapDesc as any)'), 'viewer registers the map desc');
assert.ok(viewer.includes('storeysMapMesh.ref.setReveal(frame.storeysMapMinClass, frame.storeysMapFlashClass, frame.storeysMapStepElapsed)'), 'tick drives the reveal from the published state');
assert.ok(viewer.includes('storeysClassOf(cell.s, smCfg.thresholds)'), 'caption table is computed from the aggregation with the shared classifier');
assert.ok(viewer.includes('記録の薄い'), 'caption names the coverage-dark cells that never take colour');
assert.ok(viewer.includes('組み上げ前 — 地図はまだ暗い'), 'caption names the empty phase');
assert.ok(viewer.includes('階未満のクラス'), 'session 2: the bottom class is captioned by its below-threshold bound');
assert.ok(viewer.includes('thresholds[0]'), 'the below-threshold bound is composed from thresholds[0], not the table 0');
assert.ok(mapMeshSrc.includes('c = dark * 0.2;'), 'B1: unrevealed standing cells render below the dark mass at the display-calibrated factor (0.4 displayed as slate ~0.25; 0.2 lands at ~0.05 after the exposure/sRGB chain)');
assert.ok(mapMeshSrc.includes('if (vInfo.z > 0.5)'), 'coverage-dark keeps its own first branch — its colour is phase-invariant');
console.log('PASS: EXP-050 storeys map (class design recomputed from the aggregation: percentile thresholds, counts, cumulative rows; inversion anchor pinned — volume peak in the bottom class; assembly clock pure: descending accumulation, entry flash, bottom class narrated through its own entry step before hold, hard reset; published only for exp050; base-desc hooks default to EXP-039/044 behaviour)');

// EXP-051 contract: the usage ridge is opt-in
// (performance.usageRidge), its beat clock is stage.ts's pure
// usageRidgeAt published as usageRidgeIndex /
// usageRidgeBeatElapsed / usageRidgeExtrude / usageRidgePhase
// ONLY for this recipe, its mesh is EXP-039's VolumeRidgeDesc
// subclassed (src/usageRidgeMesh.ts: the EXP-050 hooks plus
// per-usage aHeights / aNorms attributes appended block by
// block over the base builder's deterministic vertex order),
// and its data is the usage-split aggregation
// (src/usageCells.ts) of the SAME field as EXP-039 — pinned
// cell-for-cell against src/volumeCells.ts, with the gate
// table of EXP-051.md pinned from the baked module: the four
// shown usages' raw maxima (219.6 / 108.1 / 190.1 / 84.8 m,
// recomputed here as vu / drawn-hexagon area over ALL cells)
// and the drawn (standing-only) maxima (219.6 / 108.1 / 190.1 /
// 48.2 m). The transport gap IS the honesty anchor: the raw
// 84.8 m peak cell (centred on Tokyo Station) is coverage-dark
// (total coverage 0.333), so it never rises in any phase.
const tl051 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, usageRidgeAt, RECIPES});');
const exp051 = performances.find(r => r.id === 'exp051-usage-ridge');
assert.ok(exp051, 'exp051-usage-ridge performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp051.performance.usageRidge)), { usageCount: 4, beatSec: 6, flatSec: 1.5, riseSec: 1.2, sinkSec: 0.8 }, 'usage ridge config = EXP-051.md design');
assert.equal(exp051.performance.voidGround, true, 'exp051 stands in the void');
assert.equal(exp051.performance.volumeRidge, undefined, 'exp051 is not the volume ridge');
assert.equal(exp051.performance.storeysRidge, undefined, 'exp051 is not the storeys terrain');
assert.equal(exp051.performance.storeysMap, undefined, 'exp051 is not the storeys map');
for (const r of tl051.RECIPES) {
  if (r.id === 'exp051-usage-ridge') continue;
  assert.equal(r.performance?.usageRidge, undefined, `${r.id} must not set usageRidge`);
}
// Framing (session 2, after CHECK 1): shots are aligned to
// beats — 4 beats x 2 shots (a 1.5 s travel inside the beat's
// flat phase + a 4.5 s static hold on that usage's framing).
// Session 1 inherited EXP-039's 3 x 8 s shots against 4 x 6 s
// beats, so the transport beat always presented in the wide
// (its 48.2 m peak a speck) and the apartment hold fell in a
// medium that excludes Kachidoki. Each framing is centred on
// its usage's measured peak district (calibrated projector,
// EXP-051.md): office = EXP-039's medium verbatim (Otemachi),
// apartment = the Kachidoki district, commercial = Yurakucho
// with the station in frame, transport = the station district
// (the drawn peak AND the dark station cell in frame).
const framings051 = [
  { lng: 139.76742, lat: 35.68416, distance: 1700, heading: 315, pitch: -48 },
  { lng: 139.7708, lat: 35.6586, distance: 1200, heading: 315, pitch: -48 },
  { lng: 139.7605, lat: 35.6748, distance: 1700, heading: 315, pitch: -48 },
  { lng: 139.7681, lat: 35.68194, distance: 800, heading: 315, pitch: -48 },
];
assert.deepEqual(JSON.parse(JSON.stringify(exp051.cameraOverride)), framings051[0], 'cameraOverride = the office framing (the opening beat is the poster)');
assert.deepEqual(JSON.parse(JSON.stringify(exp051.cameraOverride)), JSON.parse(JSON.stringify(exp039.performance.shots[1].camera)), 'office framing = EXP-039 medium verbatim');
assert.equal(exp051.performance.shots.length, 8, 'two shots per beat: travel + hold');
assert.deepEqual(JSON.parse(JSON.stringify(exp051.performance.shots.map(s => s.durationSec))), [1.5, 4.5, 1.5, 4.5, 1.5, 4.5, 1.5, 4.5], 'travel = the flat phase (1.5 s), hold = the rest of the beat (4.5 s)');
assert.deepEqual(JSON.parse(JSON.stringify(exp051.performance.shots.map(s => s.ease))), ['inout', 'out', 'inout', 'out', 'inout', 'out', 'inout', 'out'], 'travels ease inout, holds are static');
for (let u = 0; u < 4; u++) {
  assert.deepEqual(JSON.parse(JSON.stringify(exp051.performance.shots[2 * u].camera)), framings051[u], `beat ${u}: travel shot targets the usage framing`);
  assert.deepEqual(JSON.parse(JSON.stringify(exp051.performance.shots[2 * u + 1].camera)), framings051[u], `beat ${u}: hold shot is the usage framing`);
}
assert.equal(exp051.performance.shots.reduce((s, x) => s + x.durationSec, 0), 24, 'the shots tile the same 24 s loop as the beats');
// The beat clock, as a pure function: 4 beats of 6 s tile the
// 24 s loop exactly; inside a beat the flip shape runs (flat
// 1.5 s, rise 1.2 s smoothstepped, hold, sink 0.8 s), the
// extrusion is EXACTLY 0 at every beat boundary (the usage
// switch is residue-free by construction), and the wrap
// returns to usage 0 flat.
const cfg051 = exp051.performance.usageRidge;
assert.equal(cfg051.usageCount * cfg051.beatSec, 24, 'the beats tile the 24 s loop');
const beatIs = (t, index, extrude, phase) => { const b = tl051.usageRidgeAt(t, cfg051); assert.equal(b.index, index, `beat(${t}).index`); assert.equal(b.extrude, extrude, `beat(${t}).extrude`); assert.equal(b.phase, phase, `beat(${t}).phase`); };
for (let u = 0; u < 4; u++) {
  const s = u * 6;
  beatIs(s, u, 0, 'flat');
  beatIs(s + 1.49, u, 0, 'flat');
  beatIs(s + 1.5, u, 0, 'rise');
  assert.ok(Math.abs(tl051.usageRidgeAt(s + 2.1, cfg051).extrude - 0.5) < 1e-9, `beat ${u} rise midpoint is 0.5 (smoothstep)`);
  beatIs(s + 2.7, u, 1, 'hold');
  beatIs(s + 5.19, u, 1, 'hold');
  beatIs(s + 5.2, u, 1, 'fall');
  assert.ok(Math.abs(tl051.usageRidgeAt(s + 5.6, cfg051).extrude - 0.5) < 1e-9, `beat ${u} sink midpoint is 0.5 (smoothstep)`);
  if (u < 3) beatIs(s + 6, u + 1, 0, 'flat');
}
beatIs(24, 0, 0, 'flat');
assert.ok(Math.abs(tl051.usageRidgeAt(3.3, cfg051).beatElapsed - 3.3) < 1e-9, 'beatElapsed counts inside the beat');
assert.ok(Math.abs(tl051.usageRidgeAt(23.9, cfg051).beatElapsed - 5.9) < 1e-9, 'beatElapsed in the last beat');
// stageFrame publishes the beat state only for exp051; exp051
// publishes no other ridge family's state; controls publish
// no usage-ridge state.
assert.equal(tl051.stageFrame(exp051, 0.1).usageRidgeIndex, 0);
assert.equal(tl051.stageFrame(exp051, 6.1).usageRidgeIndex, 1);
assert.equal(tl051.stageFrame(exp051, 12.1).usageRidgeIndex, 2);
assert.equal(tl051.stageFrame(exp051, 18.1).usageRidgeIndex, 3);
assert.equal(tl051.stageFrame(exp051, 24.1).usageRidgeIndex, 0, 'the loop wraps to the first usage');
assert.equal(tl051.stageFrame(exp051, 3).usageRidgePhase, 'hold');
assert.equal(tl051.stageFrame(exp051, 3).usageRidgeExtrude, 1);
assert.equal(tl051.stageFrame(exp051, 12).ridgeExtrude, undefined, 'exp051 does not publish EXP-039 state');
assert.equal(tl051.stageFrame(exp051, 12).storeysExtrude, undefined, 'exp051 does not publish EXP-044 state');
assert.equal(tl051.stageFrame(exp051, 12).storeysMapStep, undefined, 'exp051 does not publish EXP-050 state');
assert.equal(tl051.stageFrame(exp039, 5).usageRidgeIndex, undefined, 'exp039 exposes no usage-ridge state');
assert.equal(tl051.stageFrame(exp050, 5).usageRidgeIndex, undefined, 'exp050 exposes no usage-ridge state');
assert.equal(tl051.stageFrame(exp031r, 5).usageRidgeExtrude, undefined, 'control recipe exposes no usage-ridge state');
// Session-2 alignment contract (the CHECK 1 fix): the camera
// moves ONLY inside a beat's flat phase (the travel shot), so
// whenever any prism stands (extrude > 0 — rise, hold, fall)
// the camera is parked exactly on the ACTIVE usage's framing,
// and each beat's hold is its static shot. Sampled densely
// over the whole loop against stageFrame itself.
const camEq051 = (cam, f) => ['lng', 'lat', 'distance', 'heading', 'pitch'].every(k => cam[k] === f[k]);
for (let t = 0; t < 24; t += 0.05) {
  const fr = tl051.stageFrame(exp051, t);
  if (fr.usageRidgeExtrude > 0) assert.ok(camEq051(fr.camera, framings051[fr.usageRidgeIndex]), `t=${t.toFixed(2)}: camera parked on usage ${fr.usageRidgeIndex}'s framing while extrude=${fr.usageRidgeExtrude}`);
}
for (let u = 0; u < 4; u++) {
  const mid = tl051.stageFrame(exp051, u * 6 + 0.75);
  assert.equal(mid.usageRidgeExtrude, 0, `beat ${u}: mid-travel extrusion is 0 (the flat phase hides the move)`);
  assert.equal(mid.shotIndex, 2 * u, `beat ${u}: the flat phase is the travel shot`);
  const hold = tl051.stageFrame(exp051, u * 6 + 3.95);
  assert.equal(hold.usageRidgeIndex, u, `beat ${u}: hold publishes the beat's usage`);
  assert.equal(hold.usageRidgeExtrude, 1, `beat ${u}: hold extrusion is 1`);
  assert.equal(hold.shotIndex, 2 * u + 1, `beat ${u}: the hold is the static shot`);
  assert.ok(camEq051(hold.camera, framings051[u]), `beat ${u}: hold camera is the usage's framing`);
}
// The aggregation module: field identity with EXP-039
// cell-for-cell (same centres, outlines, dark flags, totals),
// the gate table pinned, dark cells carrying no usage height,
// and each usage's drawn peak where the gate measured it.
const ucellsCode = stripTypeScriptTypes(read('src/usageCells.ts')).replaceAll('export ', '');
const ucellsMod = vm.runInNewContext(ucellsCode + '\n({USAGE_CELLS, USAGE_RIDGE_META, USAGE_RIDGE_ORDER});');
const meta051 = ucellsMod.USAGE_RIDGE_META;
assert.deepEqual([...ucellsMod.USAGE_RIDGE_ORDER], ['業務施設', '共同住宅', '商業施設', '運輸倉庫施設'], 'usage order = the beat order');
assert.equal(meta051.aggregatedBuildings, 27445, 'caption count: buildings aggregated');
assert.equal(meta051.excludedNoVolume, 3188, 'caption count: buildings with no volume record');
assert.equal(meta051.cellsTotal, 1173);
assert.equal(meta051.cellsStanding, 1023);
assert.equal(meta051.cellsFlatDark, 150);
assert.equal(ucellsMod.USAGE_CELLS.length, cellsMod.VOLUME_CELLS.length, 'the same cell count as EXP-039');
for (let i = 0; i < ucellsMod.USAGE_CELLS.length; i++) {
  const u = ucellsMod.USAGE_CELLS[i];
  const v = cellsMod.VOLUME_CELLS[i];
  assert.ok(u.c[0] === v.c[0] && u.c[1] === v.c[1], `cell ${i}: same centre as EXP-039`);
  assert.equal(u.ring.length, v.ring.length, `cell ${i}: same outline`);
  assert.equal(u.dark, v.dark, `cell ${i}: same dark flag`);
  assert.equal(u.h, v.h, `cell ${i}: same total height`);
  assert.equal(u.v, v.v, `cell ${i}: same total volume`);
  assert.equal(u.n, v.n, `cell ${i}: same building count`);
  if (u.dark === 1) assert.deepEqual([...u.hu], [0, 0, 0, 0], `cell ${i}: a dark cell carries no usage height`);
  for (let k = 0; k < 4; k++) {
    if (u.vu[k] === 0) { assert.equal(u.vnu[k], 0, `cell ${i} usage ${k}: no volume, no norm`); assert.equal(u.hu[k], 0, `cell ${i} usage ${k}: no volume, no height`); }
  }
}
const areaOf051 = (cell) => { let a = 0; const r = cell.ring; for (let i = 0; i < r.length; i++) { const [x1, z1] = r[i]; const [x2, z2] = r[(i + 1) % r.length]; a += x1 * z2 - x2 * z1; } return Math.abs(a / 2); };
const gate051 = [
  { volumeBuildings: 9614, totalVolumeM3: 147684753, nonzeroCells: 872, drawnMax: 219.6, rawMax: 219.6, relief: 28.5, peak: [139.76774, 35.68712], district: '東京都千代田区大手町二丁目' },
  { volumeBuildings: 3119, totalVolumeM3: 33777158, nonzeroCells: 626, drawnMax: 108.1, rawMax: 108.1, relief: 42.6, peak: [139.77196, 35.65696], district: '東京都中央区勝どき五丁目' },
  { volumeBuildings: 1619, totalVolumeM3: 17297646, nonzeroCells: 394, drawnMax: 190.1, rawMax: 190.1, relief: 683.1, peak: [139.75885, 35.67327], district: '東京都千代田区有楽町一丁目' },
  { volumeBuildings: 327, totalVolumeM3: 4010458, nonzeroCells: 203, drawnMax: 48.2, rawMax: 84.8, relief: 487.8, peak: [139.76737, 35.68096], district: '東京都千代田区丸の内一丁目' },
];
for (let k = 0; k < 4; k++) {
  const m = meta051.usages[k];
  const g = gate051[k];
  assert.equal(m.usage, ucellsMod.USAGE_RIDGE_ORDER[k], `usage ${k}: META order matches the beat order`);
  assert.equal(m.volumeBuildings, g.volumeBuildings, `usage ${k}: buildings with a volume`);
  assert.equal(m.totalVolumeM3, g.totalVolumeM3, `usage ${k}: total volume`);
  assert.equal(m.nonzeroCells, g.nonzeroCells, `usage ${k}: standing nonzero cells`);
  assert.equal(m.maxHeightM, g.drawnMax, `usage ${k}: drawn peak height`);
  assert.equal(m.reliefRatio, g.relief, `usage ${k}: drawn relief`);
  assert.deepEqual([m.peakCell.lng, m.peakCell.lat], g.peak, `usage ${k}: drawn peak location`);
  assert.equal(m.peakCell.district, g.district, `usage ${k}: drawn peak district`);
  // Per-usage volume sums over the baked cells reproduce the
  // META total (to module rounding), and the raw field maximum
  // — dark cells included — reproduces the gate's maximum.
  let sum = 0;
  let rawMax = 0;
  let drawnMax = 0;
  for (const c of ucellsMod.USAGE_CELLS) {
    sum += c.vu[k];
    if (c.vu[k] > 0) rawMax = Math.max(rawMax, c.vu[k] / areaOf051(c));
    drawnMax = Math.max(drawnMax, c.hu[k]);
  }
  assert.ok(Math.abs(sum - g.totalVolumeM3) < 600, `usage ${k}: cell volumes sum to the META total`);
  assert.ok(Math.abs(rawMax - g.rawMax) < 0.5, `usage ${k}: raw maximum reproduces the gate (${rawMax.toFixed(1)} vs ${g.rawMax})`);
  assert.equal(drawnMax, g.drawnMax, `usage ${k}: drawn maximum is the META peak`);
  // The peak cell's prism volume reproduces its usage volume
  // (hexagon base area, to module rounding).
  const peakCell = ucellsMod.USAGE_CELLS.reduce((a, b) => (b.hu[k] > a.hu[k] ? b : a));
  assert.ok(Math.abs(areaOf051(peakCell) * peakCell.hu[k] - peakCell.vu[k]) / peakCell.vu[k] < 0.01, `usage ${k}: prism volume == usage volume at the peak`);
  // The usage's own norm tops out at its peak cell.
  assert.equal(Math.max(...ucellsMod.USAGE_CELLS.map(c => c.vnu[k])), 1, `usage ${k}: norm maximum is 1`);
  assert.equal(peakCell.vnu[k], 1, `usage ${k}: the peak cell carries the norm maximum`);
}
// The office peak IS EXP-039's total peak (the Otemachi cell's
// volume is all offices), and the transport honesty anchor:
// the cell with the most transport volume in the whole field
// is coverage-dark, carries no height, and never rises.
const ote051 = ucellsMod.USAGE_CELLS.find(c => c.c[0] === tallest039.c[0] && c.c[1] === tallest039.c[1]);
assert.ok(ote051, 'the Otemachi cell exists in the usage field');
assert.equal(ote051.hu[0], 219.6, 'Otemachi: the office ridge peaks where the volume ridge does');
assert.equal(ote051.vu[0], 2560042, 'Otemachi: the cell volume is all offices');
const sta051 = ucellsMod.USAGE_CELLS.reduce((a, b) => (b.vu[3] > a.vu[3] ? b : a));
assert.equal(sta051.vu[3], 988797, 'the station cell holds the most transport volume in the field');
assert.equal(sta051.dark, 1, 'the station cell is coverage-dark (total coverage 0.333)');
assert.deepEqual([...sta051.hu], [0, 0, 0, 0], 'the station cell never rises — the record cannot support it');
// Desc + viewer wiring: the subclass, its per-usage
// attributes and drivers, the opt-in registration, no
// tilesets, the honest caption.
const usageMeshSrc = read('src/usageRidgeMesh.ts');
assert.ok(usageMeshSrc.includes('extends VolumeRidgeDesc'), 'usage desc parameterises the proven ridge desc');
assert.ok(usageMeshSrc.includes('USAGE_CELLS'), 'usage desc draws the usage cells');
assert.ok(usageMeshSrc.includes('attribute vec4 aHeights;'), 'per-usage heights are a geometry attribute');
assert.ok(usageMeshSrc.includes('attribute vec4 aNorms;'), 'per-usage norms are a geometry attribute');
assert.ok(usageMeshSrc.includes('uniform float uUsage;'), 'the active usage is a shader uniform');
assert.ok(usageMeshSrc.includes('setUsage(i: number)'), 'the desc exposes the usage driver');
assert.ok(usageMeshSrc.includes('setAttribute("aHeights"'), 'createMesh appends the heights after the base build');
assert.ok(usageMeshSrc.includes('v !== count'), 'the appended vertex count is asserted against the built geometry');
assert.ok(viewer.includes('recipe.performance?.usageRidge ? [] : recipe.performance?.storeysMap ? []'), 'viewer draws no buildings for the usage ridge');
assert.ok(viewer.includes('registerMesh("usageRidge", UsageRidgeDesc as any)'), 'viewer registers the usage desc');
assert.ok(viewer.includes('usageRidgeMesh.ref.setUsage(frame.usageRidgeIndex)'), 'tick drives the usage index from the published state');
assert.ok(viewer.includes('usageRidgeMesh.ref.setExtrude(frame.usageRidgeExtrude)'), 'tick drives the beat extrusion from the published state');
assert.ok(viewer.includes('USAGE_RIDGE_META.aggregatedBuildings'), 'caption publishes the aggregated count');
assert.ok(viewer.includes('稜線 — ${usage051.usage}の街'), 'caption names the active usage city on the hold');
assert.ok(viewer.includes('示すのは4つの用途だけ'), 'caption names the omission of the other usages');
console.log('PASS: EXP-051 usage ridge (gate table pinned from the baked module: four usages, raw vs drawn maxima, the dark station cell; beat clock pure: flip shape per beat, extrusion exactly 0 at every switch, wrap; field identical to EXP-039 cell-for-cell; published only for exp051; shots aligned to beats: camera parked on the active usage framing whenever extrude > 0)');

// EXP-052 contract: the radius-gated ridge is opt-in
// (performance.radiusRidge), its gate law is stage.ts's pure
// radiusGateFactor (the vertex shader evaluates the identical
// expression per cell), its centre is stage.ts's
// cameraGroundPoint of the GATE ROUTE's camera (stage.ts's
// gateCameraAt over radiusRidge.gateRoute — session 2's
// decoupling: the visible camera parks on EXP-039's wide and
// the route travels as a virtual viewpoint; EXP-035's ground
// point definition is unchanged, and at t = 0, where the gate
// route opens on EXP-035's A keyframe, rrCenter equals
// EXP-035's radiusCenter), published as rrCenter ONLY for
// this recipe, its mesh is EXP-039's VolumeRidgeDesc
// subclassed (src/radiusRidgeMesh.ts: the base field plus a
// per-cell aCentre attribute appended block by block), and
// its data is the SAME src/volumeCells.ts field as EXP-039
// (cellsMod above). The route expectations below are computed
// through the shipped stageFrame + the baked cells +
// radiusGateFactor — the pre-registered CHECK numbers of
// EXP-052.md: the disc starts over a standing district (92
// full-height cells), the palace crossing collapses it (4
// full-height cells, height sum 1 m, nothing in the disc
// effectively taller than 22.7 m), and the finale parks the
// ground point 600 m from the Otemachi peak (gate factor
// exactly 1, 83 full cells). The framing expectations are
// projection-pinned with the calibrated pinhole (vertical
// FOV 45, aspect 1.6 — the proj049 model): the whole field
// sits inside |f| <= 0.95 at the parked wide, and the peak
// stands at fx +0.10 / fy +0.14 in the finale.
const tl052 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, radiusGateFactor, cameraGroundPoint, gateCameraAt, RECIPES, PLACES});');
const exp052 = performances.find(r => r.id === 'exp052-radius-ridge');
assert.ok(exp052, 'exp052-radius-ridge performance exists');
const keyA052 = { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 };
const keyB052 = { lng: 139.74518, lat: 35.68986, distance: 1500, heading: 315, pitch: -50 };
const keyC052 = { lng: 139.76489, lat: 35.68945, distance: 1500, heading: 315, pitch: -50 };
assert.deepEqual(JSON.parse(JSON.stringify(exp052.performance.radiusRidge)), { radiusM: 800, bandM: 100, gateRoute: { start: keyA052, shots: [{ camera: keyB052, durationSec: 8, ease: 'inout' }, { camera: keyC052, durationSec: 8, ease: 'inout' }, { camera: keyA052, durationSec: 8, ease: 'inout' }] } }, 'radius ridge config = EXP-052.md design (R 800 m, band +/-100 m, the session-1 route as the gate route)');
assert.equal(exp052.performance.voidGround, true, 'exp052 stands in the void');
assert.equal(exp052.performance.clouds, 'off', 'exp052 draws no volumetric clouds');
assert.equal(exp052.time, 'night', 'exp052 uses the night grade');
assert.equal(exp052.performance.volumeRidge, undefined, 'exp052 is not the volume ridge');
assert.equal(exp052.performance.storeysRidge, undefined, 'exp052 is not the storeys terrain');
assert.equal(exp052.performance.storeysMap, undefined, 'exp052 is not the storeys map');
assert.equal(exp052.performance.usageRidge, undefined, 'exp052 is not the usage ridge');
assert.equal(exp052.performance.radius, undefined, 'exp052 does not light buildings by radius (that is EXP-035)');
for (const r of tl052.RECIPES) {
  if (r.id === 'exp052-radius-ridge') continue;
  assert.equal(r.performance?.radiusRidge, undefined, `${r.id} must not set radiusRidge`);
}
// Framing (session 2): the visible camera is EXP-039's
// adjusted wide VERBATIM — cameraOverride and every shot the
// same keyframe, so the picture never moves and the seam is
// static. The GATE ROUTE is session 1's route unchanged:
// EXP-035's A keyframe verbatim opens it; the B keyframe's
// ground point is the measured emptiest disc centre over the
// Imperial Palace; the C keyframe's ground point sits 600 m
// south-east of the peak cell. Three 8 s shots (the house
// form), closed loop, 24 s — and the gate route tiles the
// same 24 s as the performance.
const wide052 = { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 };
assert.deepEqual(JSON.parse(JSON.stringify(exp052.cameraOverride)), wide052, 'cameraOverride = EXP-039 wide keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp052.cameraOverride)), JSON.parse(JSON.stringify(exp039.cameraOverride)), 'the wide is EXP-039 cameraOverride verbatim');
assert.equal(exp052.performance.shots.length, 3, 'three shots (the house form)');
assert.deepEqual(JSON.parse(JSON.stringify(exp052.performance.shots.map(s => s.camera))), [wide052, wide052, wide052], 'every shot is the wide keyframe (the camera is parked)');
assert.deepEqual(JSON.parse(JSON.stringify(exp052.performance.shots.map(s => s.durationSec))), [8, 8, 8], 'three 8 s shots');
assert.deepEqual(JSON.parse(JSON.stringify(exp052.performance.shots.map(s => s.ease))), ['inout', 'inout', 'inout'], 'all shots ease inout');
assert.equal(exp052.performance.shots.reduce((s, x) => s + x.durationSec, 0), 24, 'the shots tile the 24 s loop');
const gateRoute052 = exp052.performance.radiusRidge.gateRoute;
assert.deepEqual(JSON.parse(JSON.stringify(gateRoute052.start)), keyA052, 'gate route start = the A keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(gateRoute052.start)), JSON.parse(JSON.stringify(exp035.cameraOverride)), 'gate route start = EXP-035 cameraOverride verbatim (session 1 opening)');
assert.deepEqual(JSON.parse(JSON.stringify(gateRoute052.shots.map(s => s.camera))), [keyB052, keyC052, keyA052], 'gate route travels A -> B (palace void) -> C (Marunouchi) -> A');
assert.deepEqual(JSON.parse(JSON.stringify(gateRoute052.shots.map(s => s.durationSec))), [8, 8, 8], 'gate route: three 8 s shots');
assert.deepEqual(JSON.parse(JSON.stringify(gateRoute052.shots.map(s => s.ease))), ['inout', 'inout', 'inout'], 'gate route: all shots ease inout (EXP-035 form)');
assert.equal(gateRoute052.shots.reduce((s, x) => s + x.durationSec, 0), 24, 'the gate route tiles the same 24 s loop');
for (const t of [0, 4, 8, 12, 16, 20, 23.9]) {
  assert.deepEqual(JSON.parse(JSON.stringify(tl052.stageFrame(exp052, t).camera)), { ...wide052, roll: 0 }, `t=${t}: the visible camera never leaves the wide`);
}
// The gate law, pinned at the band edges and across it:
// full height at R - band and inside, exactly half at R,
// zero at R + band and beyond, monotone across the band, and
// a non-finite distance is never inside.
const gf052 = tl052.radiusGateFactor;
assert.equal(gf052(0, 800, 100), 1, 'gate: the centre stands full');
assert.equal(gf052(700, 800, 100), 1, 'gate: full height at R - band');
assert.equal(gf052(800, 800, 100), 0.5, 'gate: exactly half at R');
assert.ok(Math.abs(gf052(750, 800, 100) - 0.84375) < 1e-12, 'gate: smoothstepped at R - 50');
assert.ok(Math.abs(gf052(850, 800, 100) - 0.15625) < 1e-12, 'gate: smoothstepped at R + 50');
assert.equal(gf052(900, 800, 100), 0, 'gate: flat at R + band');
assert.equal(gf052(5000, 800, 100), 0, 'gate: flat far outside');
assert.equal(gf052(Number.NaN, 800, 100), 0, 'gate: a non-finite distance is never inside');
let prevGf052 = 1;
for (let d = 600; d <= 1000; d += 10) {
  const g = gf052(d, 800, 100);
  assert.ok(g <= prevGf052 + 1e-12, `gate is monotone non-increasing at ${d} m`);
  prevGf052 = g;
}
// Publication: rrCenter only for exp052; at the keyframes it
// is the ground point of the GATE ROUTE's camera (stage.ts's
// gateCameraAt over the recipe's own route), and it lands on
// the designed ground points (A = EXP-035's published A
// ground, B = the palace optimum, C = 600 m from the peak).
// The visible camera is parked on the wide, so its own ground
// point is NOT the centre — the decoupling is pinned, not
// assumed.
for (const r of tl052.RECIPES) {
  if (!r.performance) continue;
  const f = tl052.stageFrame(r, 3.7);
  if (r.id === 'exp052-radius-ridge') assert.ok(f.rrCenter !== undefined, 'exp052 publishes rrCenter');
  else assert.equal(f.rrCenter, undefined, `${r.id} must not publish rrCenter`);
}
const groundAt052 = t => tl052.stageFrame(exp052, t).rrCenter;
const near052 = (p, lng, lat, tol) => Math.abs(p.lng - lng) < tol && Math.abs(p.lat - lat) < tol;
assert.ok(near052(groundAt052(0), 139.77906, 35.66933, 1e-4), 't=0: the disc centre is EXP-035 A ground (Tsukiji)');
assert.ok(near052(groundAt052(8), 139.75272, 35.68369, 1e-4), 't=8: the disc centre is the palace optimum');
assert.ok(near052(groundAt052(16), 139.77243, 35.68328, 1e-4), 't=16: the disc centre is the finale ground point');
assert.deepEqual(groundAt052(0), tl052.stageFrame(exp035, 0).radiusCenter, 'at t=0 rrCenter IS EXP-035 radiusCenter (the gate route opens on the same A camera)');
for (const t of [0, 4, 8, 12, 16, 20, 23.9]) {
  const f = tl052.stageFrame(exp052, t);
  const gateCam = tl052.gateCameraAt(tl052.PLACES[exp052.place].camera, gateRoute052, t);
  const g = tl052.cameraGroundPoint(gateCam);
  assert.ok(near052(f.rrCenter, g.lng, g.lat, 1e-9), `t=${t}: rrCenter is the gate-route camera's ground point`);
  const vis = tl052.cameraGroundPoint(f.camera);
  assert.ok(!near052(f.rrCenter, vis.lng, vis.lat, 1e-3), `t=${t}: rrCenter is NOT the parked visible camera's ground point (the decoupling is real)`);
}
// Route expectations, computed through the shipped
// stageFrame + the baked cells + the shipped gate law — the
// mirror of the shader's height law (a dark cell's target is
// the tile height whatever the gate says, so dark cells are
// never counted as standing).
const meta052 = cellsMod.VOLUME_RIDGE_META;
const kx052 = 111320 * Math.cos(meta052.anchor.lat * Math.PI / 180);
const toLocal052 = p => ({ x: -(p.lng - meta052.anchor.lng) * kx052, z: (p.lat - meta052.anchor.lat) * 110540 });
const discAt052 = t => {
  const gl = toLocal052(groundAt052(t));
  let full = 0, band = 0, fullSum = 0, maxEff = 0;
  for (const c of cellsMod.VOLUME_CELLS) {
    if (c.dark) continue;
    const d = Math.hypot(c.c[0] - gl.x, c.c[1] - gl.z);
    const g = gf052(d, 800, 100);
    if (g >= 1) { full++; fullSum += c.h; } else if (g > 0) band++;
    if (c.h * g > maxEff) maxEff = c.h * g;
  }
  const pd = Math.hypot(tallest039.c[0] - gl.x, tallest039.c[1] - gl.z);
  return { full, band, fullSum, maxEff, peakDist: pd, peakGate: gf052(pd, 800, 100) };
};
const d0 = discAt052(0), d8 = discAt052(8), d16 = discAt052(16);
assert.equal(d0.full, 92, 't=0 (A, Tsukiji/Ginza-east): 92 full-height cells in the disc');
assert.equal(d0.band, 60, 't=0: 60 cells in the boundary band');
assert.equal(d8.full, 4, 't=8 (B, the palace void): the disc collapses to 4 full-height cells');
assert.ok(d8.fullSum < 2, `t=8: the full-height cells' heights sum to ${d8.fullSum.toFixed(1)} m (nothing stands)`);
assert.ok(d8.maxEff < 25, `t=8: nothing in the disc is effectively taller than ${d8.maxEff.toFixed(1)} m (the rim's partial stirring)`);
assert.equal(d16.full, 83, 't=16 (C, Marunouchi): 83 full-height cells in the disc');
assert.equal(d16.band, 67, 't=16: 67 cells in the boundary band');
assert.equal(d16.peakGate, 1, 't=16: the Otemachi peak stands at gate factor exactly 1');
assert.ok(Math.abs(d16.peakDist - 600) < 3, `t=16: the ground point is ${Math.round(d16.peakDist)} m from the peak cell (600 by design)`);
assert.equal(discAt052(13.5).peakGate, 1, 'the peak is at full height through the approach hold');
assert.equal(discAt052(0).peakGate, 0, 'the peak is outside the disc at A');
assert.equal(discAt052(20).peakGate, 0, 'the peak has left the disc on the return leg');
let minFull052 = Infinity, minAt052 = -1;
for (let t = 0; t < 24; t += 0.25) { const s = discAt052(t); if (s.full < minFull052) { minFull052 = s.full; minAt052 = t; } }
assert.equal(minFull052, 4, 'the loop minimum of full-height cells is the palace crossing');
assert.equal(minAt052, 8, 'the loop minimum is attained at the B keyframe');
// Framing expectations, projection-pinned (the calibrated
// pinhole of the EXP-049 block, generalised to return fx/fy
// for a point at height z; points in anchor-relative metres,
// east/north — the cells' module frame is x = -east,
// z = +north). At the parked wide the WHOLE field is in
// frame: every cell's ring + centre at ground and every
// standing cell's ring at full height projects inside
// |f| <= 0.95 (the measured maxima are EXP-039's published
// wide values, 0.50 / 0.90), and in the finale the Otemachi
// peak stands just right-up of centre (base fx +0.10 /
// fy +0.09, top fx +0.10 / fy +0.14).
const proj052 = (cam, e, n, z) => {
  const kx = 111320 * Math.cos(35.6812 * Math.PI / 180);
  const tx = (cam.lng - 139.7671) * kx, ty = (cam.lat - 35.6812) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: e - E.x, y: n - E.y, z: z - E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return null;
  const tanV = Math.tan(22.5 * Math.PI / 180);
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV),
           fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
const cam052 = tl052.stageFrame(exp052, 0).camera;
let maxFx052 = 0, maxFy052 = 0;
for (const c of cellsMod.VOLUME_CELLS) {
  const pts052 = [...c.ring.map(([x, z]) => [-x, z, 0]), [-c.c[0], c.c[1], 0]];
  if (!c.dark) pts052.push(...c.ring.map(([x, z]) => [-x, z, c.h]));
  for (const [e, n, z] of pts052) {
    const q = proj052(cam052, e, n, z);
    assert.ok(q !== null, 'every field point is in front of the parked camera');
    assert.ok(Math.abs(q.fx) <= 0.95 && Math.abs(q.fy) <= 0.95, `field point inside |f| <= 0.95 (got ${q.fx.toFixed(2)}, ${q.fy.toFixed(2)})`);
    maxFx052 = Math.max(maxFx052, Math.abs(q.fx));
    maxFy052 = Math.max(maxFy052, Math.abs(q.fy));
  }
}
assert.ok(Math.abs(maxFx052 - 0.50) < 0.02 && Math.abs(maxFy052 - 0.90) < 0.02, `containment maxima are EXP-039's published wide values (got ${maxFx052.toFixed(3)} / ${maxFy052.toFixed(3)})`);
const peakBase052 = proj052(cam052, -tallest039.c[0], tallest039.c[1], 0);
const peakTop052 = proj052(cam052, -tallest039.c[0], tallest039.c[1], tallest039.h);
assert.ok(Math.abs(peakBase052.fx - 0.10) < 0.01 && Math.abs(peakBase052.fy - 0.09) < 0.01, `peak base just right-up of centre (got ${peakBase052.fx.toFixed(3)} / ${peakBase052.fy.toFixed(3)})`);
assert.ok(Math.abs(peakTop052.fx - 0.10) < 0.01 && Math.abs(peakTop052.fy - 0.14) < 0.01, `peak top at fx +0.10 / fy +0.14 in the wide (got ${peakTop052.fx.toFixed(3)} / ${peakTop052.fy.toFixed(3)})`);
// Desc + viewer wiring: the subclass and its gate, the dark
// pin's precedence in the shader source (the pin line comes
// before the gate multiplication), the per-cell map/cap
// shading, the opt-in registration placed at the anchor, no
// tilesets, the gate-centre drive, the honest caption.
const radiusMeshSrc = read('src/radiusRidgeMesh.ts');
assert.ok(radiusMeshSrc.includes('extends VolumeRidgeDesc'), 'radius desc parameterises the proven ridge desc');
assert.ok(radiusMeshSrc.includes('VOLUME_CELLS'), 'radius desc draws the same baked field as EXP-039');
assert.ok(radiusMeshSrc.includes('attribute vec2 aCentre;'), 'the cell centre is a geometry attribute');
assert.ok(radiusMeshSrc.includes('uniform vec2 uGateCenter;'), 'the gate centre is a shader uniform');
assert.ok(radiusMeshSrc.includes('smoothstep(uGateRadius - uGateBand, uGateRadius + uGateBand, d)'), 'the shader evaluates the gate band law');
assert.ok(radiusMeshSrc.includes('aData.z > 0.5 ? uTileHeight : full'), 'the shader keeps the dark pin');
assert.ok(radiusMeshSrc.indexOf('aData.z > 0.5 ? uTileHeight : full') < radiusMeshSrc.indexOf('uExtrude * gate'), 'dark precedence: the pin is applied before the gate multiplies');
assert.ok(radiusMeshSrc.includes('mix(mapShade, capShade, vGate)'), 'the map/cap shading mix is per-cell (outside cells read as the flat map)');
assert.ok(radiusMeshSrc.includes('setGateCenter(x: number, z: number)'), 'the desc exposes the gate-centre driver');
assert.ok(radiusMeshSrc.includes('setAttribute("aCentre"'), 'createMesh appends the centres after the base build');
assert.ok(radiusMeshSrc.includes('v !== count'), 'the appended vertex count is asserted against the built geometry');
const baseMeshSrc = read('src/volumeRidgeMesh.ts');
assert.ok(!baseMeshSrc.includes('uGateCenter') && !baseMeshSrc.includes('aCentre'), 'the base ridge desc is untouched by the gate (EXP-039/044/050/051 rendering unchanged)');
assert.ok(viewer.includes('recipe.performance?.radiusRidge ? [] : recipe.performance?.usageRidge ? []'), 'viewer draws no buildings for the radius ridge');
assert.ok(viewer.includes('registerMesh("radiusRidge", RadiusRidgeDesc as any)'), 'viewer registers the radius desc');
assert.ok(viewer.includes('geodetic: { lng: place.camera.lng, lat: place.camera.lat'), 'the mesh is placed at the place target (the aggregation anchor), not the opening target');
assert.ok(viewer.includes('radiusRidgeMesh.ref.setGateCenter(gx052, gz052)'), 'tick drives the gate centre from the published rrCenter');
assert.ok(viewer.includes('radiusRidgeMesh.ref.setExtrude(1)'), 'tick drives the global extrusion to 1 (no flip clock — the gate alone decides)');
assert.ok(viewer.includes('(stageState as any).rrCenter = frame.rrCenter'), 'tick publishes rrCenter');
assert.ok(viewer.includes('平らなセルは円盤の外'), 'caption states the flat = outside-the-radius distinction');
assert.ok(viewer.includes('記録の薄い ${VOLUME_RIDGE_META.cellsFlatDark}セルは暗いまま'), 'caption states the dark = thin-record distinction');
console.log('PASS: EXP-052 radius ridge (gate law pinned at the band edges: full at R-band, half at R, zero at R+band, monotone, non-finite never inside; rrCenter published only for exp052, follows the decoupled gate route (gateCameraAt) and equals EXP-035 radiusCenter at the shared A keyframe; visible camera parked on EXP-039 wide verbatim with the whole field projection-pinned inside |f| <= 0.95; route expectations through the shipped stageFrame + baked cells: 92 full cells at A, collapse to 4 (sum 1 m) at the palace, peak at gate 1.0 / 600 m at the finale, standing at fx +0.10 / fy +0.14 in the wide; dark pin precedes the gate in the shader; base desc untouched)');

// EXP-054 contract: 『二つの前線』再抽選 — EXP-049's piece re-drawn
// under its recorded prescription (queue 4 P1; EXP-054.md). Same
// law, centers, clock, rings and markers as exp049 (the retained
// take); what is new is (1) the framing, designed under the
// CALIBRATED projector and pinned below, (2) the shot boundaries
// (8 s / 13.2 s, so the Sumida crossing falls mid-shot in both
// cycles), and (3) front.ember, the passed state, set on exp054
// alone. Rendering is NOT established by this test; the visual
// CHECK is separate (EXP-054.md).
const exp054 = performances.find(r => r.id === 'exp054-two-fronts');
assert.ok(exp054, 'exp054-two-fronts performance exists');
assert.equal(exp054.experiment, 'EXP-054', 'piece belongs to EXP-054');
assert.ok(exp054.title.includes('二つの前線'), 'title names the piece');
assert.ok(exp054.title.includes('東京駅と秋葉原'), 'caption names both strike places');
assert.ok(exp054.title.includes('届いた方の前線で光り'), 'caption states the law');
assert.ok(exp054.title.includes('前線の過ぎた街は微かに残る'), 'caption states the ember honestly');
// Clone fidelity vs exp049: field, ring config, front clock,
// centers and readout bands are verbatim; the framing, the shot
// durations and front.ember are the re-draw.
for (const field of ['place', 'time', 'mode', 'seed']) assert.deepEqual(exp054[field], exp049[field], `exp054 keeps ${field}`);
assert.deepEqual(JSON.parse(JSON.stringify(exp054.performance.frontRing)), JSON.parse(JSON.stringify(exp049.performance.frontRing)), 'exp054 rings use the EXP-049 band treatment verbatim');
const front054 = JSON.parse(JSON.stringify(exp054.performance.front));
const ember054 = front054.ember;
delete front054.ember;
assert.deepEqual(front054, JSON.parse(JSON.stringify(exp049.performance.front)), 'exp054 front (law, clock, centers, readout bands) is exp049 verbatim apart from the ember');
assert.deepEqual(ember054, { hex: 0xffa64d, intensity: 0.22 }, 'ember = amber 0xffa64d x 0.22 (luma ~0.18 pre-exposure, under the 0.55 bloom threshold; session 1 shipped x 0.45 / ~0.36 and CHECK 1 found it too strong — EXP-054.md)');
assert.deepEqual(JSON.parse(JSON.stringify(timeline.RECIPES.filter(r => r.performance?.front?.ember).map(r => r.id))), ['exp054-two-fronts', 'exp060-two-fronts-tint', 'exp069-two-fronts-display'], 'front.ember is set on exp054 (legacy emissive form), exp060 (tint x decay form) and exp069 (display-designed tint form) alone');
// The re-drawn framing: the override target stays on strike A
// (the viewer anchors ring A and the markers at the recipe
// target); shots 1-3 are M-centred (Uchikanda, the strike
// midpoint) at 4,000 m / pitch -45, headings arcing 20 -> 355 ->
// 50, with durations 8 / 5.2 / 10.8 (boundaries at 8 s / 13.2 s).
assert.deepEqual(JSON.parse(JSON.stringify(exp054.cameraOverride)), { lng: 139.7671, lat: 35.6812, distance: 3400, heading: 345, pitch: -45 }, 'exp054 override: strike A target, 3,400 m looking NNW');
assert.deepEqual(JSON.parse(JSON.stringify(exp054.performance.shots)), [
  { camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 20, pitch: -45 }, durationSec: 8, ease: 'inout' },
  { camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 355, pitch: -45 }, durationSec: 5.2, ease: 'inout' },
  { camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 50, pitch: -45 }, durationSec: 10.8, ease: 'inout' },
], 'exp054 shots: M-centred arc, durations 8 / 5.2 / 10.8 — the cycle-2 crossing (t = 17.15) sits 3.95 s into shot 3, the cycle-2 birth (14.94) 1.74 s in');
// Shot boundaries land where the durations put them.
assert.equal(timeline.stageFrame(exp054, 7.9).shotIndex, 0, 'shot 1 until 8 s');
assert.equal(timeline.stageFrame(exp054, 8.1).shotIndex, 1, 'shot 2 from 8 s');
assert.equal(timeline.stageFrame(exp054, 13.1).shotIndex, 1, 'shot 2 until 13.2 s');
assert.equal(timeline.stageFrame(exp054, 13.3).shotIndex, 2, 'shot 3 from 13.2 s');
// The front clock is untouched by the re-draw: radius and
// progress parity with the EXP-048 piece at every sample, and
// the published centers/intersections are exp049's exactly.
for (const t of [0, 0.9, 3, 5.2, 8.75, 11.9, 12, 14.94, 17.15, 20.75, 23.9]) {
  const a = timeline.stageFrame(exp048piece, t);
  const b = timeline.stageFrame(exp054, t);
  assert.equal(b.frontRadius, a.frontRadius, `exp054 frontRadius identical at ${t}s`);
  assert.equal(b.progress, a.progress, `exp054 progress identical at ${t}s`);
  assert.deepEqual(JSON.parse(JSON.stringify(b.frontCenters)), centers049, `exp054 publishes both centers at ${t}s`);
  assert.deepEqual(JSON.parse(JSON.stringify(b.frontIntersections)), JSON.parse(JSON.stringify(timeline.stageFrame(exp049, t).frontIntersections)), `exp054 intersections = exp049's at ${t}s`);
}
// Ember wiring: the front style's third state is gated on the
// recipe field, behind the flash window; the flash and dark
// returns are the EXP-028 ones verbatim (asserted by the front
// blocks above).
assert.ok(viewer.includes('const ember = recipe.performance.front.ember'), 'front style reads the opt-in ember');
assert.ok(viewer.includes('if (ember && behind > recipe.performance.front.speed * recipe.performance.front.flashSec)'), 'ember applies only past the flash window (the passed state)');
assert.ok(viewer.includes('emissive: new Color().setHex(ember.hex), emissiveIntensity: ember.intensity'), 'ember state uses the recipe hex/intensity');
// THE CALIBRATED PROJECTOR (the standing calibration, EXP-054.md
// step 1): the shipped pinhole geometry (proj049/proj052) with
// fx/fy magnified by K = 1.25 — tanV = tan(22.5 deg) / 1.25,
// effective vertical FOV 36.9 deg, aspect 1.6 unchanged. Fitted
// to the real-Chrome CHECK anchors (EXP-052 peak px measurements;
// EXP-049 CHECK 3 intersection positions and edge clipping); the
// conservative model understated screen extents in the front
// framings by 1.12-1.29x. Design rule henceforth: priority
// points at |f_cal| <= 0.8.
const projCal = (cam, lng, lat) => {
  const kx = 111320 * Math.cos(35.6812 * Math.PI / 180);
  const tx = (cam.lng - 139.7671) * kx, ty = (cam.lat - 35.6812) * 110540;
  const px = (lng - 139.7671) * kx, py = (lat - 35.6812) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: px - E.x, y: py - E.y, z: -E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return { fx: 99, fy: 99 };
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
function windowWorstCal(recipe) {
  let worst = 0;
  for (const t0 of [0, 12]) for (let tau = 2.94; tau <= 5.151; tau += 0.05) {
    const fr = timeline.stageFrame(recipe, t0 + tau);
    for (const p of [...fr.frontCenters, ...fr.frontIntersections]) {
      const q = projCal(fr.camera, p.lng, p.lat);
      worst = Math.max(worst, Math.abs(q.fx), Math.abs(q.fy));
    }
  }
  return worst;
}
// Retro-validation: under the calibrated projector, EXP-049's
// framing breaks its own priority window (worst |f_cal| = 1.122,
// the WNW point off-frame at the cycle-2 crossing) — exactly the
// failure CHECK 3 recorded. The calibration retro-predicts it.
const worst049cal = windowWorstCal(exp049);
assert.ok(worst049cal > 1.05 && worst049cal < 1.20, `exp049 priority window under projCal breaks (registered 1.122, got ${worst049cal.toFixed(3)})`);
// EXP-054's window holds under the same projector, with the
// registered worst point (Akihabara's fy at the cycle-1 birth).
const worst054cal = windowWorstCal(exp054);
assert.ok(worst054cal <= 0.8, `exp054 priority window inside margin 0.8 under projCal (got ${worst054cal.toFixed(3)})`);
assert.ok(worst054cal > 0.68 && worst054cal < 0.76, `exp054 window worst is the registered 0.724 (got ${worst054cal.toFixed(3)})`);
// Registered expectations (EXP-054.md, from the calibrated
// geometry, before implementation): the crossing in both cycles
// and the births at M.
function projAt(recipe, t, lng, lat) { return projCal(timeline.stageFrame(recipe, t).camera, lng, lat); }
function interAt(recipe, t) { return timeline.stageFrame(recipe, t).frontIntersections.map(p => projCal(timeline.stageFrame(recipe, t).camera, p.lng, p.lat)); }
const cross1 = interAt(exp054, 1765 / 343);
assert.ok(Math.abs(cross1[0].fx - 0.708) < 0.03 && Math.abs(cross1[0].fy - 0.073) < 0.03, `cycle-1 crossing ESE at (+0.71, +0.07) (got ${cross1[0].fx.toFixed(3)} / ${cross1[0].fy.toFixed(3)})`);
assert.ok(Math.abs(cross1[1].fx + 0.641) < 0.03 && Math.abs(cross1[1].fy - 0.234) < 0.03, `cycle-1 crossing WNW at (-0.64, +0.23) (got ${cross1[1].fx.toFixed(3)} / ${cross1[1].fy.toFixed(3)})`);
assert.ok(Math.abs(Math.abs(cross1[0].fx - cross1[1].fx) - 1.349) < 0.04, 'cycle-1 crossing separation 1.35 of the frame width');
const cross2 = interAt(exp054, 12 + 1765 / 343);
assert.ok(Math.abs(cross2[0].fx - 0.694) < 0.03 && Math.abs(cross2[0].fy + 0.059) < 0.03, `cycle-2 crossing ESE at (+0.69, -0.06) (got ${cross2[0].fx.toFixed(3)} / ${cross2[0].fy.toFixed(3)})`);
assert.ok(Math.abs(cross2[1].fx + 0.668) < 0.03 && Math.abs(cross2[1].fy - 0.062) < 0.03, `cycle-2 crossing WNW at (-0.67, +0.06) (got ${cross2[1].fx.toFixed(3)} / ${cross2[1].fy.toFixed(3)})`);
assert.ok(Math.abs(Math.abs(cross2[0].fx - cross2[1].fx) - 1.362) < 0.04, 'cycle-2 crossing separation 1.36 of the frame width');
const birth1 = projAt(exp054, 1007 / 343, 139.7702, 35.6899);
assert.ok(Math.abs(birth1.fx - 0.114) < 0.03 && Math.abs(birth1.fy - 0.344) < 0.03, `cycle-1 birth at M (+0.11, +0.34) (got ${birth1.fx.toFixed(3)} / ${birth1.fy.toFixed(3)})`);
const birth2 = projAt(exp054, 12 + 1007 / 343, 139.7702, 35.6899);
assert.ok(Math.abs(birth2.fx) < 0.02 && Math.abs(birth2.fy) < 0.02, `cycle-2 birth at M is frame centre (got ${birth2.fx.toFixed(3)} / ${birth2.fy.toFixed(3)})`);
const mid1 = interAt(exp054, 4);
assert.ok(Math.abs(mid1[0].fx - 0.496) < 0.03 && Math.abs(mid1[1].fx + 0.353) < 0.03, 'mid-window cycle-1 pair at (+0.50 / -0.35)');
console.log('PASS: EXP-054 two fronts re-draw (exp049 clone fidelity apart from framing/durations/ember, ember isolated to exp054 and gated past the flash window in the style, shot boundaries at 8/13.2 s with the crossing mid-shot in both cycles, front clock + centers + intersections parity with exp049, calibrated projector pinned: exp049 window retro-breaks at 1.122 while exp054 holds at 0.724 <= 0.8, crossing positions and separations registered for both cycles, cycle-2 birth at frame centre)');

// EXP-060 contract: 『二つの前線』再々抽選 (queue 5 W1; EXP-060.md)
// — EXP-054 drawn a third time under ITS recorded prescription.
// The framing/timing is exp054's EXACTLY (the calibrated window,
// the 8 / 13.2 s boundaries, the registered crossings — reused,
// not re-derived); the ONLY substantive change is the ember's
// form: front.ember names tint/decaySec instead of intensity, and
// the front style's passed state becomes a diffuse blend
// (color = base 0x141c2c lerped toward the amber by
// tint x exp(-tau / decaySec), tau = seconds since the building's
// flash ended) with emissive 0 — the flash stays the only
// emissive state. exp054's legacy emissive branch is untouched
// (its retained take renders as before). Rendering is NOT
// established by this test; the visual CHECK is separate
// (EXP-060.md: the deciding item is the ember reading as shaded
// buildings warmed — per-face shading visible inside the passed
// region, coverage reading as a wake).
const exp060 = performances.find(r => r.id === 'exp060-two-fronts-tint');
assert.ok(exp060, 'exp060-two-fronts-tint performance exists');
assert.equal(exp060.experiment, 'EXP-060', 'piece belongs to EXP-060');
assert.ok(exp060.title.includes('二つの前線'), 'title names the piece');
assert.ok(exp060.title.includes('東京駅と秋葉原'), 'caption names both strike places');
assert.ok(exp060.title.includes('届いた方の前線で光り'), 'caption states the law');
assert.ok(exp060.title.includes('前線の過ぎた街は熱を帯びて冷めていく'), 'caption states the new ember honestly: warming and cooling, not a flat afterglow');
assert.ok(!exp060.title.includes('微かに残る'), 'the EXP-054 flat-afterglow wording is gone (its form is what failed)');
// Clone fidelity vs exp054: EVERYTHING but the ember is verbatim
// — field, ring config, front clock/centers/bands, the calibrated
// cameraOverride and the three shots (durations 8 / 5.2 / 10.8).
for (const field of ['place', 'time', 'mode', 'seed']) assert.deepEqual(exp060[field], exp054[field], `exp060 keeps ${field}`);
assert.deepEqual(JSON.parse(JSON.stringify(exp060.performance.frontRing)), JSON.parse(JSON.stringify(exp054.performance.frontRing)), 'exp060 rings use the EXP-054 band treatment verbatim');
assert.deepEqual(JSON.parse(JSON.stringify(exp060.cameraOverride)), JSON.parse(JSON.stringify(exp054.cameraOverride)), 'exp060 cameraOverride is exp054 verbatim (3,400 m / 345 / -45 on strike A)');
assert.deepEqual(JSON.parse(JSON.stringify(exp060.performance.shots)), JSON.parse(JSON.stringify(exp054.performance.shots)), 'exp060 shots are exp054 verbatim (M-centred arc, 8 / 5.2 / 10.8)');
const front060 = JSON.parse(JSON.stringify(exp060.performance.front));
const ember060 = front060.ember;
delete front060.ember;
const front054noEmber = JSON.parse(JSON.stringify(exp054.performance.front));
delete front054noEmber.ember;
assert.deepEqual(front060, front054noEmber, 'exp060 front (law, clock, centers, readout bands) is exp054 verbatim apart from the ember');
// The ember's new form, pinned: amber hex kept, tint beta = 0.12
// (linear-space blend at tau = 0), decaySec T = 2.0 s, and NO
// intensity (the legacy flat form's field must be absent, so the
// branch gate on tint is unambiguous).
assert.deepEqual(ember060, { hex: 0xffa64d, tint: 0.12, decaySec: 2.0 }, 'ember = amber 0xffa64d as a tint: beta 0.12, decay T 2.0 s (spike values — EXP-060.md)');
assert.equal(ember060.intensity, undefined, 'no legacy intensity on the tint form');
// The decay arithmetic the branch applies, restated on the
// recipe's own pinned constants: blend factor tint x exp(-tau/T)
// is 0.12 at the flash's end, 0.12/e at tau = T, 0.12/e^2 at
// tau = 2T — the wake cools to ~13.5% of its entry warmth two
// time constants behind the front, and to the base at the strike
// centers by the Sumida crossing (the spike's radial profile).
const blendAt = tau => ember060.tint * Math.exp(-tau / ember060.decaySec);
assert.ok(Math.abs(blendAt(0) - 0.12) < 1e-12, 'blend at tau=0 is beta itself (0.12)');
assert.ok(Math.abs(blendAt(2.0) - 0.12 / Math.E) < 1e-9, `blend at tau=T is beta/e (got ${blendAt(2.0).toFixed(6)})`);
assert.ok(Math.abs(blendAt(4.0) - 0.12 / (Math.E * Math.E)) < 1e-9, `blend at tau=2T is beta/e^2 (got ${blendAt(4.0).toFixed(6)})`);
assert.ok(blendAt(5.15) < 0.01, 'by the crossing time the earliest-passed buildings are back at the base (blend < 0.01)');
// Shot boundaries land where exp054's durations put them.
assert.equal(timeline.stageFrame(exp060, 7.9).shotIndex, 0, 'shot 1 until 8 s');
assert.equal(timeline.stageFrame(exp060, 8.1).shotIndex, 1, 'shot 2 from 8 s');
assert.equal(timeline.stageFrame(exp060, 13.1).shotIndex, 1, 'shot 2 until 13.2 s');
assert.equal(timeline.stageFrame(exp060, 13.3).shotIndex, 2, 'shot 3 from 13.2 s');
// Front clock, centers and intersections parity with exp049/054.
for (const t of [0, 0.9, 3, 5.2, 8.75, 11.9, 12, 14.94, 17.15, 20.75, 23.9]) {
  const a = timeline.stageFrame(exp048piece, t);
  const b = timeline.stageFrame(exp060, t);
  assert.equal(b.frontRadius, a.frontRadius, `exp060 frontRadius identical at ${t}s`);
  assert.equal(b.progress, a.progress, `exp060 progress identical at ${t}s`);
  assert.deepEqual(JSON.parse(JSON.stringify(b.frontCenters)), centers049, `exp060 publishes both centers at ${t}s`);
  assert.deepEqual(JSON.parse(JSON.stringify(b.frontIntersections)), JSON.parse(JSON.stringify(timeline.stageFrame(exp049, t).frontIntersections)), `exp060 intersections = exp049's at ${t}s`);
}
// The calibrated window, carried over unchanged: same worst
// point (0.724 <= 0.8), same registered crossings and births as
// EXP-054 — the framing was reused, so the expectations are
// exp054's registered values, asserted against exp060 itself.
const worst060cal = windowWorstCal(exp060);
assert.ok(worst060cal <= 0.8, `exp060 priority window inside margin 0.8 under projCal (got ${worst060cal.toFixed(3)})`);
assert.ok(worst060cal > 0.68 && worst060cal < 0.76, `exp060 window worst is exp054's registered 0.724 (got ${worst060cal.toFixed(3)})`);
const cross1x = interAt(exp060, 1765 / 343);
assert.ok(Math.abs(cross1x[0].fx - 0.708) < 0.03 && Math.abs(cross1x[0].fy - 0.073) < 0.03, `exp060 cycle-1 crossing ESE at (+0.71, +0.07) (got ${cross1x[0].fx.toFixed(3)} / ${cross1x[0].fy.toFixed(3)})`);
assert.ok(Math.abs(cross1x[1].fx + 0.641) < 0.03 && Math.abs(cross1x[1].fy - 0.234) < 0.03, `exp060 cycle-1 crossing WNW at (-0.64, +0.23) (got ${cross1x[1].fx.toFixed(3)} / ${cross1x[1].fy.toFixed(3)})`);
const cross2x = interAt(exp060, 12 + 1765 / 343);
assert.ok(Math.abs(cross2x[0].fx - 0.694) < 0.03 && Math.abs(cross2x[0].fy + 0.059) < 0.03, `exp060 cycle-2 crossing ESE at (+0.69, -0.06) (got ${cross2x[0].fx.toFixed(3)} / ${cross2x[0].fy.toFixed(3)})`);
assert.ok(Math.abs(cross2x[1].fx + 0.668) < 0.03 && Math.abs(cross2x[1].fy - 0.062) < 0.03, `exp060 cycle-2 crossing WNW at (-0.67, +0.06) (got ${cross2x[1].fx.toFixed(3)} / ${cross2x[1].fy.toFixed(3)})`);
const birth2x = projAt(exp060, 12 + 1007 / 343, 139.7702, 35.6899);
assert.ok(Math.abs(birth2x.fx) < 0.02 && Math.abs(birth2x.fy) < 0.02, `exp060 cycle-2 birth at M is frame centre (got ${birth2x.fx.toFixed(3)} / ${birth2x.fy.toFixed(3)})`);
// Tint-branch wiring: the passed state is gated on tint, tau is
// measured from the flash's end in the code's own quantities
// (front.speed / front.flashSec), the blend is the linear lerp of
// the base toward the recipe hex by tint x f, and the ember state
// carries emissive 0 (the flash remains the only emissive state).
assert.ok(viewer.includes('if (ember.tint !== undefined)'), 'front style gates the tint form on ember.tint');
assert.ok(viewer.includes('const tau = (behind - recipe.performance.front.speed * recipe.performance.front.flashSec) / recipe.performance.front.speed'), 'tau = seconds since the flash ended, from behind and the front speed (343 in these recipes)');
assert.ok(viewer.includes('const f = ember.decaySec ? Math.exp(-tau / ember.decaySec) : 1'), 'decay factor f = exp(-tau / decaySec)');
assert.ok(viewer.includes('const baseLin = new Color().setHex(0x141c2c).toArray()'), 'tint blend reads the base as linear values via toArray() (EXP-060 session 2: the SDK Color has no lerp)');
assert.ok(viewer.includes('const amberLin = new Color().setHex(ember.hex).toArray()'), 'tint blend reads the recipe amber as linear values via toArray()');
assert.ok(viewer.includes('const k = ember.tint * f'), 'blend factor k = tint x f');
assert.ok(viewer.includes('const tinted = new Color().setRGBLinear('), 'tinted color is stored via setRGBLinear (no conversion — the values are already linear)');
assert.ok(viewer.includes('baseLin[0] + (amberLin[0] - baseLin[0]) * k'), 'red channel = base + (amber - base) x k (hand-computed lerp on linear values)');
assert.ok(viewer.includes('baseLin[1] + (amberLin[1] - baseLin[1]) * k'), 'green channel = base + (amber - base) x k');
assert.ok(viewer.includes('baseLin[2] + (amberLin[2] - baseLin[2]) * k'), 'blue channel = base + (amber - base) x k');
assert.ok(!viewer.includes('.lerp(new Color()'), 'no .lerp() call on an SDK Color anywhere in the viewer (the wrapper has no lerp — EXP-060 session 2)');
assert.ok(viewer.includes('color: tinted, emissive: new Color().setHex(0x000000), emissiveIntensity: 0'), 'tint-form ember state has emissive 0 — the flash is the only emissive state');
console.log('PASS: EXP-060 two fronts tint (exp054 clone fidelity apart from the ember form, framing/timing reused exactly: window worst 0.724 <= 0.8 under projCal, crossings and births at exp054 registered positions, shot boundaries 8/13.2 s, front clock + centers + intersections parity, ember = tint beta 0.12 x exp(-tau/2.0 s) with emissive 0 in the passed state, legacy emissive branch untouched for exp054)');

// SDK Color API guard (EXP-060 session 2): the tint branch's
// session-1 code called .lerp() on the SDK's Color wrapper
// (@navaramap/three), which has no such method — it threw on the
// first passed building, refresh()'s catch discarded the tile's
// evaluator permanently, and the tile fell back to the batch
// texture's white default (the uniform bright grey-blue CHECK 1
// saw). Neither safety net caught it: npm test restated the blend
// arithmetic in plain JS without ever instantiating the SDK
// class, and vite build does not type-check. Instantiating the
// class in the test is not an option either — npm test runs in a
// clone with no node_modules, and even with the package installed
// (the ccl-ci copy) importing @navaramap/three in node throws at
// module scope (verified 2026-12-03). So this guard is a source
// scan: every method call made on an SDK Color in src/ — chains
// on new Color() and calls on variables bound to a Color — must
// belong to the wrapper's documented API surface:
//   @navaramap/three 0.2.1, dist/index.d.ts class Color
//   (lines 1917-1989) and src/Color.ts — methods setRGB,
//   setRGBLinear, setHex, setStyle, copy, clone, toArray, srgb,
//   toHex. (`raw` is a getter, not a method; .raw escapes reach
//   three's own Color and are out of scope here — none exist in
//   src/.) If the SDK's Color grows a method, extend the list
//   below WITH its d.ts citation; if this guard fails, the call
//   would throw at runtime and silently kill a tile evaluator.
const SDK_COLOR_API = ['setRGB', 'setRGBLinear', 'setHex', 'setStyle', 'copy', 'clone', 'toArray', 'srgb', 'toHex'];
const SDK_COLOR_THIS_RETURNING = ['setRGB', 'setRGBLinear', 'setHex', 'setStyle', 'copy', 'srgb', 'clone'];
const skipBalancedParens = (src, i) => {
  let depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')') { depth--; if (depth === 0) return i + 1; }
  }
  return i;
};
const colorChainMethods = (src, i) => {
  const out = [];
  for (;;) {
    const m = /^\s*\.([A-Za-z_$][\w$]*)\s*\(/.exec(src.slice(i));
    if (!m) return out;
    out.push(m[1]);
    i = skipBalancedParens(src, i + m[0].length - 1);
  }
};
const colorCallsFound = new Set();
for (const file of fs.readdirSync(path.join(root, 'src')).filter(f => f.endsWith('.ts'))) {
  const src = read(`src/${file}`);
  // (a) chains directly on new Color(...)
  for (const m of src.matchAll(/new Color\s*\(/g)) {
    const afterCtor = skipBalancedParens(src, m.index + m[0].length - 1);
    for (const name of colorChainMethods(src, afterCtor)) colorCallsFound.add(`${file}:${name}`);
  }
  // (b) variables bound to a Color (initializer chain returns
  // `this` throughout), then method-called later in the file
  for (const m of src.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::\s*[^=;]+)?=\s*new Color\s*\(/g)) {
    const afterCtor = skipBalancedParens(src, m.index + m[0].length - 1);
    const chain = colorChainMethods(src, afterCtor);
    if (!chain.every(name => SDK_COLOR_THIS_RETURNING.includes(name))) continue;
    const ident = m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const call of src.matchAll(new RegExp(`\\b${ident}\\s*\\.\\s*([A-Za-z_$][\\w$]*)\\s*\\(`, 'g'))) colorCallsFound.add(`${file}:${call[1]}`);
  }
}
for (const entry of colorCallsFound) {
  const name = entry.split(':')[1];
  assert.ok(SDK_COLOR_API.includes(name), `SDK Color has no method "${name}" (${entry}) — calling it throws at runtime and refresh() silently discards the tile evaluator (EXP-060 session 2). Documented API: ${SDK_COLOR_API.join(', ')}`);
}
// The scan must not be vacuous: the viewer's known Color calls
// (including the session-2 tint blend's toArray/setRGBLinear)
// have to be among the finds, or the walker itself is broken.
for (const name of ['setHex', 'toArray', 'setRGBLinear']) assert.ok([...colorCallsFound].some(e => e === `viewer.ts:${name}`), `Color API guard scan found no .${name}() call in viewer.ts — the scan is broken, not the code`);
console.log(`PASS: SDK Color API guard (every Color method call in src/ is on the @navaramap/three documented surface: ${[...colorCallsFound].sort().join(', ')})`);

// EXP-067 spike contract: ?tintspike=amber (queue 6 draw 3 —
// EXP-060's binding re-draw prescription, executed as an
// instrument, not a piece). The spike exists to answer one
// question the EXP-060 sessions could not: whether the SDK's
// per-feature colour WRITE path is alive — in CHECK 2 the tint
// branch ran and returned the designed colour, yet the passed
// region rendered as pure black silhouettes. The instrument:
// (1) the parsing law (stage.ts) accepts exactly "amber";
// (2) the flag is gated on tint-form ember recipes (today exactly
// exp060-two-fronts-tint — the same recipes whose front style has
// a tint branch to spike);
// (3) the spike branch forces the production blend's factor to
// exactly 1 (beta = 1.0, no decay) through the identical
// hand-lerp + setRGBLinear write, and reads the RETURNED object
// back (toHex / toArray on the very Color handed to the
// evaluator) into a counted sample the probe publishes.
// The unflagged path is untouched BY CONSTRUCTION and by pin: the
// EXP-060 block above still pins the production computation
// verbatim (const k = ember.tint * f and the three channel lines),
// and the spike branch is an early return inside the tint branch
// that an unflagged run never enters. Rendering is NOT
// established by this test; the verdict belongs to the Chrome
// run (EXP-067.md's interpretation table).
assert.equal(timeline.tintSpikeCondition('amber'), 'amber');
assert.equal(timeline.tintSpikeCondition(null), undefined);
assert.equal(timeline.tintSpikeCondition(undefined), undefined);
assert.equal(timeline.tintSpikeCondition(''), undefined);
assert.equal(timeline.tintSpikeCondition('off'), undefined);
assert.equal(timeline.tintSpikeCondition('AMBER'), undefined, 'condition is case-sensitive — only the exact value arms the spike');
assert.equal(timeline.tintSpikeCondition('dwtrue'), undefined, 'shadowtest values do not arm the tint spike');
// The spike arithmetic, restated on plain arrays (the formula's
// own property, not the SDK's): the production blend at factor
// exactly 1 returns the amber array for ANY base — which is what
// makes the spiked write the unambiguous extreme: if the returned
// object reads back as anything else, the callback itself is not
// producing the write.
for (const [baseArr, amberArr] of [[[0.0072, 0.0097, 0.0284], [1, 0.3813, 0.0743]], [[0, 0, 0], [0.25, 0.5, 0.75]], [[0.9, 0.1, 0.4], [0, 0, 0]]]) {
  const blended = baseArr.map((b, i) => b + (amberArr[i] - b) * 1);
  blended.forEach((v, i) => assert.ok(Math.abs(v - amberArr[i]) < 1e-12, `blend at factor 1 returns the amber array (channel ${i}: got ${v}, want ${amberArr[i]})`));
}
assert.ok(viewer.includes('tintSpikeCondition(params.get("tintspike"))'), 'viewer parses the tintspike query flag');
assert.ok(viewer.includes('recipe.performance?.front?.ember?.tint !== undefined ? tintSpikeCondition'), 'tintspike gated on tint-form ember recipes (exp060-two-fronts-tint only, today)');
assert.ok(viewer.includes('const spikeBaseLin = new Color().setHex(0x141c2c).toArray()'), 'spike blend reads the same base as production, as linear values');
assert.ok(viewer.includes('const spikeAmberLin = new Color().setHex(ember.hex).toArray()'), 'spike blend reads the recipe amber as linear values');
assert.ok(viewer.includes('(spikeAmberLin[0] - spikeBaseLin[0]) * 1'), 'spike forces the red blend factor to exactly 1 (beta = 1.0, no decay)');
assert.ok(viewer.includes('(spikeAmberLin[1] - spikeBaseLin[1]) * 1'), 'spike forces the green blend factor to exactly 1');
assert.ok(viewer.includes('(spikeAmberLin[2] - spikeBaseLin[2]) * 1'), 'spike forces the blue blend factor to exactly 1');
assert.ok(viewer.includes('const spiked = new Color().setRGBLinear('), 'spiked colour is stored via setRGBLinear — the identical write to production');
assert.ok(viewer.includes('hex: spiked.toHex(), rgb: [...spiked.toArray()]'), 'probe reads the returned object back via toHex / toArray (the object itself, not the intention)');
assert.ok(viewer.includes('tintSpikeEvalCount++'), 'every tint-branch evaluation under the flag is counted');
assert.ok(viewer.includes('(stageState as any).tintSpike = tintSpike'), 'probe publishes the parsed condition from init');
assert.ok(viewer.includes('(stageState as any).tintSpikeEvals = tintSpikeEvalCount'), 'tick publishes the post-refresh evaluation count');
assert.ok(viewer.includes('(stageState as any).tintSpikeSamples = tintSpikeSamples'), 'tick publishes the returned-object samples');
assert.ok(viewer.includes('(stageState as any).tintSpikeLast = tintSpikeLast'), 'tick publishes the most recent return');
assert.ok(viewer.includes('` · tintspike ${'), 'probe line carries the tintspike segment');
// Production isolation: the spike branch is an early return that
// only the flag enters — the production blend lines it precedes
// are pinned verbatim by the EXP-060 block above; here, pin the
// branch's source position: inside the tint branch, BEFORE the
// production tau computation, so an unflagged run falls through
// to the production lines exactly as before.
assert.ok(viewer.indexOf('if (ember.tint !== undefined)') < viewer.indexOf('const spikeBaseLin'), 'spike branch sits inside the tint branch');
assert.ok(viewer.indexOf('const spikeBaseLin') < viewer.indexOf('const tau = (behind'), 'spike branch precedes the production tint computation and returns early');
console.log('PASS: EXP-067 tintspike diagnostic (condition parsing, tint-form gate, beta = 1.0 forced blend through the production setRGBLinear write, returned-object probe: count + toHex/toArray samples on the probe line and stage state)');

// EXP-069 contract: 『二つの前線』3度目の試行 (queue 7 draw 1;
// EXP-069.md) — the law's fourth drawing and the piece's third
// attempt, admitted by EXP-067's verdict (the colour-write path
// is alive; the written colour is attenuated by the lighting
// chain). Law, centers, clock, rings, markers and the calibrated
// framing are exp054/exp060's VERBATIM; the only substantive
// change is the ember's DISPLAY design. EXP-067 measured one
// conversion point (written #ffa64d at beta = 1.0 displays as
// dull ochre, about #8f6b3d-#9a7444); the design runs backwards
// from a TARGET DISPLAYED colour — (186, 132, 66) about #ba8442,
// displayed relative luminance 0.273 — through the lab's display
// chain (effective light gain g = 0.143 calibrated on that
// point; exposure 2.125 -> AgX -> sRGB): the required written
// linear colour is (1.902, 0.643, 0.001), which decomposes on
// the blend line from the base 0x141c2c as ember hex 0xff9e21
// at beta = 1.909 (least squares; the recipe rounds to 1.9).
// The decay stays EXP-060's T = 2.0 s. The stepRead opt-in arms
// the ?tintstep= ladder (prescription 3: the practical beta
// floor is measured, not guessed). Rendering is NOT established
// by this test; the verdict belongs to the Chrome run
// (EXP-069.md's CHECK criteria).
const exp069 = performances.find(r => r.id === 'exp069-two-fronts-display');
assert.ok(exp069, 'exp069-two-fronts-display performance exists');
assert.equal(exp069.experiment, 'EXP-069', 'piece belongs to EXP-069');
assert.ok(exp069.title.includes('二つの前線'), 'title names the piece');
assert.ok(exp069.title.includes('東京駅と秋葉原'), 'caption names both strike places');
assert.ok(exp069.title.includes('届いた方の前線で光り'), 'caption states the law');
assert.ok(exp069.title.includes('前線の過ぎた街は熱を帯びて冷めていく'), 'caption keeps EXP-060\'s honest ember wording (warming and cooling)');
assert.ok(!exp069.title.includes('微かに残る'), 'the EXP-054 flat-afterglow wording stays gone');
for (const field of ['place', 'time', 'mode', 'seed']) assert.deepEqual(exp069[field], exp054[field], `exp069 keeps ${field}`);
assert.deepEqual(JSON.parse(JSON.stringify(exp069.performance.frontRing)), JSON.parse(JSON.stringify(exp054.performance.frontRing)), 'exp069 rings use the EXP-054 band treatment verbatim');
assert.deepEqual(JSON.parse(JSON.stringify(exp069.cameraOverride)), JSON.parse(JSON.stringify(exp054.cameraOverride)), 'exp069 cameraOverride is exp054 verbatim (3,400 m / 345 / -45 on strike A)');
assert.deepEqual(JSON.parse(JSON.stringify(exp069.performance.shots)), JSON.parse(JSON.stringify(exp054.performance.shots)), 'exp069 shots are exp054 verbatim (M-centred arc, 8 / 5.2 / 10.8)');
const front069 = JSON.parse(JSON.stringify(exp069.performance.front));
const ember069 = front069.ember;
delete front069.ember;
assert.deepEqual(front069, front054noEmber, 'exp069 front (law, clock, centers, readout bands) is exp054 verbatim apart from the ember');
assert.deepEqual(ember069, { hex: 0xff9e21, tint: 1.9, decaySec: 2.0, stepRead: true }, 'ember = 0xff9e21 at beta 1.9, decay T 2.0 s, stepRead armed (display-derived values — EXP-069.md)');
assert.equal(ember069.intensity, undefined, 'no legacy intensity on the tint form');
assert.deepEqual(JSON.parse(JSON.stringify(timeline.RECIPES.filter(r => r.performance?.front?.ember?.stepRead).map(r => r.id))), ['exp069-two-fronts-display'], 'stepRead is named on exp069 alone');
// The design arithmetic, restated on plain arrays with the true
// linear values (base 0x141c2c -> (0.00700, 0.01161, 0.02519);
// ember 0xff9e21 -> (1.00000, 0.34191, 0.01521) — the SDK's
// setHex decode, the same conversion EXP-067's probe read back
// for #ffa64d as (1.000, 0.381, 0.074)): the written colour at
// each step beta and at the production entry point. These are
// the pre-registered values the step probe's readback (toHex /
// toArray of the returned object) is checked against in Chrome:
// beta 0.3 -> #965e29, 0.6 -> #cc7e26, 1.0 -> #ff9e21.
const baseLin069 = [0.00700, 0.01161, 0.02519];
const emberLin069 = [1.00000, 0.34191, 0.01521];
const blend069 = k => baseLin069.map((b, i) => b + (emberLin069[i] - b) * k);
for (const [k, want] of [[0.3, [0.3049, 0.1107, 0.0222]], [0.6, [0.6028, 0.2098, 0.0192]], [1.0, [1.0000, 0.3419, 0.0152]], [1.9, [1.8937, 0.6392, 0.0062]]]) {
  blend069(k).forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 0.001, `written colour at blend ${k}, channel ${i}: got ${v.toFixed(4)}, want ${want[i]}`));
}
assert.ok(blend069(1.9).every(v => v >= 0), 'production written colour at tau=0 has no negative channel (the batch path never sees a negative write)');
const blendAt069 = tau => ember069.tint * Math.exp(-tau / ember069.decaySec);
assert.ok(Math.abs(blendAt069(0) - 1.9) < 1e-12, 'blend at tau=0 is beta itself (1.9)');
assert.ok(Math.abs(blendAt069(2.0) - 1.9 / Math.E) < 1e-9, 'blend at tau=T is beta/e');
assert.ok(blendAt069(8) < 0.04, 'by tau=8 s the wake is back at the base (blend < 0.04) — the centre cools before the next strike');
// Shot boundaries land where exp054's durations put them.
assert.equal(timeline.stageFrame(exp069, 7.9).shotIndex, 0, 'shot 1 until 8 s');
assert.equal(timeline.stageFrame(exp069, 8.1).shotIndex, 1, 'shot 2 from 8 s');
assert.equal(timeline.stageFrame(exp069, 13.1).shotIndex, 1, 'shot 2 until 13.2 s');
assert.equal(timeline.stageFrame(exp069, 13.3).shotIndex, 2, 'shot 3 from 13.2 s');
// Front clock, centers and intersections parity with exp049/054.
for (const t of [0, 0.9, 3, 5.2, 8.75, 11.9, 12, 14.94, 17.15, 20.75, 23.9]) {
  const a = timeline.stageFrame(exp048piece, t);
  const b = timeline.stageFrame(exp069, t);
  assert.equal(b.frontRadius, a.frontRadius, `exp069 frontRadius identical at ${t}s`);
  assert.equal(b.progress, a.progress, `exp069 progress identical at ${t}s`);
  assert.deepEqual(JSON.parse(JSON.stringify(b.frontCenters)), centers049, `exp069 publishes both centers at ${t}s`);
  assert.deepEqual(JSON.parse(JSON.stringify(b.frontIntersections)), JSON.parse(JSON.stringify(timeline.stageFrame(exp049, t).frontIntersections)), `exp069 intersections = exp049's at ${t}s`);
}
// The calibrated window, carried over unchanged (0.724 <= 0.8),
// with exp054's registered crossings and birth.
const worst069cal = windowWorstCal(exp069);
assert.ok(worst069cal <= 0.8, `exp069 priority window inside margin 0.8 under projCal (got ${worst069cal.toFixed(3)})`);
assert.ok(worst069cal > 0.68 && worst069cal < 0.76, `exp069 window worst is exp054's registered 0.724 (got ${worst069cal.toFixed(3)})`);
const cross1z = interAt(exp069, 1765 / 343);
assert.ok(Math.abs(cross1z[0].fx - 0.708) < 0.03 && Math.abs(cross1z[0].fy - 0.073) < 0.03, `exp069 cycle-1 crossing ESE at (+0.71, +0.07) (got ${cross1z[0].fx.toFixed(3)} / ${cross1z[0].fy.toFixed(3)})`);
assert.ok(Math.abs(cross1z[1].fx + 0.641) < 0.03 && Math.abs(cross1z[1].fy - 0.234) < 0.03, `exp069 cycle-1 crossing WNW at (-0.64, +0.23) (got ${cross1z[1].fx.toFixed(3)} / ${cross1z[1].fy.toFixed(3)})`);
const cross2z = interAt(exp069, 12 + 1765 / 343);
assert.ok(Math.abs(cross2z[0].fx - 0.694) < 0.03 && Math.abs(cross2z[0].fy + 0.059) < 0.03, `exp069 cycle-2 crossing ESE at (+0.69, -0.06) (got ${cross2z[0].fx.toFixed(3)} / ${cross2z[0].fy.toFixed(3)})`);
assert.ok(Math.abs(cross2z[1].fx + 0.668) < 0.03 && Math.abs(cross2z[1].fy - 0.062) < 0.03, `exp069 cycle-2 crossing WNW at (-0.67, +0.06) (got ${cross2z[1].fx.toFixed(3)} / ${cross2z[1].fy.toFixed(3)})`);
const birth2z = projAt(exp069, 12 + 1007 / 343, 139.7702, 35.6899);
assert.ok(Math.abs(birth2z.fx) < 0.02 && Math.abs(birth2z.fy) < 0.02, `exp069 cycle-2 birth at M is frame centre (got ${birth2z.fx.toFixed(3)} / ${birth2z.fy.toFixed(3)})`);
// Step-read wiring: the parsing law accepts exactly the three
// step strings; the branch is gated on stepRead, forces the
// factor to the flag's constant through the identical hand-lerp
// + setRGBLinear write, reads the returned object back, and is
// published post-refresh on the probe line and stage state.
assert.equal(timeline.tintStepCondition('0.3'), 0.3);
assert.equal(timeline.tintStepCondition('0.6'), 0.6);
assert.equal(timeline.tintStepCondition('1.0'), 1);
assert.equal(timeline.tintStepCondition('1'), undefined, 'only the exact string "1.0" arms the top step');
assert.equal(timeline.tintStepCondition('0.30'), undefined, 'no loose numeric parsing');
assert.equal(timeline.tintStepCondition('amber'), undefined, 'tintspike values do not arm the step-read');
assert.equal(timeline.tintStepCondition(null), undefined);
assert.equal(timeline.tintStepCondition(undefined), undefined);
assert.equal(timeline.tintStepCondition(''), undefined);
assert.ok(viewer.includes('tintStepCondition(params.get("tintstep"))'), 'viewer parses the tintstep query flag');
assert.ok(viewer.includes('front?.ember?.stepRead !== undefined ? tintStepCondition'), 'tintstep gated on stepRead ember recipes (exp069-two-fronts-display only, today)');
assert.ok(viewer.includes('const stepBaseLin = new Color().setHex(0x141c2c).toArray()'), 'step blend reads the same base as production, as linear values');
assert.ok(viewer.includes('const stepAmberLin = new Color().setHex(ember.hex).toArray()'), 'step blend reads the recipe ember as linear values');
assert.ok(viewer.includes('(stepAmberLin[0] - stepBaseLin[0]) * tintStep'), 'step forces the red blend factor to the flag beta (no decay)');
assert.ok(viewer.includes('(stepAmberLin[1] - stepBaseLin[1]) * tintStep'), 'step forces the green blend factor to the flag beta');
assert.ok(viewer.includes('(stepAmberLin[2] - stepBaseLin[2]) * tintStep'), 'step forces the blue blend factor to the flag beta');
assert.ok(viewer.includes('const stepped = new Color().setRGBLinear('), 'stepped colour is stored via setRGBLinear — the identical write to production');
assert.ok(viewer.includes('hex: stepped.toHex(), rgb: [...stepped.toArray()]'), 'step probe reads the returned object back via toHex / toArray');
assert.ok(viewer.includes('tintStepEvalCount++'), 'every tint-branch evaluation under the flag is counted');
assert.ok(viewer.includes('(stageState as any).tintStep = tintStep'), 'probe publishes the parsed beta from init');
assert.ok(viewer.includes('(stageState as any).tintStepEvals = tintStepEvalCount'), 'tick publishes the post-refresh evaluation count');
assert.ok(viewer.includes('(stageState as any).tintStepSamples = tintStepSamples'), 'tick publishes the returned-object samples');
assert.ok(viewer.includes('(stageState as any).tintStepLast = tintStepLast'), 'tick publishes the most recent return');
assert.ok(viewer.includes('` · tintstep ${'), 'probe line carries the tintstep segment');
// Production isolation: the step branch is an early return inside
// the tint branch, BEFORE the spike branch and the production
// tau computation — an unflagged run falls through to the
// production lines exactly as before (pinned verbatim by the
// EXP-060 block above).
assert.ok(viewer.indexOf('if (ember.tint !== undefined)') < viewer.indexOf('const stepBaseLin'), 'step branch sits inside the tint branch');
assert.ok(viewer.indexOf('const stepBaseLin') < viewer.indexOf('const spikeBaseLin'), 'step branch precedes the spike branch (the step wins if both flags are set)');
assert.ok(viewer.indexOf('const stepBaseLin') < viewer.indexOf('const tau = (behind'), 'step branch precedes the production tint computation and returns early');
console.log('PASS: EXP-069 two fronts display design (exp054/060 clone fidelity apart from the ember: window worst 0.724 <= 0.8 under projCal, crossings and births at registered positions, boundaries 8/13.2 s, clock parity; ember = 0xff9e21 x beta 1.9 x exp(-tau/2.0 s) derived from the target displayed #ba8442 through the EXP-067-calibrated chain; tintstep ladder 0.3/0.6/1.0 with returned-object probe, unflagged payload byte-identical)');

// EXP-055 contract: the Shinjuku storeys map is EXP-050's form
// transferred to a second field — the same opt-in flag
// (performance.storeysMap) with field: "shinjuku", the same
// assembly clock (stage.ts's storeysMapAt, shared, published
// for this recipe too), the same desc with only the cell
// source overridden (ShinjukuStoreysMapDesc extends
// StoreysMapDesc), fed by the Shinjuku aggregation
// (src/shinjukuStoreysCells.ts: 399 H3 res-10 cells within
// 2,000 m of the Tocho anchor, 13,417 buildings, 48,991
// storeys, 380 standing / 19 coverage-dark). The gate that
// admitted the transfer (queue-4 P2) is pinned from the baked
// module: coverage 12,117 / 13,417 = 0.9031 >= 0.85. The class
// design is this field's own: five classes on the standing
// cells' [50 / 80 / 95 / 99] percentiles (thresholds
// 124 / 204 / 271 / 319; class counts 188 / 114 / 59 / 15 / 4;
// class storeys 10,736 / 18,284 / 13,834 / 4,359 / 1,317), the
// Hyakunincho peak (345 storeys) in the top class, and the
// inversion anchor — the field's volume peak cell
// (Nishi-Shinjuku 2-chome, 220.9 m of volume height on only
// 105 storeys) in the BOTTOM class.
const tl055 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, storeysMapAt, storeysClassOf, RECIPES});');
const exp055 = performances.find(r => r.id === 'exp055-shinjuku-storeys');
assert.ok(exp055, 'exp055-shinjuku-storeys performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp055.performance.storeysMap)), { classCount: 5, thresholds: [124, 204, 271, 319], shades: [0.075, 0.151, 0.253, 0.439, 0.941], startSec: 2, stepSec: 3.6, flashSec: 0.45, field: 'shinjuku' }, 'storeys map config = EXP-055.md design (session-2 shade ladder in displayed luminance, EXP-050 clock, this field\'s thresholds)');
assert.equal(exp055.place, 'tocho', 'the piece stands on the Tocho place');
assert.equal(exp055.performance.voidGround, true, 'exp055 stands in the void');
assert.equal(exp055.performance.storeysRidge, undefined, 'the map is not the terrain');
assert.equal(exp055.performance.volumeRidge, undefined, 'the map is not the volume ridge');
assert.equal(exp050.performance.storeysMap.field, undefined, 'EXP-050 keeps the default (Tokyo) field — its behaviour is unchanged');
// Framing (EXP-055.md): north-up wide on the anchor — the
// whole field inside the calibrated margin; medium on the
// class>=3 centroid. cameraOverride IS the wide (static seam).
assert.deepEqual(JSON.parse(JSON.stringify(exp055.cameraOverride)), { lng: 139.6917, lat: 35.6896, distance: 5150, heading: 0, pitch: -45 }, 'cameraOverride = the north-up wide on the Tocho anchor (5,150 m since session 2)');
assert.deepEqual(JSON.parse(JSON.stringify(exp055.performance.shots[0].camera)), JSON.parse(JSON.stringify(exp055.cameraOverride)), 'wide shot = cameraOverride');
assert.deepEqual(JSON.parse(JSON.stringify(exp055.performance.shots[2].camera)), JSON.parse(JSON.stringify(exp055.cameraOverride)), 'return shot = the wide');
assert.deepEqual(JSON.parse(JSON.stringify(exp055.performance.shots[1].camera)), { lng: 139.70204, lat: 35.69529, distance: 2000, heading: 0, pitch: -50 }, 'medium targets the class>=3 centroid (eastern high ground)');
// The shared clock publishes for exp055 exactly as for exp050.
const cfg055 = exp055.performance.storeysMap;
assert.equal(tl055.stageFrame(exp055, 1).storeysMapStep, 0);
assert.equal(tl055.stageFrame(exp055, 3).storeysMapMinClass, 4);
assert.equal(tl055.stageFrame(exp055, 2.2).storeysMapFlashClass, 4, 'the top class flashes on entry');
assert.equal(tl055.stageFrame(exp055, 16.4).storeysMapMinClass, 0, 'the bottom class is on the map from 16.4 s');
assert.equal(tl055.stageFrame(exp055, 20).storeysMapPhase, 'hold');
assert.equal(tl055.stageFrame(exp055, 12).ridgeExtrude, undefined, 'exp055 does not publish EXP-039 state');
// The aggregation module, pinned against the gate measurement.
const shinjukuCode = stripTypeScriptTypes(read('src/shinjukuStoreysCells.ts')).replace(/^import .*;$/gm, '').replaceAll('export ', '');
const shinjukuMod = vm.runInNewContext(shinjukuCode + '\n({SHINJUKU_STOREYS_CELLS, SHINJUKU_STOREYS_META});');
const meta055 = shinjukuMod.SHINJUKU_STOREYS_META;
assert.equal(meta055.anchor.lng, 139.6917); assert.equal(meta055.anchor.lat, 35.6896);
assert.equal(meta055.h3Resolution, 10);
assert.equal(meta055.coverageThreshold, 0.5);
assert.equal(meta055.areaRadiusM, 2000);
assert.equal(meta055.aggregatedBuildings, 13417);
assert.equal(meta055.storeysKnownBuildings, 12117);
assert.equal(meta055.excludedNoStoreys, 1300);
assert.equal(meta055.totalStoreys, 48991);
assert.equal(meta055.cellsTotal, 399);
assert.equal(meta055.cellsStanding, 380);
assert.equal(meta055.cellsFlatDark, 19);
assert.ok(Math.abs(meta055.storeysKnownBuildings / meta055.aggregatedBuildings - 0.9031) < 0.001, 'gate bar 1: coverage 0.9031 >= 0.85');
assert.equal(shinjukuMod.SHINJUKU_STOREYS_CELLS.length, 399);
assert.equal(shinjukuMod.SHINJUKU_STOREYS_CELLS.reduce((a, c) => a + c.n, 0), 13417, 'every field building is in exactly one cell');
assert.equal(shinjukuMod.SHINJUKU_STOREYS_CELLS.reduce((a, c) => a + c.s, 0), 48991, 'every recorded storey is in exactly one cell');
assert.equal(shinjukuMod.SHINJUKU_STOREYS_CELLS.filter(c => c.dark === 1).length, 19, 'coverage-dark cells');
assert.equal(shinjukuMod.SHINJUKU_STOREYS_CELLS.filter(c => c.dark === 0).length, 380, 'standing cells');
// The class table, recomputed from the baked module.
const classCounts055 = [0, 0, 0, 0, 0];
const classStoreys055 = [0, 0, 0, 0, 0];
for (const c of shinjukuMod.SHINJUKU_STOREYS_CELLS) {
  if (c.dark === 1) continue;
  const k = tl055.storeysClassOf(c.s, cfg055.thresholds);
  assert.ok(k >= 0 && k <= 4, 'every standing cell has a class');
  classCounts055[k]++;
  classStoreys055[k] += c.s;
}
assert.deepEqual(classCounts055, [188, 114, 59, 15, 4], 'class counts = gate measurement');
assert.deepEqual(classStoreys055, [10736, 18284, 13834, 4359, 1317], 'class storeys = gate measurement');
const sortedS055 = shinjukuMod.SHINJUKU_STOREYS_CELLS.filter(c => c.dark === 0).map(c => c.s).sort((a, b) => a - b);
for (const [thr, share] of [[124, 0.5], [204, 0.8], [271, 0.95], [319, 0.99]]) {
  const below = sortedS055.filter(s => s < thr).length / sortedS055.length;
  assert.ok(Math.abs(below - share) < 0.008, `threshold ${thr} sits at the ${(share * 100)}th percentile (got ${(below * 100).toFixed(2)}%)`);
}
const rows055 = [];
for (let step = 1; step <= 5; step++) {
  const entering = 5 - step;
  let cumCells = 0, cumStoreys = 0;
  for (const c of shinjukuMod.SHINJUKU_STOREYS_CELLS) {
    if (c.dark === 1) continue;
    if (tl055.storeysClassOf(c.s, cfg055.thresholds) >= entering) { cumCells++; cumStoreys += c.s; }
  }
  rows055.push({ cumCells, cumStoreys });
}
assert.deepEqual(rows055.map(r => r.cumCells), [4, 19, 78, 192, 380], 'cumulative cells per reveal step');
assert.deepEqual(rows055.map(r => r.cumStoreys), [1317, 5676, 19510, 37794, 48530], 'cumulative storeys per reveal step');
// Anchors: the storeys peak is the top class; the volume peak
// cell (nearest the gate's measured centre, Nishi-Shinjuku
// 2-chome) is the bottom class — the inversion, pinned.
const peak055 = shinjukuMod.SHINJUKU_STOREYS_CELLS.reduce((a, b) => (b.s > a.s ? b : a));
assert.equal(peak055.s, 345, 'the Hyakunincho peak cell carries 345 storeys');
assert.equal(tl055.storeysClassOf(peak055.s, cfg055.thresholds), 4, 'storeys peak = top class');
assert.equal(meta055.tallestCell.storeys, 345);
const volPeak055 = shinjukuMod.SHINJUKU_STOREYS_CELLS.reduce((a, b) => {
  const da = (a.c[0] + 40.6) ** 2 + (a.c[1] - 153.6) ** 2;
  const db = (b.c[0] + 40.6) ** 2 + (b.c[1] - 153.6) ** 2;
  return db < da ? b : a;
});
assert.equal(volPeak055.s, 105, 'the volume peak cell records only 105 storeys');
assert.equal(tl055.storeysClassOf(volPeak055.s, cfg055.thresholds), 0, 'the volume peak sits in the BOTTOM storeys class — the inversion');
// Framing under the calibrated projector (projCal, K = 1.25,
// EXP-054), anchored at Tocho: the wide holds the whole field
// inside the margin discipline, and the registered positions
// of the peak (wide + medium) and the volume peak (wide).
const projCal055 = (cam, lng, lat) => {
  const kx = 111320 * Math.cos(35.6896 * Math.PI / 180);
  const tx = (cam.lng - 139.6917) * kx, ty = (cam.lat - 35.6896) * 110540;
  const px = (lng - 139.6917) * kx, py = (lat - 35.6896) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: px - E.x, y: py - E.y, z: -E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return { fx: 99, fy: 99 };
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
const wide055 = exp055.performance.shots[0].camera;
const med055 = exp055.performance.shots[1].camera;
let worst055 = 0;
for (const c of shinjukuMod.SHINJUKU_STOREYS_CELLS) {
  // Cell centres AND ring vertices in lng/lat, recovered from
  // the local frame (session 2: the registered worst is over
  // the full point set, not centres only).
  for (const p of [c.c, ...c.ring]) {
    const lng = 139.6917 + (-p[0]) / (111320 * Math.cos(35.6896 * Math.PI / 180));
    const lat = 35.6896 + p[1] / 110540;
    const q = projCal055(wide055, lng, lat);
    worst055 = Math.max(worst055, Math.abs(q.fx), Math.abs(q.fy));
  }
}
assert.ok(worst055 <= 0.80, `wide holds every cell centre + ring vertex inside the calibrated margin (got ${worst055.toFixed(3)})`);
assert.ok(worst055 > 0.76 && worst055 < 0.80, `wide worst is the registered 0.788 (the eastern rim vertex, got ${worst055.toFixed(3)})`);
const peakWide055 = projCal055(wide055, 139.69883, 35.70189);
assert.ok(Math.abs(peakWide055.fx - 0.199) < 0.03 && Math.abs(peakWide055.fy - 0.474) < 0.03, `peak in the wide at (+0.20, +0.47) (got ${peakWide055.fx.toFixed(3)} / ${peakWide055.fy.toFixed(3)})`);
const peakMed055 = projCal055(med055, 139.69883, 35.70189);
assert.ok(Math.abs(peakMed055.fx + 0.222) < 0.03 && Math.abs(peakMed055.fy - 0.683) < 0.03, `peak in the medium at (-0.22, +0.68) (got ${peakMed055.fx.toFixed(3)} / ${peakMed055.fy.toFixed(3)})`);
const volWide055 = projCal055(wide055, 139.69215, 35.69099);
assert.ok(Math.abs(volWide055.fx - 0.015) < 0.03 && Math.abs(volWide055.fy - 0.062) < 0.03, `volume peak in the wide at (+0.02, +0.06), frame centre (got ${volWide055.fx.toFixed(3)} / ${volWide055.fy.toFixed(3)})`);
// Desc + viewer wiring: the subclass, the field branch, the
// caption meta selection.
const shinjukuMeshSrc = read('src/shinjukuStoreysMapMesh.ts');
assert.ok(shinjukuMeshSrc.includes('extends StoreysMapDesc'), 'shinjuku desc parameterises EXP-050\'s desc');
assert.ok(shinjukuMeshSrc.includes('SHINJUKU_STOREYS_CELLS'), 'shinjuku desc draws the Shinjuku cells');
assert.ok(viewer.includes('registerMesh("storeysMap", ShinjukuStoreysMapDesc as any)'), 'viewer registers the Shinjuku desc under the shared mesh name for the shinjuku field');
assert.ok(viewer.includes('smCfg.field === "shinjuku"'), 'the field branch is the recipe flag');
assert.ok(viewer.includes('storeysMapMeta = smShinjuku ? SHINJUKU_STOREYS_META : STOREYS_RIDGE_META'), 'caption counts follow the field');
console.log('PASS: EXP-055 Shinjuku storeys map (gate pinned from the baked module: coverage 0.9031; class design recomputed — this field\'s percentile thresholds, counts, cumulative rows; session-2 shade ladder pinned — displayed steps 0.22/0.18/0.16/0.14 under the B1 chain; inversion anchor pinned — volume peak in the bottom class; shared clock published for exp055; framing under projCal: wide worst over centres + ring vertices is the registered 0.788 <= 0.8 at 5,150 m, peak registered in wide and medium; desc = EXP-050 subclass on the cell source only)');

// EXP-056 contract: the tallest map is EXP-050's flat class
// map with the QUANTITY changed — the same opt-in flag
// (performance.storeysMap) with field: "tallest", the same
// assembly clock (stage.ts's storeysMapAt, shared, published
// for this recipe too), TallestMapDesc (EXP-050's desc with
// the cell source and the classed value overridden), fed by
// the max-height aggregation (src/tallestCells.ts: the SAME
// 1,173 H3 res-10 cells as EXP-039/044/050 — geometry
// verbatim from src/storeysCells.ts — each cell's quantity
// the MAXIMUM of its buildings' recorded measuredHeight,
// NOT a sum; 27,445 buildings, 26,186 with a height record,
// 1,153 cells with a defined max, 20 cells where no building
// carries a height at all dark in every phase). The gate
// that admitted the quantity (queue-4 P4) is pinned from
// the baked module: >=150 m cells 45, top-20 overlap 9 vs
// the volume portrait and 0 vs the storeys portrait. The
// class design is the defined-max population's own: five
// classes on its [50 / 80 / 95 / 99] percentiles (thresholds
// 45.4 / 67.9 / 141.3 / 199.4 m; class counts 576 / 346 /
// 173 / 46 / 12), the 235.2 m peak in the top class.
const tl056 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, storeysMapAt, storeysClassOf, RECIPES});');
const exp056 = performances.find(r => r.id === 'exp056-tallest-map');
assert.ok(exp056, 'exp056-tallest-map performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp056.performance.storeysMap)), { classCount: 5, thresholds: [45.4, 67.9, 141.3, 199.4], shades: [0.075, 0.151, 0.253, 0.439, 0.941], startSec: 2, stepSec: 3.6, flashSec: 0.45, field: 'tallest' }, 'storeys map config = EXP-056.md design (the form\'s displayed-luminance ladder, EXP-050 clock, this quantity\'s thresholds)');
assert.equal(exp056.place, 'tokyo', 'the piece stands on the Tokyo Station place');
assert.equal(exp056.performance.voidGround, true, 'exp056 stands in the void');
assert.equal(exp056.performance.storeysRidge, undefined, 'the map is not the terrain');
assert.equal(exp056.performance.volumeRidge, undefined, 'the map is not the volume ridge');
assert.equal(exp050.performance.storeysMap.field, undefined, 'EXP-050 keeps the default field — its behaviour is unchanged');
assert.equal(exp055.performance.storeysMap.field, 'shinjuku', 'EXP-055 keeps its field — its behaviour is unchanged');
// Framing (EXP-056.md): EXP-050's grammar — target / heading
// / pitch verbatim, the wide pulled back to 10,000 m (the
// verbatim 7,600 m wide breaks the calibrated discipline for
// the full cell set: worst 1.126), the medium on the class>=3
// centroid at EXP-050's medium values. cameraOverride IS the
// wide (static seam).
assert.deepEqual(JSON.parse(JSON.stringify(exp056.cameraOverride)), { lng: 139.7671, lat: 35.6812, distance: 10000, heading: 315, pitch: -45 }, 'cameraOverride = the wide on the Tokyo anchor at 10,000 m');
assert.deepEqual(JSON.parse(JSON.stringify(exp056.performance.shots[0].camera)), JSON.parse(JSON.stringify(exp056.cameraOverride)), 'wide shot = cameraOverride');
assert.deepEqual(JSON.parse(JSON.stringify(exp056.performance.shots[2].camera)), JSON.parse(JSON.stringify(exp056.cameraOverride)), 'return shot = the wide');
assert.deepEqual(JSON.parse(JSON.stringify(exp056.performance.shots[1].camera)), { lng: 139.76717, lat: 35.68049, distance: 1800, heading: 315, pitch: -50 }, 'medium targets the class>=3 centroid (the station district)');
// The shared clock publishes for exp056 exactly as for exp050.
const cfg056 = exp056.performance.storeysMap;
assert.equal(tl056.stageFrame(exp056, 1).storeysMapStep, 0);
assert.equal(tl056.stageFrame(exp056, 3).storeysMapMinClass, 4);
assert.equal(tl056.stageFrame(exp056, 2.2).storeysMapFlashClass, 4, 'the top class flashes on entry');
assert.equal(tl056.stageFrame(exp056, 16.4).storeysMapMinClass, 0, 'the bottom class is on the map from 16.4 s');
assert.equal(tl056.stageFrame(exp056, 20).storeysMapPhase, 'hold');
assert.equal(tl056.stageFrame(exp056, 12).ridgeExtrude, undefined, 'exp056 does not publish EXP-039 state');
// The aggregation module, pinned against the gate measurement.
const tallestCode = stripTypeScriptTypes(read('src/tallestCells.ts')).replace(/^import .*;$/gm, '').replaceAll('export ', '');
const tallestMod = vm.runInNewContext(tallestCode + '\n({TALLEST_CELLS, TALLEST_META});');
const meta056 = tallestMod.TALLEST_META;
assert.equal(meta056.anchor.lng, 139.7671); assert.equal(meta056.anchor.lat, 35.6812);
assert.equal(meta056.h3Resolution, 10);
assert.equal(meta056.areaRadiusM, 2800);
assert.equal(meta056.aggregatedBuildings, 27445);
assert.equal(meta056.heightKnownBuildings, 26186);
assert.equal(meta056.excludedNoHeight, 1259);
assert.ok(Math.abs(meta056.heightCoverageShare - 0.9541) < 0.0001, 'height coverage 0.9541 (the gate\'s measurement)');
assert.equal(meta056.cellsTotal, 1173);
assert.equal(meta056.cellsStanding, 1153);
assert.equal(meta056.cellsFlatDark, 20);
assert.equal(meta056.maxHeightM, 235.2);
assert.equal(tallestMod.TALLEST_CELLS.length, 1173);
assert.equal(tallestMod.TALLEST_CELLS.reduce((a, c) => a + c.n, 0), 27445, 'every field building is in exactly one cell');
assert.equal(tallestMod.TALLEST_CELLS.filter(c => c.dark === 1).length, 20, 'no-height-record cells are the dark cells');
assert.equal(tallestMod.TALLEST_CELLS.filter(c => c.dark === 0).length, 1153, 'standing cells = the defined-max population');
assert.ok(tallestMod.TALLEST_CELLS.filter(c => c.dark === 1).every(c => c.cov === 0 && c.m === 0), 'dark means NO height record at all (the max dark rule, EXP-056.md)');
// Geometry identity: the same field, cell-for-cell — centres
// and drawn rings equal EXP-050's module at every index.
for (let i = 0; i < 1173; i++) {
  assert.equal(tallestMod.TALLEST_CELLS[i].c[0], scellsMod.STOREYS_CELLS[i].c[0], `cell ${i} centre x matches EXP-050`);
  assert.equal(tallestMod.TALLEST_CELLS[i].c[1], scellsMod.STOREYS_CELLS[i].c[1], `cell ${i} centre z matches EXP-050`);
  assert.equal(JSON.stringify(tallestMod.TALLEST_CELLS[i].ring), JSON.stringify(scellsMod.STOREYS_CELLS[i].ring), `cell ${i} ring matches EXP-050`);
  assert.equal(tallestMod.TALLEST_CELLS[i].n, scellsMod.STOREYS_CELLS[i].n, `cell ${i} building count matches EXP-050`);
}
// The class table, recomputed from the baked module.
const classCounts056 = [0, 0, 0, 0, 0];
for (const c of tallestMod.TALLEST_CELLS) {
  if (c.dark === 1) continue;
  const k = tl056.storeysClassOf(c.m, cfg056.thresholds);
  assert.ok(k >= 0 && k <= 4, 'every standing cell has a class');
  classCounts056[k]++;
}
assert.deepEqual(classCounts056, [576, 346, 173, 46, 12], 'class counts = gate measurement');
const sortedM056 = tallestMod.TALLEST_CELLS.filter(c => c.dark === 0).map(c => c.m).sort((a, b) => a - b);
for (const [thr, share] of [[45.4, 0.5], [67.9, 0.8], [141.3, 0.95], [199.4, 0.99]]) {
  const below = sortedM056.filter(m => m < thr).length / sortedM056.length;
  assert.ok(Math.abs(below - share) < 0.005, `threshold ${thr} sits at the ${(share * 100)}th percentile (got ${(below * 100).toFixed(2)}%)`);
}
const rows056 = [];
for (let step = 1; step <= 5; step++) {
  const entering = 5 - step;
  let cumCells = 0;
  for (const c of tallestMod.TALLEST_CELLS) {
    if (c.dark === 1) continue;
    if (tl056.storeysClassOf(c.m, cfg056.thresholds) >= entering) cumCells++;
  }
  rows056.push(cumCells);
}
assert.deepEqual(rows056, [12, 58, 231, 577, 1153], 'cumulative cells per reveal step');
// Gate bars from the module: the tall population exists, and
// the portrait is NOT either accumulation portrait (top-20
// overlap recomputed cell-for-cell against both modules).
const top20Of = (cells, val) => cells.map((c, i) => [val(c), i]).sort((a, b) => b[0] - a[0]).slice(0, 20).map(([, i]) => `${cells[i].c[0]},${cells[i].c[1]}`);
const topMax056 = new Set(top20Of(tallestMod.TALLEST_CELLS.filter(c => c.dark === 0), c => c.m));
assert.equal(tallestMod.TALLEST_CELLS.filter(c => c.dark === 0 && c.m >= 150).length, 45, 'gate bar 1: 45 cells at >=150 m');
assert.equal(tallestMod.TALLEST_CELLS.filter(c => c.dark === 0 && c.m >= 200).length, 10, 'gate distribution: 10 cells at >=200 m');
const ovVol056 = top20Of(cellsMod.VOLUME_CELLS, c => c.v).filter(k => topMax056.has(k)).length;
const ovSto056 = top20Of(scellsMod.STOREYS_CELLS, c => c.s).filter(k => topMax056.has(k)).length;
assert.equal(ovVol056, 9, 'gate bar 2: top-20 overlap vs the volume portrait = 9 (<= 10)');
assert.equal(ovSto056, 0, 'gate bar 2: top-20 overlap vs the storeys portrait = 0 (<= 10)');
// Anchors: the field's tallest building is the top class and
// stands in an accumulation backwater (its cell's storeys
// sum is 9); both sibling peaks land mid-portrait here —
// EXP-039's volume peak cell (Otemachi) is class 3 by max,
// EXP-050's storeys peak cell (Ginza) only class 2.
const peak056 = tallestMod.TALLEST_CELLS.reduce((a, b) => (b.m > a.m ? b : a));
assert.equal(peak056.m, 235.2, 'the field peak cell carries the 235.2 m building');
assert.equal(tl056.storeysClassOf(peak056.m, cfg056.thresholds), 4, 'field peak = top class');
assert.equal(meta056.tallestCell.heightM, 235.2);
const peakSto056 = scellsMod.STOREYS_CELLS[tallestMod.TALLEST_CELLS.indexOf(peak056)];
assert.equal(peakSto056.s, 9, 'the peak cell\'s storeys sum is 9 — invisible in the storeys portrait');
const volPeak056 = tallestMod.TALLEST_CELLS[cellsMod.VOLUME_CELLS.indexOf(tallest039)];
assert.equal(volPeak056.m, 191, 'the volume peak cell\'s tallest building is 191.0 m');
assert.equal(tl056.storeysClassOf(volPeak056.m, cfg056.thresholds), 3, 'the volume peak is class 3 by max — high, but not the top');
const ginza056 = tallestMod.TALLEST_CELLS[scellsMod.STOREYS_CELLS.indexOf(ginza050)];
assert.equal(ginza056.m, 91.5, 'the storeys peak cell\'s tallest building is 91.5 m');
assert.equal(tl056.storeysClassOf(ginza056.m, cfg056.thresholds), 2, 'the storeys peak is class 2 by max — the middle of this portrait');
// The shade ladder, forward-computed through the B1 display
// chain (night exposure x2.125, three's ACES approximation,
// linear->sRGB; displayed relative luminance of the encoded
// colour, top face): the form's ladder lands on its targets
// with every step >= 0.14, and the two darks sit where
// EXP-055's session 2 recorded them (coverage-dark 0.379
// between classes 0 and 1 by luminance, separated by hue;
// unrevealed 0.047).
const aces056 = x => Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
const srgb056 = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const lin056 = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const dispL056 = rgb => { const e = rgb.map(v => srgb056(aces056(v * 2.125))); return 0.2126 * lin056(e[0]) + 0.7152 * lin056(e[1]) + 0.0722 * lin056(e[2]); };
const diff056 = 0.5 + 0.5 * (0.7 / Math.hypot(-0.4, 0.7, 0.6));
const porc056 = [0.749, 0.788, 0.851], dark056 = [0.078, 0.110, 0.173];
const disp056 = cfg056.shades.map(s => dispL056(porc056.map(p => p * s * (0.75 + 0.45 * diff056))));
const targets056 = [0.20, 0.42, 0.60, 0.76, 0.90];
disp056.forEach((d, i) => assert.ok(Math.abs(d - targets056[i]) < 0.012, `class ${i} displays at ${targets056[i]} (got ${d.toFixed(3)})`));
for (let i = 1; i < 5; i++) assert.ok(disp056[i] - disp056[i - 1] >= 0.13, `displayed step ${i} >= 0.14 nominal (got ${(disp056[i] - disp056[i - 1]).toFixed(3)})`);
assert.ok(Math.abs(dispL056(dark056.map(d => d * (0.7 + 0.5 * diff056))) - 0.379) < 0.01, 'coverage-dark displays at 0.379 (the recorded B1-chain value)');
assert.ok(Math.abs(dispL056(dark056.map(d => d * 0.2 * (0.7 + 0.5 * diff056))) - 0.047) < 0.01, 'unrevealed displays at 0.047 (the B1 calibration)');
// Framing under the calibrated projector (projCal, K = 1.25,
// EXP-054): the wide holds the whole field inside the margin
// discipline, and the registered positions of the peak, the
// cluster peak and the isolated spires (wide), the peak and
// the cluster peak (medium), plus the medium's contents.
const wide056 = exp056.performance.shots[0].camera;
const med056 = exp056.performance.shots[1].camera;
let worst056 = 0;
for (const c of tallestMod.TALLEST_CELLS) {
  for (const p of [c.c, ...c.ring]) {
    const lng = 139.7671 + (-p[0]) / (111320 * Math.cos(35.6812 * Math.PI / 180));
    const lat = 35.6812 + p[1] / 110540;
    const q = projCal(wide056, lng, lat);
    worst056 = Math.max(worst056, Math.abs(q.fx), Math.abs(q.fy));
  }
}
assert.ok(worst056 <= 0.80, `wide holds every cell centre + ring vertex inside the calibrated margin (got ${worst056.toFixed(3)})`);
assert.ok(worst056 > 0.74 && worst056 < 0.80, `wide worst is the registered 0.786 (the south-east rim vertex, got ${worst056.toFixed(3)})`);
const reg056 = (cam, lng, lat, fx, fy, name) => {
  const q = projCal(cam, lng, lat);
  assert.ok(Math.abs(q.fx - fx) < 0.03 && Math.abs(q.fy - fy) < 0.03, `${name} at (${fx >= 0 ? '+' : ''}${fx.toFixed(2)}, ${fy >= 0 ? '+' : ''}${fy.toFixed(2)}) (got ${q.fx.toFixed(3)} / ${q.fy.toFixed(3)})`);
};
reg056(wide056, 139.76858, 35.67882, -0.02, -0.06, 'the 235.2 m peak cell in the wide (frame centre)');
reg056(wide056, 139.76494, 35.68524, 0.03, 0.09, 'the Otemachi cluster peak (205.7 m) in the wide');
reg056(wide056, 139.77793, 35.66687, -0.09, -0.44, 'the Akashicho spire (211.6 m) in the wide');
reg056(wide056, 139.77682, 35.65973, -0.24, -0.59, 'the Kachidoki spire (203.5 m) in the wide');
reg056(wide056, 139.78315, 35.66447, -0.06, -0.60, 'the Tsukishima spire (185.7 m) in the wide');
reg056(wide056, 139.74074, 35.67342, -0.40, 0.21, 'the Nagatacho spire (199.4 m) in the wide');
reg056(med056, 139.76858, 35.67882, -0.05, -0.31, 'the 235.2 m peak cell in the medium');
reg056(med056, 139.76494, 35.68524, 0.20, 0.56, 'the Otemachi cluster peak (205.7 m) in the medium');
const medCounts056 = [0, 0, 0, 0, 0];
let medDark056 = 0;
for (const c of tallestMod.TALLEST_CELLS) {
  const lng = 139.7671 + (-c.c[0]) / (111320 * Math.cos(35.6812 * Math.PI / 180));
  const lat = 35.6812 + c.c[1] / 110540;
  const q = projCal(med056, lng, lat);
  if (Math.abs(q.fx) <= 1 && Math.abs(q.fy) <= 1) {
    if (c.dark === 1) medDark056++;
    else medCounts056[tl056.storeysClassOf(c.m, cfg056.thresholds)]++;
  }
}
assert.deepEqual(medCounts056, [78, 51, 35, 28, 8], 'medium contents per class (200 standing cells in frame, every class present)');
assert.equal(medCounts056[3] + medCounts056[4], 36, 'medium holds 36 of the 58 top-two-class cells');
assert.equal(medDark056, 6, 'medium holds 6 dark cells');
// Desc + viewer wiring: the subclass, the field branch, the
// max-semantics captions.
const tallestMeshSrc = read('src/tallestMapMesh.ts');
assert.ok(tallestMeshSrc.includes('extends StoreysMapDesc'), 'tallest desc parameterises EXP-050\'s desc');
assert.ok(tallestMeshSrc.includes('TALLEST_CELLS'), 'tallest desc draws the tallest cells');
assert.ok(tallestMeshSrc.includes('(cell as TallestCell).m'), 'the classed value is the cell max, not a sum');
assert.ok(viewer.includes('registerMesh("storeysMap", TallestMapDesc as any)'), 'viewer registers the Tallest desc under the shared mesh name for the tallest field');
assert.ok(viewer.includes('smCfg.field === "tallest"'), 'the tallest branch is the recipe flag');
assert.ok(viewer.includes('tallestMapMeta = TALLEST_META'), 'caption counts follow the tallest aggregation');
assert.ok(viewer.includes('storeysClassOf(cell.m, smCfg.thresholds)'), 'caption table is computed from the max aggregation with the shared classifier');
assert.ok(viewer.includes('最も高い棟は'), 'the top step names the field\'s tallest building');
assert.ok(viewer.includes('高さの記録がない'), 'caption counts the buildings with no height record');
assert.ok(viewer.includes('高さの記録のない'), 'caption names the no-record cells that never take colour');
console.log('PASS: EXP-056 tallest map (gate pinned from the baked module: 45 cells >=150 m, top-20 overlap 9 vs volume / 0 vs storeys; geometry identical to EXP-050 cell-for-cell; class design recomputed — the defined-max population\'s percentile thresholds, counts, cumulative rows; dark rule = no height record at all (20 cells); anchors pinned — the 235.2 m peak invisible in both accumulation portraits (storeys sum 9), the volume peak class 3 and the storeys peak class 2 by max; shade ladder forward-computed through the B1 chain to its displayed targets; shared clock published for exp056; framing under projCal: wide worst 0.786 <= 0.8 at 10,000 m, peak at frame centre, spires registered, medium contents pinned)');

// EXP-058 contract: the calendar ridge is opt-in
// (performance.calendarRidge), its day clock is the one pure
// implementation all three calendars share (stage.ts's
// calendarDayAt, published as calendarRidgeIndex /
// calendarRidgeElapsed), the standing rule and the per-class
// factors are stage.ts's pure functions
// (calendarRidgeClassStands / calendarRidgeFactorsAt), and
// the field is EXP-039's baked module (src/volumeCells.ts —
// the same 1,173 cells, the same real prism heights, the
// same coverage dark rule), classified by EXP-041's
// thresholds under stage.ts's volumeClassOf. The pre-check
// (queue-4 P6) is pinned from the module: as specified （雅 =
// classes 4+5) the standing-volume ratio was 1.246x — FAIL
// against the 2x bar; the director's re-cut （雅 = the top
// class alone) stands 25 cells / 33,484,662 m3 against 粋's
// 1,023 cells / 217,870,794 m3 — 6.51x, PASS.
const tl058 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, calendarDayAt, calendarRidgeFactorsAt, calendarRidgeClassStands, volumeClassOf, RECIPES});');
const exp058 = performances.find(r => r.id === 'exp058-calendar-ridge');
assert.ok(exp058, 'exp058-calendar-ridge performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp058.performance.calendarRidge)), { dayCount: 31, transitionSec: 0.35, volThresholds: [1535.46, 15785.67, 159963.93, 937121.72] }, 'calendar ridge config = EXP-058.md design (EXP-040 day count, 0.35 s re-composition, EXP-041 thresholds verbatim)');
assert.equal(exp058.place, 'tokyo', 'the piece stands on the Tokyo Station place');
assert.equal(exp058.time, 'night');
assert.equal(exp058.performance.voidGround, true, 'exp058 stands in the void');
assert.equal(exp058.performance.calendar, undefined, 'EXP-040 building-calendar flag is not set — its state stays its alone');
assert.equal(exp058.performance.volumeRidge, undefined, 'the flip clock is not EXP-039\'s — the calendar drives the factors');
assert.equal(exp058.performance.usageRidge, undefined, 'not the usage ridge');
assert.equal(exp058.performance.storeysMap, undefined, 'not the flat map');
// The flag is this recipe's alone.
for (const r of tl058.RECIPES) {
  if (r.id === 'exp058-calendar-ridge') continue;
  assert.equal(r.performance?.calendarRidge, undefined, `${r.id} must not set calendarRidge`);
}
// Framing (EXP-058.md): the ridge form's grammar — wide ->
// medium -> wide, 8 s each. The medium is EXP-039's verbatim
// (the Otemachi midpoint); the wide keeps EXP-039's target /
// heading, re-solved in session 2 to pitch -33 at 8,600 m
// (oblique, so the prisms' sides read at the wide — CHECK 1's
// deciding item). cameraOverride IS the wide.
assert.deepEqual(JSON.parse(JSON.stringify(exp058.cameraOverride)), { lng: 139.7671, lat: 35.6812, distance: 8600, heading: 315, pitch: -33 }, 'cameraOverride = the session-2 oblique wide on the Tokyo anchor (8,600 m / -33 deg)');
assert.deepEqual(JSON.parse(JSON.stringify(exp058.performance.shots[0].camera)), JSON.parse(JSON.stringify(exp058.cameraOverride)), 'wide shot = cameraOverride');
assert.deepEqual(JSON.parse(JSON.stringify(exp058.performance.shots[2].camera)), JSON.parse(JSON.stringify(exp058.cameraOverride)), 'return shot = the wide');
assert.deepEqual(JSON.parse(JSON.stringify(exp058.performance.shots[1].camera)), { lng: 139.76742, lat: 35.68416, distance: 1700, heading: 315, pitch: -48 }, 'medium = EXP-039\'s verbatim (the Otemachi midpoint)');
assert.deepEqual(JSON.parse(JSON.stringify(exp058.performance.shots.map(s => s.durationSec))), [8, 8, 8], 'three 8 s shots = the 24 s loop');
// Day clock publication: the month plays in order through
// stageFrame and wraps at the seam; control recipes expose
// no calendar-ridge state.
const daySec058 = 24 / 31;
for (let k = 0; k < 31; k++) assert.equal(tl058.stageFrame(exp058, k * daySec058 + 0.1).calendarRidgeIndex, k, `stage day ${k}`);
assert.equal(tl058.stageFrame(exp058, 24).calendarRidgeIndex, 0, 'loop wrap returns to Oct 1');
assert.equal(tl058.stageFrame(exp058, 23.9).calendarRidgeIndex, 30, 'the last day runs to the seam');
assert.ok(Math.abs(tl058.stageFrame(exp058, 2 * daySec058 + 0.1).calendarRidgeElapsed - 0.1) < 1e-6, 'day elapsed is published');
assert.equal(tl058.stageFrame(exp039, 5).calendarRidgeIndex, undefined, 'control recipe exposes no calendar-ridge index');
assert.equal(tl058.stageFrame(exp058, 5).calendarIndex, undefined, 'exp058 does not publish EXP-040 state');
// The standing rule (stage.ts's calendarRidgeClassStands):
// iki stands every class, miyabi the top class alone, every
// other kind nothing.
for (let c = 0; c < 5; c++) assert.equal(tl058.calendarRidgeClassStands('iki', c, 5), true, `iki stands class ${c}`);
assert.deepEqual([0, 1, 2, 3, 4].map(c => tl058.calendarRidgeClassStands('miyabi', c, 5)), [false, false, false, false, true], 'miyabi stands the top class alone');
for (const kind of ['other', 'nobori', '']) for (let c = 0; c < 5; c++) assert.equal(tl058.calendarRidgeClassStands(kind, c, 5), false, `${kind} stands nothing`);
// The factors law: at a day's start the factors are the
// PREVIOUS day's targets; by transitionSec they are today's;
// a class standing on both days never moves; no previous day
// yields today's targets at once.
const f058 = (prev, kind, e) => tl058.calendarRidgeFactorsAt(prev, kind, e, 0.35, 5);
const near058 = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
assert.ok(near058(f058('other', 'iki', 0), [0, 0, 0, 0, 0]), 'rise starts from the flat day');
assert.ok(near058(f058('other', 'iki', 0.35), [1, 1, 1, 1, 1]), 'rise completes at transitionSec');
assert.ok(near058(f058('other', 'iki', 0.175), [0.5, 0.5, 0.5, 0.5, 0.5]), 'mid-transition is the smoothstep midpoint');
assert.ok(near058(f058('iki', 'miyabi', 0.175), [0.5, 0.5, 0.5, 0.5, 1]), 'the crown never moves between iki and miyabi');
assert.ok(near058(f058('iki', 'miyabi', 0.35), [0, 0, 0, 0, 1]), 'miyabi settled: the top class alone');
assert.ok(near058(f058('miyabi', 'other', 0), [0, 0, 0, 0, 1]), 'the crown starts standing on the last miyabi day');
assert.ok(near058(f058('miyabi', 'other', 0.35), [0, 0, 0, 0, 0]), 'a dark day settles to nothing standing');
assert.ok(near058(f058('iki', 'iki', 0.1), [1, 1, 1, 1, 1]), 'inside an iki run nothing moves');
assert.ok(near058(f058(undefined, 'iki', 0), [1, 1, 1, 1, 1]), 'no previous day = today\'s targets at once');
// The class table, recomputed from the baked module with
// the shared classifier: the pre-check's numbers, exactly.
const cfg058 = exp058.performance.calendarRidge;
const classCounts058 = [0, 0, 0, 0, 0];
const classVols058 = [0, 0, 0, 0, 0];
let dark058 = 0, darkTop058 = 0, noVol058 = 0;
for (const c of cellsMod.VOLUME_CELLS) {
  const k = tl058.volumeClassOf(c.v, cfg058.volThresholds);
  if (c.v > 0) assert.ok(k >= 0 && k <= 4, 'every cell with a positive volume has a class');
  else { assert.equal(k, -1, 'a cell with no volume has no class — it can never stand'); noVol058++; assert.equal(c.dark, 1, 'a no-volume cell is coverage-dark'); }
  if (c.dark === 1) { dark058++; if (k === 4) darkTop058++; continue; }
  classCounts058[k]++;
  classVols058[k] += c.v;
}
assert.deepEqual(classCounts058, [40, 39, 422, 497, 25], 'standing class counts = the pre-check measurement');
assert.equal(dark058, 150, 'the coverage-dark cells');
assert.equal(noVol058, 48, '48 cells record no volume at all (the pre-check accounting — all of them dark)');
assert.equal(darkTop058, 8, 'eight dark cells would be top class by volume — the dark pin outranks the calendar (EXP-058.md)');
const ikiVol058 = classVols058.reduce((a, b) => a + b, 0);
assert.equal(ikiVol058, 217870794, 'iki standing volume = the pre-check');
assert.equal(classVols058[4], 33484662, 'miyabi (top class alone) standing volume = the re-cut');
assert.ok(Math.abs(ikiVol058 / classVols058[4] - 6.5066) < 0.001, 'the re-cut ratio is 6.51x (the as-specified upper band was 1.246x — both recorded in EXP-058.md)');
assert.equal(classCounts058.reduce((a, b) => a + b, 0), 1023, 'the standing field');
// The month's day types from the baked table (EXP-040's
// module, evaluated in its own block above): the caption's
// standing summary.
assert.equal(table040.filter(r => r.kind === 'other' && r.name === '幟').length, 9, 'nine nobori days');
assert.equal(table040.filter(r => r.kind === 'other' && r.name !== '幟').length, 4, 'four special days');
// Framing under the calibrated projector (projCal, K = 1.25,
// EXP-054): the wide holds the whole field inside the
// margin discipline, the peak and the palace void sit at
// their registered positions, and the medium's contents are
// pinned (the silhouette's detail read).
const wide058 = exp058.performance.shots[0].camera;
const med058 = exp058.performance.shots[1].camera;
const toLngLat058 = (p) => [139.7671 + (-p[0]) / (111320 * Math.cos(35.6812 * Math.PI / 180)), 35.6812 + p[1] / 110540];
let worst058 = 0;
for (const c of cellsMod.VOLUME_CELLS) {
  for (const p of [c.c, ...c.ring]) {
    const [lng, lat] = toLngLat058(p);
    const q = projCal(wide058, lng, lat);
    worst058 = Math.max(worst058, Math.abs(q.fx), Math.abs(q.fy));
  }
}
assert.ok(worst058 <= 0.80, `wide holds every cell centre + ring vertex inside the calibrated margin (got ${worst058.toFixed(3)})`);
assert.ok(worst058 > 0.74 && worst058 < 0.80, `wide worst is the registered 0.781 (the south-east rim vertex, session-2 framing, got ${worst058.toFixed(3)})`);
const peak058 = cellsMod.VOLUME_CELLS.reduce((a, b) => (b.h > a.h ? b : a));
assert.equal(peak058.h, 219.6, 'the field peak is the Otemachi cell');
// A z-aware twin of projCal (the EXP-059 block's device) for
// the prism top: session 2's legibility claim is the peak's
// projected relief at the wide, so base AND top are pinned.
const projCal058z = (cam, lng, lat, z) => {
  const kx = 111320 * Math.cos(35.6812 * Math.PI / 180);
  const tx = (cam.lng - 139.7671) * kx, ty = (cam.lat - 35.6812) * 110540;
  const px = (lng - 139.7671) * kx, py = (lat - 35.6812) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: px - E.x, y: py - E.y, z: z - E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return { fx: 99, fy: 99 };
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
{
  const [lng, lat] = toLngLat058(peak058.c);
  const q = projCal(wide058, lng, lat);
  assert.ok(Math.abs(q.fx - 0.11) < 0.03 && Math.abs(q.fy - 0.08) < 0.03, `peak cell base at (+0.11, +0.08) in the wide (got ${q.fx.toFixed(3)} / ${q.fy.toFixed(3)})`);
  const qt = projCal058z(wide058, lng, lat, peak058.h);
  assert.ok(Math.abs(qt.fx - 0.11) < 0.03 && Math.abs(qt.fy - 0.14) < 0.03, `peak cell top at (+0.11, +0.14) in the wide (got ${qt.fx.toFixed(3)} / ${qt.fy.toFixed(3)})`);
  assert.ok(qt.fy - q.fy > 0.055, `the peak's projected relief at the wide is 0.064 of the half-frame (session 1: 0.048 — the session-2 obliqueness gain, got ${(qt.fy - q.fy).toFixed(3)})`);
  const qm = projCal(med058, lng, lat);
  assert.ok(Math.abs(qm.fx - 0.26) < 0.03 && Math.abs(qm.fy - 0.26) < 0.03, `peak cell base at (+0.26, +0.26) in the medium (got ${qm.fx.toFixed(3)} / ${qm.fy.toFixed(3)})`);
}
{
  const q = projCal(wide058, 139.7528, 35.6850);
  assert.ok(Math.abs(q.fx - -0.12) < 0.03 && Math.abs(q.fy - 0.21) < 0.03, `the palace void centre sits west/upper-left in the wide (got ${q.fx.toFixed(3)} / ${q.fy.toFixed(3)})`);
}
const medCounts058 = [0, 0, 0, 0, 0];
let medDark058 = 0;
for (const c of cellsMod.VOLUME_CELLS) {
  const [lng, lat] = toLngLat058(c.c);
  const q = projCal(med058, lng, lat);
  if (Math.abs(q.fx) <= 1 && Math.abs(q.fy) <= 1) {
    if (c.dark === 1) medDark058++;
    else medCounts058[tl058.volumeClassOf(c.v, cfg058.volThresholds)]++;
  }
}
assert.deepEqual(medCounts058, [6, 0, 45, 73, 13], 'medium contents per class (137 standing cells in frame, 13 of the 25 crown cells)');
assert.equal(medDark058, 49, 'medium holds 49 dark cells');
// Desc + viewer wiring: the subclass, the per-class shader,
// the tick's drive and the honest captions.
const calRidgeMeshSrc = read('src/calendarRidgeMesh.ts');
assert.ok(calRidgeMeshSrc.includes('extends VolumeRidgeDesc'), 'calendar desc parameterises EXP-039\'s desc');
assert.ok(calRidgeMeshSrc.includes('attribute float aClass'), 'the class rides its own attribute');
assert.ok(calRidgeMeshSrc.includes('uniform float uClassFactors[5]'), 'the factors are a per-class uniform array');
assert.ok(calRidgeMeshSrc.includes('setClassFactors(factors: number[])'), 'the desc exposes the factor driver');
assert.ok(calRidgeMeshSrc.includes('aData.z > 0.5 ? uTileHeight : full'), 'the dark pin precedes the class factor in the shader');
assert.ok(calRidgeMeshSrc.includes('config.calendarRidge?.thresholds'), 'the desc reads the recipe thresholds from config');
assert.ok(viewer.includes('registerMesh("calendarRidge", CalendarRidgeDesc as any)'), 'viewer registers the calendar desc');
assert.ok(viewer.includes('calendarRidgeMesh.ref.setClassFactors(factors058)'), 'tick drives the factors from the published state');
assert.ok(viewer.includes('calendarRidgeMesh.ref.setExtrude(1)'), 'tick drives the global extrusion to 1 (the factors alone decide)');
assert.ok(viewer.includes('calendarRidgeFactorsAt(prev058?.kind'), 'tick resolves the factors against the wrapped previous day');
assert.ok(viewer.includes('全5クラスが立つ'), 'iki caption states what stands');
assert.ok(viewer.includes('最上級だけが立つ'), 'miyabi caption states the re-cut');
assert.ok(viewer.includes('稜線は消える'), 'dark-day caption says the ridge is gone and names the real lighting');
console.log('PASS: EXP-058 calendar ridge (pre-check pinned from the baked module: as-specified ratio 1.246x FAIL, re-cut top-class-alone 6.51x — 25 cells / 33,484,662 m3 vs iki 1,023 cells / 217,870,794 m3; class counts 40/39/422/497/25; eight top-class dark cells pinned down by the coverage rule; day clock shared with EXP-040/045 and published only for exp058; factors law pinned — previous-day targets at the boundary, smoothstep re-composition over 0.35 s, the crown unmoving between iki and miyabi; framing under projCal: wide worst 0.781 <= 0.8 at 8,600 m / pitch -33 (session 2 oblique wide; peak relief 0.064 of the half-frame, up from 0.048), peak and palace void registered, medium = EXP-039 verbatim with contents pinned)');

// EXP-059 contract: 『重なる円盤』 — the radius gate's
// intersection (queue 4 P5). Opt-in performance.lensRidge:
// EXP-039's prism field stands only inside the overlap of
// TWO 800 m discs, one per walker, each walker travelling
// its own gate route (stage.ts's lensGateCentersAt —
// gateCameraAt + cameraGroundPoint per route, EXP-052's
// decoupling doubled). The gate factor is the MINIMUM of
// the two walkers' factors (stage.ts's lensGateFactorAt;
// the desc's vertex shader evaluates the same law per cell
// from two centre uniforms). The pairing is P1b, the
// route-measurement gate's passing design
// (~/workspace/.tmp/exp059/gate.py): both walkers phased at
// C (Marunouchi) — W1 C -> A -> B -> C, W2 the
// counter-rotation C -> B -> A -> C. The expectations below
// REPRODUCE the gate through the shipped stageFrame + the
// baked cells + the shipped lens law: 83 full cells at the
// opening coincidence with the field's 219.6 m peak at
// factor exactly 1, a maximum of 85 full cells at
// t = 11.98 s (peak 137.8 m), two empty stretches of
// 6.84 s. The phase clock (stage.ts's lensPhaseAt) is
// pinned against the same recomputed profile. Framing is
// EXP-052 session 2's parked wide verbatim; the meeting
// positions are registered under the calibrated projector
// (projCal, K = 1.25, the EXP-054 block's projector).
const tl059 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, lensGateFactorAt, lensGateCentersAt, lensPhaseAt, radiusGateFactor, RECIPES, PLACES});');
const exp059 = performances.find(r => r.id === 'exp059-lens');
assert.ok(exp059, 'exp059-lens performance exists');
assert.equal(exp059.experiment, 'EXP-059', 'piece belongs to EXP-059');
assert.ok(exp059.title.includes('重なる円盤'), 'title names the piece');
assert.ok(exp059.title.includes('重なる所だけ立つ'), 'title states the intersection rule');
const keyA059 = { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 };
const keyB059 = { lng: 139.74518, lat: 35.68986, distance: 1500, heading: 315, pitch: -50 };
const keyC059 = { lng: 139.76489, lat: 35.68945, distance: 1500, heading: 315, pitch: -50 };
assert.deepEqual(JSON.parse(JSON.stringify(exp059.performance.lensRidge)), { radiusM: 800, bandM: 100, gateRoutes: [{ start: keyC059, shots: [{ camera: keyA059, durationSec: 8, ease: 'inout' }, { camera: keyB059, durationSec: 8, ease: 'inout' }, { camera: keyC059, durationSec: 8, ease: 'inout' }] }, { start: keyC059, shots: [{ camera: keyB059, durationSec: 8, ease: 'inout' }, { camera: keyA059, durationSec: 8, ease: 'inout' }, { camera: keyC059, durationSec: 8, ease: 'inout' }] }] }, 'lens config = the gate P1b pairing (both walkers phased at C; W1 C->A->B->C, W2 C->B->A->C; EXP-052 keyframes verbatim)');
assert.equal(exp059.performance.voidGround, true, 'exp059 stands in the void');
assert.equal(exp059.performance.clouds, 'off', 'exp059 draws no volumetric clouds');
assert.equal(exp059.time, 'night', 'exp059 uses the night grade');
assert.equal(exp059.performance.radiusRidge, undefined, 'exp059 is not the single-gate radius ridge (that is EXP-052)');
assert.equal(exp059.performance.volumeRidge, undefined, 'exp059 is not the volume ridge');
assert.equal(exp059.performance.calendarRidge, undefined, 'exp059 is not the calendar ridge');
for (const r of tl059.RECIPES) {
  if (r.id === 'exp059-lens') continue;
  assert.equal(r.performance?.lensRidge, undefined, `${r.id} must not set lensRidge`);
}
// Framing: EXP-052 session 2's parked wide VERBATIM —
// cameraOverride and every shot the same keyframe (EXP-039's
// wide), so the picture never moves and the seam is static;
// both gate routes tile the same 24 s.
const wide059 = { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 };
assert.deepEqual(JSON.parse(JSON.stringify(exp059.cameraOverride)), wide059, 'cameraOverride = EXP-039/052 wide keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp059.cameraOverride)), JSON.parse(JSON.stringify(exp052.cameraOverride)), 'the wide is EXP-052 cameraOverride verbatim');
assert.deepEqual(JSON.parse(JSON.stringify(exp059.performance.shots.map(s => s.camera))), [wide059, wide059, wide059], 'every shot is the wide keyframe (the camera is parked)');
assert.deepEqual(JSON.parse(JSON.stringify(exp059.performance.shots.map(s => s.durationSec))), [8, 8, 8], 'three 8 s shots');
for (const route of exp059.performance.lensRidge.gateRoutes) {
  assert.equal(route.shots.reduce((s, x) => s + x.durationSec, 0), 24, 'each gate route tiles the 24 s loop');
}
for (const t of [0, 4, 8, 12, 16, 20, 23.9]) {
  assert.deepEqual(JSON.parse(JSON.stringify(tl059.stageFrame(exp059, t).camera)), { ...wide059, roll: 0 }, `t=${t}: the visible camera never leaves the wide`);
}
// The lens law: the minimum of the two single-gate factors,
// pinned across the band edges of both gates.
const lf059 = tl059.lensGateFactorAt;
assert.equal(lf059(0, 0, 800, 100), 1, 'lens: both centres on the cell — full height');
assert.equal(lf059(700, 700, 800, 100), 1, 'lens: full at both rims (R - band)');
assert.equal(lf059(700, 900, 800, 100), 0, 'lens: outside either disc — flat');
assert.equal(lf059(900, 700, 800, 100), 0, 'lens: outside either disc — flat (symmetric)');
assert.equal(lf059(800, 0, 800, 100), 0.5, 'lens: half at one rim, full at the other — the min rules');
assert.ok(Math.abs(lf059(750, 850, 800, 100) - 0.15625) < 1e-12, 'lens: the weaker gate decides inside the band');
assert.equal(lf059(Number.NaN, 0, 800, 100), 0, 'lens: a non-finite distance is never inside');
for (const [d1, d2] of [[0, 500], [650, 750], [800, 800], [1000, 300], [720, 880]]) {
  assert.equal(lf059(d1, d2, 800, 100), Math.min(tl059.radiusGateFactor(d1, 800, 100), tl059.radiusGateFactor(d2, 800, 100)), `lens factor is the min of the two gate factors at ${d1}/${d2}`);
}
// Publication: lensCenters / lensPhase only for exp059 (and
// NO rrCenter — the single-gate publication stays EXP-052's
// alone). The centres land on the gate's ground points: both
// walkers coincide at C at the seam; at t=8 W1 is at A and
// W2 at B; at t=16 they have swapped (the counter-rotation).
for (const r of tl059.RECIPES) {
  if (!r.performance) continue;
  const f = tl059.stageFrame(r, 3.7);
  if (r.id === 'exp059-lens') {
    assert.ok(f.lensCenters !== undefined && f.lensPhase !== undefined, 'exp059 publishes lensCenters + lensPhase');
    assert.equal(f.rrCenter, undefined, 'exp059 does not publish rrCenter');
  } else {
    assert.equal(f.lensCenters, undefined, `${r.id} must not publish lensCenters`);
    assert.equal(f.lensPhase, undefined, `${r.id} must not publish lensPhase`);
  }
}
const near059 = (p, lng, lat, tol) => Math.abs(p.lng - lng) < tol && Math.abs(p.lat - lat) < tol;
const centers059 = t => tl059.stageFrame(exp059, t).lensCenters;
assert.ok(near059(centers059(0)[0], 139.77243, 35.68328, 1e-4) && near059(centers059(0)[1], 139.77243, 35.68328, 1e-4), 't=0: both walkers coincide at the C ground point (Marunouchi)');
assert.ok(near059(centers059(8)[0], 139.77906, 35.66933, 1e-4), 't=8: walker 1 is at the A ground point (Tsukiji)');
assert.ok(near059(centers059(8)[1], 139.75272, 35.68369, 1e-4), 't=8: walker 2 is at the B ground point (the palace)');
assert.ok(near059(centers059(16)[0], 139.75272, 35.68369, 1e-4), 't=16: walker 1 is at B');
assert.ok(near059(centers059(16)[1], 139.77906, 35.66933, 1e-4), 't=16: walker 2 is at A (the swap — the counter-rotation is real)');
assert.ok(near059(centers059(24)[0], 139.77243, 35.68328, 1e-4) && near059(centers059(24)[1], 139.77243, 35.68328, 1e-4), 't=24: the coincidence closes at the seam');
// The lens profile, recomputed through the shipped
// stageFrame + the baked cells + the shipped lens law at
// the gate's own sampling (dt = 0.02) — the gate's numbers
// reproduced, not re-estimated: the opening coincidence
// holds 83 full cells including the field's peak at factor
// exactly 1; the maximum is 85 cells at t = 11.98 with the
// 137.8 m lens peak; the lens is empty on [3.90, 10.72]
// and [13.28, 20.10] (two stretches of 6.84 s).
const meta059 = cellsMod.VOLUME_RIDGE_META;
const kx059 = 111320 * Math.cos(meta059.anchor.lat * Math.PI / 180);
const toLocal059 = p => ({ x: -(p.lng - meta059.anchor.lng) * kx059, z: (p.lat - meta059.anchor.lat) * 110540 });
const lensAt059 = t => {
  const cs = centers059(t).map(toLocal059);
  let full = 0, peak = 0, peakCell = null;
  for (const c of cellsMod.VOLUME_CELLS) {
    if (c.dark) continue;
    const g = lf059(Math.hypot(c.c[0] - cs[0].x, c.c[1] - cs[0].z), Math.hypot(c.c[0] - cs[1].x, c.c[1] - cs[1].z), 800, 100);
    if (g >= 1) { full++; if (c.h > peak) { peak = c.h; peakCell = c; } }
  }
  return { full, peak, peakCell };
};
const open059 = lensAt059(0);
assert.equal(open059.full, 83, 't=0 (the C coincidence): 83 full-height lens cells');
assert.ok(Math.abs(open059.peak - 219.6) < 0.05, `t=0: the lens peak is the field peak 219.6 m (got ${open059.peak.toFixed(1)})`);
const peakCell059 = cellsMod.VOLUME_CELLS.reduce((a, c) => (c.h > a.h ? c : a));
assert.equal(open059.peakCell, peakCell059, 't=0: the tallest lens cell IS the field peak cell (Otemachi)');
{
  const cs = centers059(0).map(toLocal059);
  const dPeak = [Math.hypot(peakCell059.c[0] - cs[0].x, peakCell059.c[1] - cs[0].z), Math.hypot(peakCell059.c[0] - cs[1].x, peakCell059.c[1] - cs[1].z)];
  assert.equal(lf059(dPeak[0], dPeak[1], 800, 100), 1, 't=0: the peak stands at lens factor exactly 1.0');
}
const curve059 = [];
for (let i = 0; i < 1200; i++) curve059.push([i * 0.02, lensAt059(i * 0.02).full]);
const maxFull059 = Math.max(...curve059.map(([, n]) => n));
const maxAt059 = curve059.find(([, n]) => n === maxFull059)[0];
assert.equal(maxFull059, 85, 'the lens maximum is 85 full cells');
assert.ok(Math.abs(maxAt059 - 11.98) < 0.03, `the maximum is at t = 11.98 s (got ${maxAt059.toFixed(2)})`);
assert.ok(Math.abs(lensAt059(11.98).peak - 137.8) < 0.05, 'at the maximum the tallest lens cell is 137.8 m');
const runs059 = pred => { const out = []; let s = null, e = null; for (const [t, n] of curve059) { if (pred(n)) { if (s === null) s = t; e = t; } else if (s !== null) { out.push([s, e]); s = null; } } if (s !== null) out.push([s, e]); return out; };
const emptyRuns059 = runs059(n => n === 0);
assert.equal(emptyRuns059.length, 2, 'the lens dies exactly twice per loop');
assert.ok(Math.abs(emptyRuns059[0][0] - 3.9) < 0.03 && Math.abs(emptyRuns059[0][1] - 10.72) < 0.03, `first death [3.90, 10.72] (got [${emptyRuns059[0][0].toFixed(2)}, ${emptyRuns059[0][1].toFixed(2)}])`);
assert.ok(Math.abs(emptyRuns059[1][0] - 13.28) < 0.03 && Math.abs(emptyRuns059[1][1] - 20.1) < 0.03, `second death [13.28, 20.10] (got [${emptyRuns059[1][0].toFixed(2)}, ${emptyRuns059[1][1].toFixed(2)}])`);
const longestEmpty059 = Math.max(...emptyRuns059.map(([a, b]) => b - a + 0.02));
const totalEmpty059 = emptyRuns059.reduce((s, [a, b]) => s + (b - a + 0.02), 0);
assert.ok(longestEmpty059 >= 6.8 && longestEmpty059 <= 6.9, `longest empty stretch 6.84 s (got ${longestEmpty059.toFixed(2)})`);
assert.ok(totalEmpty059 >= 13.6 && totalEmpty059 <= 13.75, `total empty 13.68 s of the 24 s loop (got ${totalEmpty059.toFixed(2)})`);
assert.equal(lensAt059(8).full, 0, 't=8: the lens is empty (walkers at opposite ends of the route)');
assert.equal(lensAt059(16).full, 0, 't=16: the lens is empty (the swapped ends)');
// The phase clock agrees with the recomputed profile: the
// phases turn at the measured zero-crossings, and at the
// sampled moments the phase's claim (overlap / empty)
// matches the shipped lens count.
const phase059 = t => tl059.stageFrame(exp059, t).lensPhase;
assert.equal(phase059(0), 0, 'phase 0 opens the loop (the C coincidence)');
assert.equal(phase059(3.89), 0, 'phase 0 holds to the first death edge');
assert.equal(phase059(3.9), 1, 'phase 1 from the measured death (3.90 s)');
assert.equal(phase059(10.73), 1, 'phase 1 holds through the empty stretch');
assert.equal(phase059(10.74), 2, 'phase 2 from the measured rebirth (10.74 s)');
assert.equal(phase059(13.27), 2, 'phase 2 holds to the second death');
assert.equal(phase059(13.28), 3, 'phase 3 from the second death (13.28 s)');
assert.equal(phase059(20.11), 3, 'phase 3 holds through the second empty stretch');
assert.equal(phase059(20.12), 4, 'phase 4 from the measured return (20.12 s)');
assert.equal(phase059(23.99), 4, 'phase 4 holds to the seam');
assert.equal(phase059(24), 0, 'the seam wraps to phase 0 (the same C meeting)');
for (const [t, expectEmpty] of [[0, false], [2, false], [5, true], [7, true], [11.98, false], [12.5, false], [16, true], [18, true], [22, false]]) {
  const isEmpty = lensAt059(t).full === 0;
  assert.equal(isEmpty, expectEmpty, `t=${t}: lens ${expectEmpty ? 'empty' : 'alive'} in the recomputed profile`);
  assert.equal([1, 3].includes(phase059(t)), expectEmpty, `t=${t}: the published phase agrees (${expectEmpty ? 'empty' : 'overlap'})`);
}
// Framing under the calibrated projector (projCal from the
// EXP-054 block, K = 1.25, ground points; a local z-aware
// variant for the prism tops): both meetings are central —
// every registered meeting point sits at |f_cal| <= 0.2,
// far inside the 0.8 design margin. The whole field's
// extent at this wide is the registered caveat: worst
// |f_cal| = 1.126 at the SE rim (the same value EXP-056
// registered for this field at 7,600 m — the calibrated
// envelope is conservative at wide range, and EXP-052's
// real-Chrome CHECK 2 read the whole field at this wide;
// the lens events are nowhere near the rim).
const projCal059 = (cam, e, n, z) => {
  const tx = (cam.lng - 139.7671) * kx059, ty = (cam.lat - 35.6812) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: e - E.x, y: n - E.y, z: z - E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return null;
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
const cam059 = tl059.stageFrame(exp059, 0).camera;
const nearF059 = (q, fx, fy, tol, label) => { assert.ok(q !== null && Math.abs(q.fx - fx) < tol && Math.abs(q.fy - fy) < tol, `${label} at (${fx.toFixed(2)}, ${fy.toFixed(2)}) (got ${q ? q.fx.toFixed(3) + ', ' + q.fy.toFixed(3) : 'null'})`); };
const centroid059 = t => {
  const cs = centers059(t).map(toLocal059);
  let n = 0, se = 0, sn = 0;
  for (const c of cellsMod.VOLUME_CELLS) {
    if (c.dark) continue;
    if (lf059(Math.hypot(c.c[0] - cs[0].x, c.c[1] - cs[0].z), Math.hypot(c.c[0] - cs[1].x, c.c[1] - cs[1].z), 800, 100) >= 1) { n++; se += -c.c[0]; sn += c.c[1]; }
  }
  return { e: se / n, n: sn / n, count: n };
};
const cen0 = centroid059(0);
nearF059(projCal059(cam059, cen0.e, cen0.n, 0), 0.141, -0.073, 0.02, 'opening lens centroid');
nearF059(projCal059(cam059, -peakCell059.c[0], peakCell059.c[1], 0), 0.120, 0.114, 0.02, 'opening peak base');
nearF059(projCal059(cam059, -peakCell059.c[0], peakCell059.c[1], peakCell059.h), 0.123, 0.177, 0.02, 'opening peak top');
const mid059 = lensAt059(11.98);
const cen12 = centroid059(11.98);
nearF059(projCal059(cam059, cen12.e, cen12.n, 0), -0.127, -0.110, 0.02, 'crossing lens centroid');
nearF059(projCal059(cam059, -mid059.peakCell.c[0], mid059.peakCell.c[1], 0), -0.058, 0.066, 0.02, 'crossing peak base');
nearF059(projCal059(cam059, -mid059.peakCell.c[0], mid059.peakCell.c[1], mid059.peakCell.h), -0.058, 0.105, 0.02, 'crossing peak top');
for (const q of [projCal059(cam059, cen0.e, cen0.n, 0), projCal059(cam059, cen12.e, cen12.n, 0), projCal059(cam059, -peakCell059.c[0], peakCell059.c[1], peakCell059.h), projCal059(cam059, -mid059.peakCell.c[0], mid059.peakCell.c[1], mid059.peakCell.h)]) {
  assert.ok(Math.max(Math.abs(q.fx), Math.abs(q.fy)) <= 0.2, 'every registered meeting point sits at |f_cal| <= 0.2 (central, far inside the 0.8 margin)');
}
let worst059 = 0;
for (const c of cellsMod.VOLUME_CELLS) {
  for (const [x, z] of [...c.ring, c.c]) {
    const q = projCal059(cam059, -x, z, 0);
    if (q) worst059 = Math.max(worst059, Math.abs(q.fx), Math.abs(q.fy));
  }
}
assert.ok(Math.abs(worst059 - 1.126) < 0.01, `whole-field worst |f_cal| at the wide is the registered 1.126 SE-rim caveat (got ${worst059.toFixed(3)})`);
// Desc + viewer wiring: the two-centre subclass, the min
// law and the dark pin's precedence in the shader source,
// the outside dimming (the departure from EXP-052), the
// opt-in registration placed at the anchor, no tilesets,
// the two-centre drive, the narrated caption. The base
// descs are untouched: EXP-052's shader has no second
// centre, EXP-039's none of either.
const lensMeshSrc = read('src/lensRidgeMesh.ts');
assert.ok(lensMeshSrc.includes('extends RadiusRidgeDesc'), 'lens desc parameterises EXP-052\'s desc');
assert.ok(lensMeshSrc.includes('uniform vec2 uGateCenter2;'), 'the second walker is a shader uniform');
assert.ok(lensMeshSrc.includes('float gate = min(g1, g2);'), 'the shader takes the minimum of the two gate factors');
assert.ok(lensMeshSrc.includes('aData.z > 0.5 ? uTileHeight : full'), 'the shader keeps the dark pin');
assert.ok(lensMeshSrc.indexOf('aData.z > 0.5 ? uTileHeight : full') < lensMeshSrc.indexOf('uExtrude * gate'), 'dark precedence: the pin is applied before the gate multiplies');
assert.ok(lensMeshSrc.includes('OUTSIDE_DIM = 0.07'), 'the outside dimming floor is the recorded 0.07');
assert.ok(lensMeshSrc.includes('mix(${OUTSIDE_DIM}, 1.0, vGate)'), 'the fragment shader dims the outside by the cell\'s own lens factor');
assert.ok(lensMeshSrc.includes('setGateCenters(x1: number, z1: number, x2: number, z2: number)'), 'the desc exposes the two-centre driver');
assert.ok(radiusMeshSrc.includes('uGateCenter2') === false, 'EXP-052\'s desc is untouched by the second centre');
assert.ok(viewer.includes('recipe.performance?.lensRidge ? [] : recipe.performance?.calendarRidge ? []'), 'viewer draws no buildings for the lens ridge');
assert.ok(viewer.includes('registerMesh("lensRidge", LensRidgeDesc as any)'), 'viewer registers the lens desc');
assert.ok(viewer.includes('lensRidgeMesh.ref.setGateCenters(gx1, gz1, gx2, gz2)'), 'tick drives both gate centres from the published lensCenters');
assert.ok(viewer.includes('lensRidgeMesh.ref.setExtrude(1)'), 'tick drives the global extrusion to 1 (no flip clock — the lens alone decides)');
assert.ok(viewer.includes('(stageState as any).lensCenters = frame.lensCenters'), 'tick publishes lensCenters');
assert.ok(viewer.includes('重なりが消える'), 'caption narrates the deaths');
assert.ok(viewer.includes('有楽町側'), 'caption names the second meeting by its district');
assert.ok(viewer.includes('2つの歩く点の周り半径'), 'caption states the standing rule (the overlap of two 800 m discs)');
console.log('PASS: EXP-059 lens ridge (P1b pairing pinned verbatim — both walkers phased at C, counter-rotating; lens law = min of the two gate factors, pinned at the band edges; lensCenters published only for exp059, coinciding at C at the seam and swapping A/B at t=8/16; the gate reproduced through shipped code at dt=0.02: 83 full cells + the 219.6 m peak at factor 1.0 at the opening, max 85 cells / 137.8 m at t=11.98, deaths [3.90, 10.72] and [13.28, 20.10] — 6.84 s each, 13.68 s total; phase clock pinned against the recomputed profile; framing = EXP-052 parked wide verbatim, both meetings registered central under projCal (|f_cal| <= 0.2) with the 1.126 SE-rim caveat on record; dark pin precedes the gate, outside dimmed to 0.07 by the cell\'s own factor, base descs untouched)');

// EXP-062 contract: the Shinjuku tallest map is EXP-056's
// quantity on EXP-055's field — the same opt-in flag
// (performance.storeysMap) with field: "shinjuku-tallest",
// the same assembly clock (stage.ts's storeysMapAt, shared,
// published for this recipe too), ShinjukuTallestMapDesc
// (TallestMapDesc with only the cell source overridden),
// fed by the Shinjuku max-height aggregation
// (src/shinjukuTallestCells.ts: the SAME 399 H3 res-10 cells
// as EXP-055 — geometry verbatim from
// src/shinjukuStoreysCells.ts — each cell's quantity the
// MAXIMUM of its buildings' recorded measuredHeight, NOT a
// sum; 13,417 buildings, 12,307 with a height record). The
// gate that admitted the transfer (queue-5 W3) is pinned
// from the baked module: height coverage 0.9173 >= 0.85, 17
// cells at >=150 m with a largest cluster of 6, top-20
// overlap 0 against EXP-055's storeys portrait. The class
// design is this field-and-quantity's own: five classes on
// the whole field's [50 / 80 / 95 / 99] percentiles
// (thresholds 38.2 / 51.6 / 142.3 / 193.8 m; class counts
// 199 / 119 / 61 / 16 / 4) — EXP-056's dark rule (no height
// record at all) never fires here, so there are NO dark
// cells and every cell stands. The emblem is verified by
// name: the field maximum is the Tokyo Metropolitan
// Government Building No. 1 itself, census-measured 226 m
// (never the nominal 243 m).
const tl062 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, storeysMapAt, storeysClassOf, RECIPES});');
const exp062 = performances.find(r => r.id === 'exp062-shinjuku-tallest');
assert.ok(exp062, 'exp062-shinjuku-tallest performance exists');
assert.deepEqual(JSON.parse(JSON.stringify(exp062.performance.storeysMap)), { classCount: 5, thresholds: [38.2, 51.6, 142.3, 193.8], shades: [0.075, 0.151, 0.253, 0.439, 0.941], startSec: 2, stepSec: 3.6, flashSec: 0.45, field: 'shinjuku-tallest' }, 'storeys map config = EXP-062.md design (the form\'s displayed-luminance ladder, EXP-050 clock, this field-and-quantity\'s thresholds)');
assert.equal(exp062.place, 'tocho', 'the piece stands on the Tocho place');
assert.equal(exp062.performance.voidGround, true, 'exp062 stands in the void');
assert.equal(exp062.performance.storeysRidge, undefined, 'the map is not the terrain');
assert.equal(exp062.performance.volumeRidge, undefined, 'the map is not the volume ridge');
assert.equal(exp050.performance.storeysMap.field, undefined, 'EXP-050 keeps the default field — its behaviour is unchanged');
assert.equal(exp055.performance.storeysMap.field, 'shinjuku', 'EXP-055 keeps its field — its behaviour is unchanged');
assert.equal(exp056.performance.storeysMap.field, 'tallest', 'EXP-056 keeps its field — its behaviour is unchanged');
// Framing (EXP-062.md): EXP-055's grammar (wide -> medium ->
// wide, north-up) with its wide verbatim; the medium on the
// class>=3 centroid at 2,200 m. cameraOverride IS the wide
// (static seam).
assert.deepEqual(JSON.parse(JSON.stringify(exp062.cameraOverride)), { lng: 139.6917, lat: 35.6896, distance: 5150, heading: 0, pitch: -45 }, 'cameraOverride = EXP-055\'s north-up wide on the Tocho anchor, verbatim');
assert.deepEqual(JSON.parse(JSON.stringify(exp062.performance.shots[0].camera)), JSON.parse(JSON.stringify(exp062.cameraOverride)), 'wide shot = cameraOverride');
assert.deepEqual(JSON.parse(JSON.stringify(exp062.performance.shots[2].camera)), JSON.parse(JSON.stringify(exp062.cameraOverride)), 'return shot = the wide');
assert.deepEqual(JSON.parse(JSON.stringify(exp062.performance.shots[1].camera)), { lng: 139.69227, lat: 35.69238, distance: 2200, heading: 0, pitch: -50 }, 'medium targets the class>=3 centroid (the spire district) at 2,200 m');
// The shared clock publishes for exp062 exactly as for exp050.
const cfg062 = exp062.performance.storeysMap;
assert.equal(tl062.stageFrame(exp062, 1).storeysMapStep, 0);
assert.equal(tl062.stageFrame(exp062, 3).storeysMapMinClass, 4);
assert.equal(tl062.stageFrame(exp062, 2.2).storeysMapFlashClass, 4, 'the top class flashes on entry');
assert.equal(tl062.stageFrame(exp062, 16.4).storeysMapMinClass, 0, 'the bottom class is on the map from 16.4 s');
assert.equal(tl062.stageFrame(exp062, 20).storeysMapPhase, 'hold');
assert.equal(tl062.stageFrame(exp062, 12).ridgeExtrude, undefined, 'exp062 does not publish EXP-039 state');
// The aggregation module, pinned against the gate measurement.
const shinjukuTallestCode = stripTypeScriptTypes(read('src/shinjukuTallestCells.ts')).replace(/^import .*;$/gm, '').replaceAll('export ', '');
const shinjukuTallestMod = vm.runInNewContext(shinjukuTallestCode + '\n({SHINJUKU_TALLEST_CELLS, SHINJUKU_TALLEST_META});');
const meta062 = shinjukuTallestMod.SHINJUKU_TALLEST_META;
assert.equal(meta062.anchor.lng, 139.6917); assert.equal(meta062.anchor.lat, 35.6896);
assert.equal(meta062.h3Resolution, 10);
assert.equal(meta062.areaRadiusM, 2000);
assert.equal(meta062.aggregatedBuildings, 13417);
assert.equal(meta062.heightKnownBuildings, 12307);
assert.equal(meta062.excludedNoHeight, 1110);
assert.ok(Math.abs(meta062.heightCoverageShare - 0.9173) < 0.0001, 'gate bar 1: height coverage 0.9173 >= 0.85');
assert.equal(meta062.cellsTotal, 399);
assert.equal(meta062.cellsStanding, 399);
assert.equal(meta062.cellsFlatDark, 0, 'zero dark cells: every cell has a height record (the gate\'s cellsNoHeightRecord = 0)');
assert.equal(meta062.maxHeightM, 226, 'the field maximum is the census-measured 226 m — never the nominal 243 m');
assert.equal(meta062.tallestBuildingName, '東京都庁第一本庁舎', 'the emblem is named in the census record itself');
assert.equal(meta062.tallestCell.heightM, 226);
assert.equal(meta062.tallestCell.buildings, 6);
assert.equal(meta062.tallestCell.coverage, 1, 'every building in the Tocho cell carries a height record');
assert.equal(shinjukuTallestMod.SHINJUKU_TALLEST_CELLS.length, 399);
assert.equal(shinjukuTallestMod.SHINJUKU_TALLEST_CELLS.reduce((a, c) => a + c.n, 0), 13417, 'every field building is in exactly one cell');
assert.equal(shinjukuTallestMod.SHINJUKU_TALLEST_CELLS.filter(c => c.dark === 1).length, 0, 'no dark cells on this field');
assert.equal(shinjukuTallestMod.SHINJUKU_TALLEST_CELLS.filter(c => c.dark === 0).length, 399, 'the class population is the whole field');
// Geometry identity: the same field, cell-for-cell — centres,
// drawn rings and building counts equal EXP-055's module at
// every index (the field's two portraits compare directly).
for (let i = 0; i < 399; i++) {
  assert.equal(shinjukuTallestMod.SHINJUKU_TALLEST_CELLS[i].c[0], shinjukuMod.SHINJUKU_STOREYS_CELLS[i].c[0], `cell ${i} centre x matches EXP-055`);
  assert.equal(shinjukuTallestMod.SHINJUKU_TALLEST_CELLS[i].c[1], shinjukuMod.SHINJUKU_STOREYS_CELLS[i].c[1], `cell ${i} centre z matches EXP-055`);
  assert.equal(JSON.stringify(shinjukuTallestMod.SHINJUKU_TALLEST_CELLS[i].ring), JSON.stringify(shinjukuMod.SHINJUKU_STOREYS_CELLS[i].ring), `cell ${i} ring matches EXP-055`);
  assert.equal(shinjukuTallestMod.SHINJUKU_TALLEST_CELLS[i].n, shinjukuMod.SHINJUKU_STOREYS_CELLS[i].n, `cell ${i} building count matches EXP-055`);
}
// The class table, recomputed from the baked module.
const classCounts062 = [0, 0, 0, 0, 0];
for (const c of shinjukuTallestMod.SHINJUKU_TALLEST_CELLS) {
  const k = tl062.storeysClassOf(c.m, cfg062.thresholds);
  assert.ok(k >= 0 && k <= 4, 'every cell has a class');
  classCounts062[k]++;
}
assert.deepEqual(classCounts062, [199, 119, 61, 16, 4], 'class counts = gate measurement');
const sortedM062 = shinjukuTallestMod.SHINJUKU_TALLEST_CELLS.map(c => c.m).sort((a, b) => a - b);
for (const [thr, share] of [[38.2, 0.5], [51.6, 0.8], [142.3, 0.95], [193.8, 0.99]]) {
  const below = sortedM062.filter(m => m < thr).length / sortedM062.length;
  assert.ok(Math.abs(below - share) < 0.005, `threshold ${thr} sits at the ${(share * 100)}th percentile (got ${(below * 100).toFixed(2)}%)`);
}
const rows062 = [];
for (let step = 1; step <= 5; step++) {
  const entering = 5 - step;
  let cumCells = 0;
  for (const c of shinjukuTallestMod.SHINJUKU_TALLEST_CELLS) {
    if (tl062.storeysClassOf(c.m, cfg062.thresholds) >= entering) cumCells++;
  }
  rows062.push(cumCells);
}
assert.deepEqual(rows062, [4, 20, 81, 200, 399], 'cumulative cells per reveal step');
// Gate bars from the module: the tall population exists as a
// district, not a scatter (clusters by centre adjacency —
// adjacent res-10 centres are ~121-140 m apart in the baked
// frame, second neighbours >= ~210 m, so 150 m separates
// them cleanly), and the portrait is NOT EXP-055's (top-20
// overlap 0, recomputed cell-for-cell).
const tall062 = shinjukuTallestMod.SHINJUKU_TALLEST_CELLS.filter(c => c.m >= 150);
assert.equal(tall062.length, 17, 'gate bar 2: 17 cells at >=150 m');
const seen062 = new Set();
const clusters062 = [];
for (const c of tall062) {
  if (seen062.has(c)) continue;
  const stack = [c]; seen062.add(c); let size = 0;
  while (stack.length) {
    const cur = stack.pop(); size++;
    for (const o of tall062) if (!seen062.has(o) && Math.hypot(o.c[0] - cur.c[0], o.c[1] - cur.c[1]) <= 150) { seen062.add(o); stack.push(o); }
  }
  clusters062.push(size);
}
assert.equal(Math.max(...clusters062), 6, 'gate bar 2: the largest >=150 m cluster is 6 cells');
assert.deepEqual([...clusters062].sort((a, b) => b - a), [6, 3, 2, 2, 1, 1, 1, 1], 'gate cluster sizes');
const top20Of062 = (cells, val) => cells.map((c, i) => [val(c), i]).sort((a, b) => b[0] - a[0]).slice(0, 20).map(([, i]) => `${cells[i].c[0]},${cells[i].c[1]}`);
const topMax062 = new Set(top20Of062(shinjukuTallestMod.SHINJUKU_TALLEST_CELLS, c => c.m));
const ovSto062 = top20Of062(shinjukuMod.SHINJUKU_STOREYS_CELLS, c => c.s).filter(k => topMax062.has(k)).length;
assert.equal(ovSto062, 0, 'gate bar 3: top-20 overlap vs the storeys portrait = 0 (<= 5)');
// Anchors: the field peak is the Tocho cell at the anchor's
// feet (top class); EXP-055's storeys peak cell (Hyakunincho,
// 345 storeys) is the BOTTOM class here — the inversion
// between the field's two portraits; EXP-055's volume peak
// cell (Nishi-Shinjuku 2-chome) is class 3 by max.
const peak062 = shinjukuTallestMod.SHINJUKU_TALLEST_CELLS.reduce((a, b) => (b.m > a.m ? b : a));
assert.equal(peak062.m, 226, 'the field peak cell carries the 226 m Tocho');
assert.equal(tl062.storeysClassOf(peak062.m, cfg062.thresholds), 4, 'field peak = top class');
assert.equal(meta062.tallestCell.lng, 139.69142); assert.equal(meta062.tallestCell.lat, 35.69001);
const peakSto062 = shinjukuTallestMod.SHINJUKU_TALLEST_CELLS[shinjukuMod.SHINJUKU_STOREYS_CELLS.indexOf(peak055)];
assert.equal(peakSto062.m, 37.5, 'the storeys peak cell\'s tallest building is 37.5 m');
assert.equal(tl062.storeysClassOf(peakSto062.m, cfg062.thresholds), 0, 'the storeys peak sits in the BOTTOM class here — the inversion, mirrored');
const volPeak062 = shinjukuTallestMod.SHINJUKU_TALLEST_CELLS[shinjukuMod.SHINJUKU_STOREYS_CELLS.indexOf(volPeak055)];
assert.equal(volPeak062.m, 179.5, 'the volume peak cell\'s tallest building is 179.5 m');
assert.equal(tl062.storeysClassOf(volPeak062.m, cfg062.thresholds), 3, 'the volume peak is class 3 by max — high, but not the top');
// The shade ladder is the form's, unchanged (same shader,
// same night preset): forward-computed through the B1
// display chain it lands on the same displayed targets as
// EXP-055/056, and the unrevealed state sits at the B1
// calibration. (There is no coverage-dark on this field to
// place.)
const disp062 = cfg062.shades.map(s => dispL056(porc056.map(p => p * s * (0.75 + 0.45 * diff056))));
const targets062 = [0.20, 0.42, 0.60, 0.76, 0.90];
disp062.forEach((d, i) => assert.ok(Math.abs(d - targets062[i]) < 0.012, `class ${i} displays at ${targets062[i]} (got ${d.toFixed(3)})`));
for (let i = 1; i < 5; i++) assert.ok(disp062[i] - disp062[i - 1] >= 0.13, `displayed step ${i} >= 0.14 nominal (got ${(disp062[i] - disp062[i - 1]).toFixed(3)})`);
assert.ok(Math.abs(dispL056(dark056.map(d => d * 0.2 * (0.7 + 0.5 * diff056))) - 0.047) < 0.01, 'unrevealed displays at 0.047 (the B1 calibration)');
// Framing under the calibrated projector (projCal055 — the
// Tocho-anchored projCal, K = 1.25, EXP-054): the wide is
// EXP-055's verbatim, so the whole field holds at the same
// registered worst; the Tocho cell sits at frame centre;
// the spires and the eastern outlier are registered; the
// medium's contents are pinned.
const wide062 = exp062.performance.shots[0].camera;
const med062 = exp062.performance.shots[1].camera;
let worst062 = 0;
for (const c of shinjukuTallestMod.SHINJUKU_TALLEST_CELLS) {
  for (const p of [c.c, ...c.ring]) {
    const lng = 139.6917 + (-p[0]) / (111320 * Math.cos(35.6896 * Math.PI / 180));
    const lat = 35.6896 + p[1] / 110540;
    const q = projCal055(wide062, lng, lat);
    worst062 = Math.max(worst062, Math.abs(q.fx), Math.abs(q.fy));
  }
}
assert.ok(worst062 <= 0.80, `wide holds every cell centre + ring vertex inside the calibrated margin (got ${worst062.toFixed(3)})`);
assert.ok(worst062 > 0.76 && worst062 < 0.80, `wide worst is the registered 0.788 (the eastern rim vertex, as in EXP-055 — got ${worst062.toFixed(3)})`);
const reg062 = (cam, lng, lat, fx, fy, name) => {
  const q = projCal055(cam, lng, lat);
  assert.ok(Math.abs(q.fx - fx) < 0.03 && Math.abs(q.fy - fy) < 0.03, `${name} at (${fx >= 0 ? '+' : ''}${fx.toFixed(2)}, ${fy >= 0 ? '+' : ''}${fy.toFixed(2)}) (got ${q.fx.toFixed(3)} / ${q.fy.toFixed(3)})`);
};
reg062(wide062, 139.69142, 35.69001, -0.01, 0.02, 'the Tocho cell (226 m) in the wide — frame centre, at the anchor\'s feet');
reg062(wide062, 139.69422, 35.69189, 0.08, 0.10, 'the Mitsui Building cell (207.1 m) in the wide');
reg062(wide062, 139.69118, 35.68591, -0.02, -0.18, 'the Park Tower cell (198.9 m) in the wide');
reg062(wide062, 139.69555, 35.6918, 0.12, 0.10, 'the Center Building cell (193.8 m) in the wide');
reg062(wide062, 139.70114, 35.69556, 0.29, 0.25, 'the Kabukicho spire (189.8 m, the east\'s tallest) in the wide');
reg062(med062, 139.69142, 35.69001, -0.07, -0.30, 'the Tocho cell in the medium');
reg062(med062, 139.69118, 35.68591, -0.11, -0.95, 'the Park Tower cell in the medium (the district\'s southern edge)');
reg062(med062, 139.70114, 35.69556, 0.62, 0.34, 'the Kabukicho spire in the medium');
const medCounts062 = [0, 0, 0, 0, 0];
for (const c of shinjukuTallestMod.SHINJUKU_TALLEST_CELLS) {
  const lng = 139.6917 + (-c.c[0]) / (111320 * Math.cos(35.6896 * Math.PI / 180));
  const lat = 35.6896 + c.c[1] / 110540;
  const q = projCal055(med062, lng, lat);
  if (Math.abs(q.fx) <= 1 && Math.abs(q.fy) <= 1) medCounts062[tl062.storeysClassOf(c.m, cfg062.thresholds)]++;
}
assert.deepEqual(medCounts062, [130, 72, 45, 16, 4], 'medium contents per class (267 cells in frame, every class present)');
assert.equal(medCounts062[3] + medCounts062[4], 20, 'medium holds all 20 top-two-class cells');
// Desc + viewer wiring: the subclass chain, the field
// branch, the max-semantics captions with the named peak.
const shinjukuTallestMeshSrc = read('src/shinjukuTallestMapMesh.ts');
assert.ok(shinjukuTallestMeshSrc.includes('extends TallestMapDesc'), 'shinjuku tallest desc parameterises EXP-056\'s desc');
assert.ok(shinjukuTallestMeshSrc.includes('SHINJUKU_TALLEST_CELLS'), 'shinjuku tallest desc draws the Shinjuku tallest cells');
assert.ok(viewer.includes('registerMesh("storeysMap", ShinjukuTallestMapDesc as any)'), 'viewer registers the Shinjuku tallest desc under the shared mesh name for the shinjuku-tallest field');
assert.ok(viewer.includes('smCfg.field === "shinjuku-tallest"'), 'the shinjuku-tallest branch is the recipe flag');
assert.ok(viewer.includes('tallestMapMeta = SHINJUKU_TALLEST_META'), 'caption counts follow the Shinjuku tallest aggregation');
assert.ok(viewer.includes('tallestBuildingName'), 'the caption peak texts read the named tallest building when the meta carries one');
assert.ok(viewer.includes('高さの記録のないセルはない'), 'the standing line states the zero-dark-cell field honestly');
console.log('PASS: EXP-062 Shinjuku tallest map (gate pinned from the baked module: coverage 0.9173, 17 cells >=150 m, largest cluster 6, top-20 overlap 0 vs the storeys portrait; geometry identical to EXP-055 cell-for-cell; class design recomputed — the whole field\'s percentile thresholds, counts, cumulative rows; dark rule never fires — zero dark cells; anchors pinned — the 226 m Tocho named in the census record at frame centre, the storeys peak in the bottom class (the inversion mirrored), the volume peak class 3; shade ladder forward-computed through the B1 chain to the form\'s displayed targets; shared clock published for exp062; framing under projCal: EXP-055\'s wide verbatim at worst 0.788 <= 0.8, spires + the eastern outlier registered, medium contents pinned with all 20 top-two-class cells)');

// EXP-063 contract: the rim is opt-in (performance.rimBand),
// its band law is stage.ts's pure withinBand (the annulus
// sibling of withinRadius — closed at both edges, the interior
// dark), its centre is stage.ts's cameraGroundPoint of the
// GATE ROUTE's camera (gateCameraAt over rimBand.gateRoute —
// EXP-052 session 2's decoupling; the route is EXP-052's own
// verbatim, so rimCenter equals exp052's rrCenter at every t),
// published as rimCenter / rimElapsed ONLY for this recipe,
// its form is the building form (the real tileset buildings,
// the EXP-035/042 FeatureEvaluator grammar — no mesh, no
// voidGround), and its framing is EXP-052 session 2's parked
// wide VERBATIM (EXP-039's wide), chosen over EXP-042's own
// framing because a ring centred on the visible camera's own
// ground point can never be entire in frame. The gate
// expectations below are the queue-5 W5 gate's measurements
// (EXP-063.md): band buildings A 1,998 / B 145 / C 1,889
// against the bar of 30, the band never empty on the route
// (minimum 133 buildings at t = 7.05; in baked-cell terms 60 /
// 37 / 67 standing cells at the anchors, route minimum 20).
const tl063 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, withinBand, withinRadius, RECIPES, PLACES});');
const exp063 = performances.find(r => r.id === 'exp063-rim');
assert.ok(exp063, 'exp063-rim performance exists');
const keyA063 = { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 };
const keyB063 = { lng: 139.74518, lat: 35.68986, distance: 1500, heading: 315, pitch: -50 };
const keyC063 = { lng: 139.76489, lat: 35.68945, distance: 1500, heading: 315, pitch: -50 };
assert.deepEqual(JSON.parse(JSON.stringify(exp063.performance.rimBand)), { innerM: 700, outerM: 900, flashSec: 0.45, gateRoute: { start: keyA063, shots: [{ camera: keyB063, durationSec: 8, ease: 'inout' }, { camera: keyC063, durationSec: 8, ease: 'inout' }, { camera: keyA063, durationSec: 8, ease: 'inout' }] } }, 'rim config = EXP-063.md design (band 700-900 m, the family flash, EXP-052 gate route)');
assert.deepEqual(JSON.parse(JSON.stringify(exp063.performance.rimBand.gateRoute)), JSON.parse(JSON.stringify(exp052.performance.radiusRidge.gateRoute)), 'the rim route is EXP-052 gate route verbatim');
assert.equal(exp063.performance.voidGround, undefined, 'exp063 stands on the real ground (building form, not the void)');
assert.equal(exp063.performance.clouds, 'off', 'exp063 draws no volumetric clouds');
assert.equal(exp063.time, 'night', 'exp063 uses the night grade');
assert.equal(exp063.performance.radius, undefined, 'exp063 does not set EXP-035 radius (the disc)');
assert.equal(exp063.performance.radiusUsage, undefined, 'exp063 does not set EXP-042 radiusUsage');
assert.equal(exp063.performance.radiusRidge, undefined, 'exp063 does not set EXP-052 radiusRidge (the mesh form)');
assert.equal(exp063.performance.usage, undefined, 'exp063 does not set EXP-036 usage');
for (const r of tl063.RECIPES) {
  if (r.id === 'exp063-rim') continue;
  assert.equal(r.performance?.rimBand, undefined, `${r.id} must not set rimBand`);
}
// Framing: the visible camera is EXP-052 session 2's parked
// wide VERBATIM — cameraOverride and every shot the same
// keyframe (= EXP-039's wide), so the picture never moves and
// the seam is static; three 8 s shots tile the 24 s loop, and
// the gate route tiles the same 24 s.
const wide063 = { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 };
assert.deepEqual(JSON.parse(JSON.stringify(exp063.cameraOverride)), wide063, 'cameraOverride = the parked wide keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp063.cameraOverride)), JSON.parse(JSON.stringify(exp052.cameraOverride)), 'the wide is EXP-052 cameraOverride verbatim');
assert.equal(exp063.performance.shots.length, 3, 'three shots (the house form)');
assert.deepEqual(JSON.parse(JSON.stringify(exp063.performance.shots.map(s => s.camera))), [wide063, wide063, wide063], 'every shot is the wide keyframe (the camera is parked)');
assert.deepEqual(JSON.parse(JSON.stringify(exp063.performance.shots.map(s => s.durationSec))), [8, 8, 8], 'three 8 s shots');
assert.deepEqual(JSON.parse(JSON.stringify(exp063.performance.shots.map(s => s.ease))), ['inout', 'inout', 'inout'], 'all shots ease inout');
assert.equal(exp063.performance.shots.reduce((s, x) => s + x.durationSec, 0), 24, 'the shots tile the 24 s loop');
for (const t of [0, 4, 8, 12, 16, 20, 23.9]) {
  assert.deepEqual(JSON.parse(JSON.stringify(tl063.stageFrame(exp063, t).camera)), { ...wide063, roll: 0 }, `t=${t}: the visible camera never leaves the wide`);
}
// Publication: rimCenter / rimElapsed only for exp063; the
// centre is the gate route's ground point — IDENTICAL to
// exp052's rrCenter at every sampled t (same route, same
// base, same derivation), landing on the designed ground
// points at the anchors; and it is NOT the parked visible
// camera's ground point (the decoupling is real).
for (const r of tl063.RECIPES) {
  if (!r.performance) continue;
  const f = tl063.stageFrame(r, 3.7);
  if (r.id === 'exp063-rim') { assert.ok(f.rimCenter !== undefined, 'exp063 publishes rimCenter'); assert.equal(f.rimElapsed, 3.7, 'rimElapsed is the loop elapsed'); }
  else { assert.equal(f.rimCenter, undefined, `${r.id} must not publish rimCenter`); assert.equal(f.rimElapsed, undefined, `${r.id} must not publish rimElapsed`); }
}
const near063 = (p, lng, lat, tol) => Math.abs(p.lng - lng) < tol && Math.abs(p.lat - lat) < tol;
for (const t of [0, 4, 8, 12, 16, 20, 23.9]) {
  assert.deepEqual(tl063.stageFrame(exp063, t).rimCenter, tl063.stageFrame(exp052, t).rrCenter, `t=${t}: rimCenter IS exp052 rrCenter (the same route)`);
}
assert.ok(near063(tl063.stageFrame(exp063, 0).rimCenter, 139.77906, 35.66933, 1e-4), 't=0: the point is at A (Tsukiji)');
assert.ok(near063(tl063.stageFrame(exp063, 8).rimCenter, 139.75272, 35.68369, 1e-4), 't=8: the point is at B (the palace optimum)');
assert.ok(near063(tl063.stageFrame(exp063, 16).rimCenter, 139.77243, 35.68328, 1e-4), 't=16: the point is at C (Marunouchi)');
// The band law, pinned at the edges and across it: closed at
// both edges (700 and 900 are IN), the interior dark (the
// piece's one rule — where withinRadius would light), the
// exterior dark, a non-finite or missing centroid never in.
const wb063 = tl063.withinBand;
const ctr063 = { lng: 139.7671, lat: 35.6812 };
const east063 = d => ctr063.lng + d / (111320 * Math.cos(ctr063.lat * Math.PI / 180));
const north063 = d => ctr063.lat + d / 110540;
assert.equal(wb063(ctr063.lng, ctr063.lat, ctr063.lng, ctr063.lat, 700, 900), false, 'band: the centre itself is dark (the point does not light)');
assert.equal(wb063(ctr063.lng, ctr063.lat, east063(400), ctr063.lat, 700, 900), false, 'band: the disc interior (400 m) is dark');
assert.equal(tl063.withinRadius(ctr063.lng, ctr063.lat, east063(400), ctr063.lat, 900), true, 'contrast: withinRadius would light the interior — the band does not');
assert.equal(wb063(ctr063.lng, ctr063.lat, east063(699), ctr063.lat, 700, 900), false, 'band: 699 m is outside (inner edge)');
assert.equal(wb063(ctr063.lng, ctr063.lat, east063(700.5), ctr063.lat, 700, 900), true, 'band: just inside 700 m is IN (closed inner edge)');
assert.equal(wb063(ctr063.lng, ctr063.lat, east063(800), ctr063.lat, 700, 900), true, 'band: 800 m is in');
assert.equal(wb063(ctr063.lng, ctr063.lat, ctr063.lng, north063(800), 700, 900), true, 'band: 800 m north is in');
assert.equal(wb063(ctr063.lng, ctr063.lat, east063(899.5), ctr063.lat, 700, 900), true, 'band: just inside 900 m is IN (closed outer edge)');
assert.equal(wb063(ctr063.lng, ctr063.lat, east063(901), ctr063.lat, 700, 900), false, 'band: 901 m is outside (outer edge)');
// The closed edges themselves, swept: withinBand agrees with
// the [700, 900] interval on the distance its own formula
// computes, at every step of a 650-950 m sweep (the degree
// round-trip moves a nominal edge point by ~1e-4 m, so the
// sweep pins the LAW, not the floating-point noise).
for (let d = 650; d <= 950; d += 7) {
  const x = east063(d);
  const dx = (x - ctr063.lng) * 111320 * Math.cos(ctr063.lat * Math.PI / 180);
  assert.equal(wb063(ctr063.lng, ctr063.lat, x, ctr063.lat, 700, 900), dx >= 700 && dx <= 900, `band law agrees with the closed interval at nominal ${d} m (computed ${dx.toFixed(4)} m)`);
}
assert.equal(wb063(ctr063.lng, ctr063.lat, east063(2000), ctr063.lat, 700, 900), false, 'band: far outside is dark');
assert.equal(wb063(ctr063.lng, ctr063.lat, Number.NaN, ctr063.lat, 700, 900), false, 'band: a non-finite centroid is never in');
assert.equal(wb063(ctr063.lng, ctr063.lat, undefined, undefined, 700, 900), false, 'band: a missing centroid is never in');
// Band anchors (REAL features from the census in EXP-063.md;
// distances are the gate's, recomputed here through the
// shipped stageFrame + withinBand): lit063(t, feature) = the
// feature's centroid in the band of the walking point at t.
const lit063 = (t, lng, lat) => { const f = tl063.stageFrame(exp063, t); return tl063.withinBand(f.rimCenter.lng, f.rimCenter.lat, lng, lat, 700, 900); };
assert.equal(lit063(16, 139.78125479951262, 35.68276789992247), true, 'C band anchor lights at t=16 (bldg_ba05a4d6, 799.9 m from C)');
assert.equal(lit063(16, 139.7749031369863, 35.68628074442955), false, 'C interior anchor stays dark at t=16 (bldg_8be1f281, 400.0 m — inside the disc, outside the band)');
assert.equal(lit063(16, 139.7784921634679, 35.67571361776887), false, 'C exterior anchor stays dark at t=16 (bldg_a20e70ca, 1000.0 m)');
assert.equal(lit063(8, 139.75100810598872, 35.67657814709153), true, 'B band anchor lights at t=8 (bldg_2670d6ad, 801.2 m from B, the city side of the void)');
assert.equal(lit063(0, 139.7806144155827, 35.67645356210141), true, 'A band anchor lights at t=0 (bldg_9d2341d0, 799.9 m from A)');
assert.equal(lit063(0, 139.7861476762381, 35.6642790214576), true, 'A southern-arc anchor lights at t=0 (bldg_9ea45cdf, 850.1 m from A)');
assert.equal(lit063(0, 139.78125479951262, 35.68276789992247), false, 'the C band anchor is dark at t=0 (it belongs to another moment of the route)');
// Band population through the baked field (cellsMod, the
// EXP-052 disc method): standing cells whose centre lies in
// the band at the anchors — the gate's cell counts (60 / 37 /
// 67) — and the route minimum over the loop is 20 cells at
// t ~= 6.25 (never zero: the rim thins toward the palace but
// does not vanish in cell terms either).
const meta063 = cellsMod.VOLUME_RIDGE_META;
const kx063 = 111320 * Math.cos(meta063.anchor.lat * Math.PI / 180);
const bandCells063 = t => {
  const c = tl063.stageFrame(exp063, t).rimCenter;
  const ex = (c.lng - meta063.anchor.lng) * kx063, nz = (c.lat - meta063.anchor.lat) * 110540;
  let n = 0;
  for (const cell of cellsMod.VOLUME_CELLS) {
    if (cell.dark) continue;
    const d = Math.hypot(-cell.c[0] - ex, cell.c[1] - nz);
    if (d >= 700 && d <= 900) n++;
  }
  return n;
};
assert.equal(bandCells063(0), 60, 't=0 (A): 60 standing cells in the band');
assert.equal(bandCells063(8), 37, 't=8 (B): 37 standing cells in the band (the broken rim over the void)');
assert.equal(bandCells063(16), 67, 't=16 (C): 67 standing cells in the band');
let minBand063 = Infinity, minBandAt063 = -1;
for (let t = 0; t < 24; t += 0.25) { const n = bandCells063(t); if (n < minBand063) { minBand063 = n; minBandAt063 = t; } }
assert.equal(minBand063, 20, 'the loop minimum of band cells is 20 (the rim never vanishes)');
assert.equal(minBandAt063, 6.25, 'the loop minimum is on the A -> B leg, approaching the palace');
// Framing registration under projCal (K = 1.25, the EXP-054
// block's projector): the walking points and the ring's
// cardinal extremes at r = 900 m. B and C sit comfortably
// inside; at A the ring's south-eastern extreme over the bay
// reaches fy -0.96 (no buildings stand there — the azimuth
// gap in the gate's coverage) and the southern arc's real
// band cells reach fy -0.938: inside the frame, along its
// bottom edge — registered, not hidden.
const cam063 = tl063.stageFrame(exp063, 0).camera;
const off063 = (c, e, n) => ({ lng: c.lng + e / (111320 * Math.cos(c.lat * Math.PI / 180)), lat: c.lat + n / 110540 });
const ringWorst063 = (t) => {
  const c = tl063.stageFrame(exp063, t).rimCenter;
  let worst = 0;
  for (let a = 0; a < 360; a += 15) {
    const p = off063(c, 900 * Math.sin(a * Math.PI / 180), 900 * Math.cos(a * Math.PI / 180));
    const q = projCal(cam063, p.lng, p.lat);
    worst = Math.max(worst, Math.abs(q.fx), Math.abs(q.fy));
  }
  return worst;
};
const regC063 = projCal(cam063, 139.77906, 35.66933);
assert.ok(Math.abs(regC063.fx + 0.048) < 0.01 && Math.abs(regC063.fy + 0.564) < 0.01, `A centre at (-0.05, -0.56) (got ${regC063.fx.toFixed(3)} / ${regC063.fy.toFixed(3)})`);
const regB063 = projCal(cam063, 139.75272, 35.68369);
assert.ok(Math.abs(regB063.fx + 0.163) < 0.01 && Math.abs(regB063.fy - 0.283) < 0.01, `B centre at (-0.16, +0.28) (got ${regB063.fx.toFixed(3)} / ${regB063.fy.toFixed(3)})`);
const regA063 = projCal(cam063, 139.77243, 35.68328);
assert.ok(Math.abs(regA063.fx - 0.127) < 0.01 && Math.abs(regA063.fy + 0.051) < 0.01, `C centre at (+0.13, -0.05) (got ${regA063.fx.toFixed(3)} / ${regA063.fy.toFixed(3)})`);
assert.ok(Math.abs(ringWorst063(8) - 0.476) < 0.01, `B ring worst |f_cal| is 0.476 (got ${ringWorst063(8).toFixed(3)})`);
assert.ok(Math.abs(ringWorst063(16) - 0.354) < 0.01, `C ring worst |f_cal| is 0.354 (got ${ringWorst063(16).toFixed(3)})`);
assert.ok(ringWorst063(0) > 0.9 && ringWorst063(0) < 0.97, `A ring geometric worst is the registered 0.960 over the bay (got ${ringWorst063(0).toFixed(3)})`);
const bandCellWorst063 = t => {
  const c = tl063.stageFrame(exp063, t).rimCenter;
  const ex = (c.lng - meta063.anchor.lng) * kx063, nz = (c.lat - meta063.anchor.lat) * 110540;
  let worst = 0;
  for (const cell of cellsMod.VOLUME_CELLS) {
    if (cell.dark) continue;
    const d = Math.hypot(-cell.c[0] - ex, cell.c[1] - nz);
    if (d < 700 || d > 900) continue;
    const q = projCal(cam063, meta063.anchor.lng + (-cell.c[0]) / kx063, meta063.anchor.lat + cell.c[1] / 110540);
    worst = Math.max(worst, Math.abs(q.fx), Math.abs(q.fy));
  }
  return worst;
};
assert.ok(Math.abs(bandCellWorst063(0) - 0.938) < 0.01, `A band cells worst |f_cal| is 0.938 (got ${bandCellWorst063(0).toFixed(3)}) — inside the frame, bottom edge`);
assert.ok(Math.abs(bandCellWorst063(8) - 0.472) < 0.01, `B band cells worst |f_cal| is 0.472 (got ${bandCellWorst063(8).toFixed(3)})`);
assert.ok(Math.abs(bandCellWorst063(16) - 0.351) < 0.01, `C band cells worst |f_cal| is 0.351 (got ${bandCellWorst063(16).toFixed(3)})`);
// Viewer wiring: the band branch via the shared withinBand,
// the entered-map (entry flashes), the current-state lit set,
// the tick's publication, and the captions (the rule + the
// rim's life by leg, the palace break named).
assert.ok(viewer.includes('withinBand(rimCenterNow.lng'), 'viewer applies the shared band law to the published centre');
assert.ok(viewer.includes('rimLitSet'), 'viewer counts rim features truthfully');
assert.ok(viewer.includes('rimEnteredMap'), 'viewer tracks band entry for the flash');
assert.ok(viewer.includes('frame.rimCenter !== undefined'), 'tick publishes the rim state');
assert.ok(viewer.includes('縁の帯（'), 'caption names the band and the count');
assert.ok(viewer.includes('縁は築地から皇居へ'), 'caption leg 0: the arc leaves Tsukiji');
assert.ok(viewer.includes('皇居の空白で縁は途切れ、丸の内で輪に戻る'), 'caption leg 1: the palace break is named, not hidden');
assert.ok(viewer.includes('丸の内の輪は築地へ戻る'), 'caption leg 2: the ring returns');
console.log('PASS: EXP-063 rim (band law pinned at both closed edges with the interior dark; centre = EXP-052 gate route ground point, identical to rrCenter; gate population pinned — anchors 60/37/67 standing cells, route minimum 20, building counts A 1,998 / B 145 / C 1,889 in EXP-063.md; real-building anchors in/out of the band; framing = EXP-052 parked wide verbatim, ring extremes registered under projCal incl. A southern arc at the bottom edge)');

// EXP-066 contract: the gaze band on the Skytree's real LED
// skin — opt-in (performance.skytreeBand), the band law is
// stage.ts's pure gazeBandAt (a constant-rate climb through
// the dataset's measured extremes, pausing at the two
// observation decks, then the held dark — session 2), the
// data module is the verified EXP-064/066 dataset carried
// verbatim, and the close framing holds the full 635 m
// tower under projCal (session 2).
const tl066 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, gazeBandAt, RECIPES, PLACES});');
const data066 = vm.runInNewContext(stripTypeScriptTypes(read('src/skytreePoints.ts')).replaceAll('export ', '') + '\n({SKYTREE_META, SKYTREE_POINTS, SKYTREE_NORMALS});');
const exp066 = tl066.RECIPES.find(r => r.id === 'exp066-skytree-band');
assert.ok(exp066, 'exp066 recipe exists');
assert.equal(exp066.place, 'sumida');
assert.equal(exp066.time, 'night');
assert.deepEqual(JSON.parse(JSON.stringify(tl066.PLACES.sumida.tilesets)), [], 'Sumida carries no viewer tilesets');
assert.deepEqual(JSON.parse(JSON.stringify(exp066.performance.skytreeBand)), { cycleSec: 24, climbSec: 19.6, bandHalfM: 55, featherM: 25, bottomM: 23.558, topM: 634.884, decksM: [350, 450], dwellSec: 1.2 }, 'band config = EXP-066.md session-2 design (24 s loop, 19.6 s moving at a constant rate, 1.2 s dwells at the 350 / 450 m decks, 110 m band, 25 m feather, dataset extremes)');
for (const r of tl066.RECIPES) {
  if (r.id !== 'exp066-skytree-band' && r.id !== 'exp070-skytree-band-track') assert.equal(r.performance?.skytreeBand, undefined, `${r.id} must not set skytreeBand`);
}
// The dataset, verbatim: 9,000 points + unit normals, geometry
// heights only — the recipe's band extremes ARE the data's.
const meta066 = data066.SKYTREE_META;
assert.equal(meta066.count, 9000);
assert.equal(meta066.lon, 139.810709);
assert.equal(meta066.lat, 35.7100375);
assert.equal(meta066.geoidCorrectionM, -36.7, 'geoid correction carried as a placement parameter (EXP-064 constraint 3)');
assert.equal(meta066.trueHeightM, 634.9, 'geometry height, never the 355.5 m attribute (EXP-064 constraint 1)');
assert.equal(meta066.minZM, exp066.performance.skytreeBand.bottomM, 'recipe bottomM is the dataset minimum');
assert.equal(meta066.maxZM, exp066.performance.skytreeBand.topM, 'recipe topM is the dataset maximum');
assert.equal(data066.SKYTREE_POINTS.length, 27000);
assert.equal(data066.SKYTREE_NORMALS.length, 27000);
{
  let maxR = 0, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < 9000; i++) {
    const [x, y, z] = [data066.SKYTREE_POINTS[i * 3], data066.SKYTREE_POINTS[i * 3 + 1], data066.SKYTREE_POINTS[i * 3 + 2]];
    maxR = Math.max(maxR, Math.hypot(x, y)); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    const nl = Math.hypot(data066.SKYTREE_NORMALS[i * 3], data066.SKYTREE_NORMALS[i * 3 + 1], data066.SKYTREE_NORMALS[i * 3 + 2]);
    assert.ok(Math.abs(nl - 1) < 0.02, `normal ${i} is a unit vector`);
  }
  assert.ok(Math.abs(minZ - 23.558) < 0.001 && Math.abs(maxZ - 634.884) < 0.001, 'dataset z range is the registered [23.558, 634.884]');
  assert.ok(maxR <= 38.51, `footprint stays inside the tower skin (max radius ${maxR.toFixed(2)} <= 38.51 — the filter kept Solamachi out)`);
}
// The band law (session 2): a constant-rate climb from one
// band below the lowest point to one band above the highest,
// PAUSING exactly at each observation deck for dwellSec,
// then the held dark for what remains of the cycle
// (24 - 19.6 - 2 x 1.2 = 2.0 s, t in [22, 24)).
const cfg066 = exp066.performance.skytreeBand;
const gb066 = tl066.gazeBandAt;
assert.ok(Math.abs(gb066(0, cfg066).centerM - (23.558 - 80)) < 1e-9 && gb066(0, cfg066).phase === 'climb', 't=0: centre one band below the lowest point');
assert.ok(Math.abs(gb066(10, cfg066).centerM - 337.092) < 0.01 && gb066(10, cfg066).phase === 'climb', 't=10 (climb, below deck 1): centre at 337.092 — the constant rate (771.326 m span / 19.6 s)');
assert.ok(gb066(10.9, cfg066).centerM === 350 && gb066(10.9, cfg066).phase === 'dwell' && gb066(10.9, cfg066).deckM === 350, 'deck 1 dwell: the band rests exactly at the Tembo Deck height 350 m');
assert.ok(gb066(11.4, cfg066).phase === 'dwell' && gb066(11.7, cfg066).phase === 'climb' && gb066(11.7, cfg066).centerM > 350, 'deck 1 dwell lasts 1.2 s (edges at 10.328 / 11.528), then the climb resumes');
assert.ok(gb066(14.6, cfg066).centerM === 450 && gb066(14.6, cfg066).phase === 'dwell' && gb066(14.6, cfg066).deckM === 450, 'deck 2 dwell: the band rests exactly at the Tembo Galleria height 450 m');
assert.ok(Math.abs(gb066(20, cfg066).centerM - 636.177) < 0.01 && gb066(20, cfg066).phase === 'climb', 't=20: still climbing past the top point (centre 636.177) — the band must clear the antenna before the dark');
assert.ok(Math.abs(gb066(22, cfg066).centerM - (634.884 + 80)) < 1e-9 && gb066(22, cfg066).phase === 'dark', 't=22: moving done, centre one band above the top, dark');
assert.equal(gb066(23.9, cfg066).phase, 'dark');
assert.ok(Math.abs(gb066(24, cfg066).centerM - gb066(0, cfg066).centerM) < 1e-9, 'the cycle wraps at 24 s');
{
  let prev = -Infinity;
  for (let t = 0; t < 22; t += 0.25) { const c = gb066(t, cfg066).centerM; assert.ok(c >= prev - 1e-9, 'the centre never retreats across climb + dwell'); prev = c; }
  let prevC = -Infinity;
  for (let t = 1; t <= 10; t += 0.5) { const c = gb066(t, cfg066).centerM; assert.ok(c > prevC, 'the climb is strictly monotonic between dwells'); prevC = c; }
}
// The lit set the law implies, counted on the real dataset:
// nothing (beyond the feather's zero edge) at the extremes, a
// substantial slice mid-climb.
const litCount066 = (centerM) => {
  let n = 0;
  for (let i = 0; i < 9000; i++) if (Math.abs(data066.SKYTREE_POINTS[i * 3 + 2] - centerM) < 80) n++;
  return n;
};
assert.ok(litCount066(gb066(0, cfg066).centerM) <= 1, 'at t=0 nothing is inside the feather but the lowest point at its zero edge');
assert.ok(litCount066(gb066(22, cfg066).centerM) <= 1, 'in the dark phase nothing is inside the feather but the top point at its zero edge');
const midLit066 = litCount066(gb066(10, cfg066).centerM);
assert.ok(midLit066 > 2000 && midLit066 < 3000, `mid-climb slice is substantial (${midLit066} points within the feather span — the window approaches the Tembo Deck zone, the dataset's densest band)`);
assert.ok(litCount066(350) > 2000 && litCount066(450) > 2000, `both deck dwells hold substantial slices (350 m: ${litCount066(350)}, 450 m: ${litCount066(450)} points within the feather span)`);
// Frame publication + the control recipes stay clean.
assert.ok(Math.abs(tl066.stageFrame(exp066, 10).gazeBand - gb066(10, cfg066).centerM) < 1e-9, 'stageFrame publishes the law verbatim');
assert.equal(tl066.stageFrame(exp066, 22).gazeBandPhase, 'dark');
assert.equal(tl066.stageFrame(exp066, 10.9).gazeBandPhase, 'dwell');
assert.equal(tl066.stageFrame(exp066, 10.9).gazeBandDeck, 350, 'stageFrame publishes the deck while dwelling');
assert.equal(tl066.stageFrame(exp066, 14.6).gazeBandDeck, 450);
assert.equal(tl066.stageFrame(tl066.RECIPES.find(r => r.id === 'exp063-rim'), 3).gazeBand, undefined, 'control recipe exposes no gaze band');
assert.equal(tl066.stageFrame(tl066.RECIPES.find(r => r.id === 'exp039-volume-ridge'), 3).gazeBand, undefined, 'control recipe exposes no gaze band');
// Framing under the calibrated projector (projCal, K = 1.25),
// re-anchored at the tower and extended to point height
// (session 2, CHECK 1's prescription): the shots came in
// close — the priority points (base centre, top) hold
// |f_cal| <= 0.85 over the WHOLE loop including shot
// transitions, the top stays inside fy [0.75, 0.85] (it
// fills the frame vertically), the base centre stays at
// fx = fy = 0 (the target is the tower in every shot, so
// the cuts never jump the tower across the screen), and
// the 400 m ground-context ring stays inside the frame.
const projCal066 = (cam, east, north, h) => {
  const kx066 = 111320 * Math.cos(35.7100375 * Math.PI / 180);
  const tx = (cam.lng - 139.810709) * kx066, ty = (cam.lat - 35.7100375) * 110540;
  const px = east, py = north;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: px - E.x, y: py - E.y, z: h - E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return { fx: 99, fy: 99 };
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
{
  let worstPriority = 0, worstRing = 0, worstBase = 0, topMin = Infinity, topMax = -Infinity;
  for (let t = 0; t < 24; t += 0.25) {
    const cam = tl066.stageFrame(exp066, t).camera;
    for (const [e, n, h] of [[0, 0, 0], [0, 0, 634.884]]) {
      const q = projCal066(cam, e, n, h);
      worstPriority = Math.max(worstPriority, Math.abs(q.fx), Math.abs(q.fy));
      if (h === 0) worstBase = Math.max(worstBase, Math.abs(q.fx), Math.abs(q.fy));
      else { topMin = Math.min(topMin, q.fy); topMax = Math.max(topMax, q.fy); }
    }
    for (let a = 0; a < 8; a++) {
      const q = projCal066(cam, Math.cos(a * Math.PI / 4) * 400, Math.sin(a * Math.PI / 4) * 400, 0);
      worstRing = Math.max(worstRing, Math.abs(q.fx), Math.abs(q.fy));
    }
  }
  assert.ok(worstPriority <= 0.85, `priority points hold the calibrated margin over the loop (worst ${worstPriority.toFixed(3)} <= 0.85)`);
  assert.ok(topMin >= 0.75 && topMax <= 0.85, `the top fills the frame vertically over the whole loop (fy range ${topMin.toFixed(3)}..${topMax.toFixed(3)} inside [0.75, 0.85])`);
  assert.ok(worstBase <= 1e-6, `the base centre never leaves the frame centre (worst offset ${worstBase.toExponential(1)} — the tower is centred in every shot and across the cuts)`);
  assert.ok(worstRing <= 1.0, `the 400 m context ring stays in frame over the loop (worst ${worstRing.toFixed(3)} <= 1.0)`);
  const topPrincipal = projCal066(tl066.stageFrame(exp066, 0).camera, 0, 0, 634.884);
  assert.ok(Math.abs(topPrincipal.fy - 0.80) < 0.03, `principal keyframe: top at fy +0.80 (got ${topPrincipal.fy.toFixed(3)})`);
  const topWest = projCal066(tl066.stageFrame(exp066, 16).camera, 0, 0, 634.884);
  assert.ok(Math.abs(topWest.fy - 0.83) < 0.03, `west keyframe: top at fy +0.83 (got ${topWest.fy.toFixed(3)})`);
  const topNorthEast = projCal066(tl066.stageFrame(exp066, 23.75).camera, 0, 0, 634.884);
  assert.ok(Math.abs(topNorthEast.fy - 0.77) < 0.03, `north-east keyframe: top at fy +0.77 (got ${topNorthEast.fy.toFixed(3)})`);
}
// Viewer + desc wiring (source contracts).
assert.ok(viewer.includes('registerMesh("skytreePoints"'), 'viewer registers the point desc');
assert.ok(viewer.includes('skytreeMesh.ref.setBand(frame.gazeBand)'), 'tick hands the published centre to the desc');
assert.ok(viewer.includes('recipe.performance?.skytreeBand ? []'), 'tileset chain skips tilesets for the band recipe');
assert.ok(viewer.includes('SKYTREE_META.lon'), 'the desc is anchored at the dataset origin, not the camera target');
assert.ok(viewer.includes('frame.gazeBandDeck'), 'viewer publishes the dwelling deck');
assert.ok(viewer.includes('天望デッキ') && viewer.includes('天望回廊'), 'the caption names the deck while the band dwells');
const desc066 = read('src/skytreePointsMesh.ts');
for (const marker of ['new Points(', 'updateEffectIdsMask', 'setupMaterialForMRT', 'gl_PointSize', 'aHeight', 'USE_SELECTIVE_EFFECT']) assert.ok(desc066.includes(marker), `desc: ${marker}`);
assert.ok(desc066.includes('instanceof Mesh'), 'desc documents the base-class Mesh gate it overrides');
assert.ok(desc066.includes('const PEAK = 1.2;'), 'desc peak is the session-2 exposure (1.9 -> 1.2, CHECK 1 blown-white core)');
console.log('PASS: EXP-066 skytree band (dataset verbatim — 9,000 points, geometry heights only, filter footprint; band law constant-rate between the dataset extremes with 1.2 s deck dwells and the 2.0 s held dark; lit-set counts on the real data; close framing holds the full tower under projCal over the whole loop — top fy 0.77-0.83, base centred; peak 1.2; viewer + desc wiring)');

// EXP-070 contract: 『視線の帯』re-draw (queue 7 draw 2;
// EXP-070.md) — EXP-066's law, clock, dataset and desc reused
// unchanged; the ONE new element is the band-tracking camera
// (stage.ts's skytreeTrackCameraAt), plus the desc's three
// exposure parameters from EXP-066's binding prescription
// (residue floor 0.03, peak 0.9, sprite 3.0 m). The camera
// law's expectations are the offline prep's pre-registered
// table (~/workspace/.tmp/exp070/README.md): constant
// horizontal distance 230 m, look-at = the band centre on the
// tower axis, camera altitude max(10, h - 48.9), pitch +12
// deg looking up for h >= ~59 m.
const tl070 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, gazeBandAt, skytreeTrackCameraAt, RECIPES, PLACES});');
const exp070 = tl070.RECIPES.find(r => r.id === 'exp070-skytree-band-track');
assert.ok(exp070, 'exp070 recipe exists');
assert.equal(exp070.experiment, 'EXP-070', 'piece belongs to EXP-070');
assert.equal(exp070.place, 'sumida');
assert.equal(exp070.time, 'night');
assert.ok(exp070.title.includes('視線の帯'), 'title names the piece');
assert.ok(exp070.title.includes('カメラは帯と共に登る'), 'title states the tracking camera');
const cfg070 = exp070.performance.skytreeBand;
assert.deepEqual(JSON.parse(JSON.stringify(cfg070)), { cycleSec: 34, climbSec: 29.6, bandHalfM: 55, featherM: 25, bottomM: 23.558, topM: 634.884, decksM: [350, 450], dwellSec: 1.2, peak: 0.7, sizeM: 2.6, floor: 0.12, residueSizeM: 5.0, trackCamera: { horizM: 230, pitchDeg: 12, minCamAltM: 10, heading: 335, blendSec: 1.2, context: { distance: 2450, heading: 335, pitch: -6 } } }, 'band config = EXP-066 band geometry verbatim + session-2 prescription (34 s loop: 29.6 s moving + 2 x 1.2 s dwells + 2.0 s dark; peak 0.7, band sprite 2.6 m, residue floor 0.12 wearing a 5.0 m disc, tracking law 230 m / +12 deg / clamp 10 m / heading 335, context = EXP-066 principal keyframe, 1.2 s seam blends)');
assert.deepEqual(JSON.parse(JSON.stringify(exp070.cameraOverride)), JSON.parse(JSON.stringify(exp066.cameraOverride)), 'cameraOverride = EXP-066 principal keyframe (the context view)');
assert.deepEqual(JSON.parse(JSON.stringify(exp070.performance.shots.map(s => s.camera))), [JSON.parse(JSON.stringify(exp066.cameraOverride)), JSON.parse(JSON.stringify(exp066.cameraOverride))], 'the structural shots are all the context keyframe (the published camera comes from the tracking law)');
assert.equal(exp070.performance.shots.reduce((s, x) => s + x.durationSec, 0), cfg070.cycleSec, 'the shots tile the same 34 s as the band cycle (2 x 17 s)');
assert.ok(Math.abs(cfg070.cycleSec - cfg070.climbSec - 2 * cfg070.dwellSec - 2.0) < 1e-9, 'the slowed loop leaves exactly 2.0 s of held dark (dwells kept at 1.2 s)');
// The band LAW is EXP-066's, shared (one gazeBandAt, the
// same band geometry, decks and dwell); session 2 re-times
// EXP-070's cycle through its own cfg parameters only —
// EXP-066's cfg and centres are untouched (its pins above
// stand verbatim), and both cfgs put the dwell centres
// exactly on the real decks.
assert.equal(tl070.gazeBandAt(10.9, exp066.performance.skytreeBand).centerM, 350, 'the shared law under EXP-066 cfg: deck 1 dwell centre is the deck itself');
assert.equal(tl070.gazeBandAt(16.0, cfg070).centerM, 350, 'the shared law under the slowed cfg: deck 1 dwell centre is the deck itself');
assert.equal(tl070.gazeBandAt(21.0, cfg070).centerM, 450, 'the shared law under the slowed cfg: deck 2 dwell centre is the deck itself');
assert.equal(tl070.gazeBandAt(31.9, cfg070).phase, 'climb', 'the slowed climb runs to 32.0 s');
assert.equal(tl070.gazeBandAt(32.1, cfg070).phase, 'dark', 'the dark opens at 32.0 s');
assert.equal(tl070.gazeBandAt(33.9, cfg070).phase, 'dark', 'the dark holds to the wrap');
assert.equal(tl070.gazeBandAt(34, cfg070).phase, 'climb', 'the 34 s wrap is exact');
// The camera law, read off the published frame camera. The
// SDK camera's height is the TARGET elevation (the band
// centre on the axis); the camera altitude and horizontal
// distance follow from distance x sin/cos(pitch).
const camAlt070 = (c) => c.height - c.distance * Math.sin(c.pitch * Math.PI / 180);
const horiz070 = (c) => c.distance * Math.cos(c.pitch * Math.PI / 180);
const ctx070 = { lng: 139.810709, lat: 35.7100375, distance: 2450, heading: 335, pitch: -6, roll: 0, height: 0 };
assert.deepEqual(JSON.parse(JSON.stringify(tl070.stageFrame(exp070, 0).camera)), ctx070, 't=0: the loop opens on the whole-tower context view (the seam state)');
assert.deepEqual(JSON.parse(JSON.stringify(tl070.stageFrame(exp070, 33.5).camera)), ctx070, 't=33.5: the held dark parks on the same context view (the seam is continuous)');
{
  const c = tl070.stageFrame(exp070, 1.2).camera; // blend-in done; the centre is still below the foot, clamped
  assert.equal(c.height, 23.558, 'foot clamp: the target rests at the lowest point while the band approaches');
  assert.ok(Math.abs(camAlt070(c) - 10) < 1e-6, `foot clamp: camera altitude is the 10 m floor (got ${camAlt070(c)})`);
  assert.ok(Math.abs(horiz070(c) - 230) < 1e-6, 'horizontal distance is exactly 230 m');
  assert.ok(Math.abs(c.pitch - Math.atan2(23.558 - 10, 230) * 180 / Math.PI) < 1e-9, 'foot clamp: the pitch relaxes to atan((h - 10) / 230) = 3.37 deg');
}
{
  const c = tl070.stageFrame(exp070, 5).camera; // centre 140.3 m, full law zone
  assert.ok(Math.abs(c.height - tl070.gazeBandAt(5, cfg070).centerM) < 1e-9, 'the target IS the band centre');
  assert.ok(Math.abs(c.pitch - 12) < 1e-9, 'pitch is exactly +12 deg in the full-law zone');
  assert.ok(Math.abs(c.distance - 230 / Math.cos(12 * Math.PI / 180)) < 1e-6, 'distance is the 3D ray length 230 / cos(12 deg) = 235.14');
  assert.ok(Math.abs(camAlt070(c) - (c.height - 230 * Math.tan(12 * Math.PI / 180))) < 1e-6, 'camera altitude = h - 48.9');
  assert.ok(Math.abs(horiz070(c) - 230) < 1e-6, 'horizontal distance stays 230 m');
}
assert.deepEqual(JSON.parse(JSON.stringify(tl070.stageFrame(exp070, 16.0).camera)), JSON.parse(JSON.stringify(tl070.stageFrame(exp070, 16.5).camera)), 'deck 1 dwell: the camera is still while the band rests (350 m)');
assert.deepEqual(JSON.parse(JSON.stringify(tl070.stageFrame(exp070, 21.0).camera)), JSON.parse(JSON.stringify(tl070.stageFrame(exp070, 21.5).camera)), 'deck 2 dwell: the camera is still (450 m)');
assert.equal(tl070.stageFrame(exp070, 16.0).camera.height, 350, 'deck 1 dwell: the target is the deck height itself');
assert.equal(tl070.stageFrame(exp070, 21.0).camera.height, 450, 'deck 2 dwell: the target is the deck height itself');
{
  const c = tl070.stageFrame(exp070, 32.6).camera; // halfway through the blend out to the context view
  assert.ok(Math.abs(c.height - 634.884 / 2) < 1e-6, 'blend midpoint: target halfway between the top and the ground');
  assert.ok(c.distance > 235.2 && c.distance < 2450, 'blend midpoint: distance between the tracking and context values');
}
{
  let prev = -Infinity;
  for (let t = 1.2; t < 32; t += 0.25) {
    const c = tl070.stageFrame(exp070, t).camera;
    assert.ok(c.height >= prev - 1e-9, 'the tracked target never retreats across climb + dwell');
    assert.equal(c.heading, 335, 'the heading is fixed through the climb');
    prev = c.height;
  }
}
// EXP-066 is untouched by the wiring: no target height, its
// shot cameras verbatim.
assert.equal(tl070.stageFrame(exp066, 10).camera.height, undefined, 'exp066 publishes no target height');
assert.deepEqual(JSON.parse(JSON.stringify(tl070.stageFrame(exp066, 0).camera)), { lng: 139.810709, lat: 35.7100375, distance: 2450, heading: 335, pitch: -6, roll: 0 }, 'exp066 principal keyframe verbatim');
// Registration under the calibrated projector, extended to
// the target elevation (EXP-066's projector + cam.height):
// the band centre is the target, so it sits at the frame
// centre by construction; the band CORE (+/-55 m) holds the
// lab's |f_cal| <= 0.8 margin; the full slice (+/-75 m) fills
// the frame height — its lower feather tip grazes fy -1.008
// (true perspective at 230 m: the nearer, lower edge of the
// slice subtends more than the prep's symmetric 0.984; the
// tip there is the feather's zero, and the core holds the
// margin — recorded in EXP-070.md) and its upper edge peaks
// at fy +0.962 in the foot-clamp zone where the relaxed
// pitch brings it nearer; the +12 deg pitch puts the
// horizon at NDC -0.641, a ground share of ~18%.
const projCal070 = (cam, east, north, h) => {
  const kx070 = 111320 * Math.cos(35.7100375 * Math.PI / 180);
  const tx = (cam.lng - 139.810709) * kx070, ty = (cam.lat - 35.7100375) * 110540, th0 = cam.height ?? 0;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: th0 - cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: east - E.x, y: north - E.y, z: h - E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return { fx: 99, fy: 99 };
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
{
  let worstCentre = 0, worstCore = 0, sliceLow = 0, sliceHigh = 0, worstGround = 0;
  for (let t = 1.2; t < 32; t += 0.25) {
    const cam = tl070.stageFrame(exp070, t).camera;
    const c = projCal070(cam, 0, 0, cam.height);
    worstCentre = Math.max(worstCentre, Math.abs(c.fx), Math.abs(c.fy));
    for (const dh of [-55, 55]) {
      const hh = cam.height + dh;
      if (hh < 0 || hh > 660) continue;
      worstCore = Math.max(worstCore, Math.abs(projCal070(cam, 0, 0, hh).fy));
    }
    for (const dh of [-75, 75]) {
      const hh = cam.height + dh;
      if (hh < 0 || hh > 660) continue;
      const fy = projCal070(cam, 0, 0, hh).fy;
      if (dh < 0) sliceLow = Math.min(sliceLow, fy); else sliceHigh = Math.max(sliceHigh, fy);
    }
    if (cam.height >= 59) {
      const share = (1 - Math.tan(cam.pitch * Math.PI / 180) / (Math.tan(22.5 * Math.PI / 180) / 1.25)) / 2;
      worstGround = Math.max(worstGround, share);
    }
  }
  assert.ok(worstCentre <= 1e-6, `the band centre sits at the frame centre over the whole tracking span (worst ${worstCentre.toExponential(1)})`);
  assert.ok(worstCore <= 0.8, `the band core (+/-55 m) holds the calibrated margin (worst |fy| ${worstCore.toFixed(3)} <= 0.8)`);
  assert.ok(sliceLow >= -1.01 && sliceHigh <= 0.97, `the full slice (+/-75 m) fills the frame height (fy range ${sliceLow.toFixed(3)}..${sliceHigh.toFixed(3)} — the lower feather tip grazes the edge by design, the upper edge peaks at 0.962 in the foot-clamp zone, the core holds the margin)`);
  assert.ok(worstGround <= 0.20, `ground share stays ~18% in the full-law zone (worst ${worstGround.toFixed(3)} <= 0.20 — EXP-066 session 2 measured ~60%)`);
  const topCtx = projCal070(tl070.stageFrame(exp070, 33.5).camera, 0, 0, 634.884);
  assert.ok(topCtx.fy >= 0.75 && topCtx.fy <= 0.85, `context view: the whole tower is in frame (top fy ${topCtx.fy.toFixed(3)})`);
}
// Cross-section widths against the prep's pre-registered px
// table, recomputed through the shipped stageFrame + the
// real dataset: W(h) is the prep's own definition (2 x the
// max radius among points within +/-37.5 m of h), and the
// projected full width of that point set under the tracking
// camera at the moment the band centre passes h must land
// within 6% of the prep's px (the widest points sit at
// varying azimuths, so the projection runs a few percent
// under the idealised ring).
const prepW070 = { 100: [71.1, 443], 200: [54.6, 340], 300: [41.5, 259], 350: [58.3, 363], 500: [36.9, 230], 550: [15.7, 98] };
for (const [hS, [wPrep, pxPrep]] of Object.entries(prepW070)) {
  const h = Number(hS);
  let wMax = 0;
  for (let i = 0; i < 9000; i++) {
    const z = data066.SKYTREE_POINTS[i * 3 + 2];
    if (Math.abs(z - h) <= 37.5) wMax = Math.max(wMax, Math.hypot(data066.SKYTREE_POINTS[i * 3], data066.SKYTREE_POINTS[i * 3 + 1]));
  }
  assert.ok(Math.abs(2 * wMax - wPrep) < 0.15, `W(${h}) recomputed from the dataset = the prep table (${(2 * wMax).toFixed(1)} vs ${wPrep})`);
  let tBest = -1, dBest = Infinity;
  for (let t = 1.2; t < 32; t += 0.005) {
    const b = tl070.gazeBandAt(t, cfg070);
    if (b.phase !== 'climb') continue;
    const d = Math.abs(b.centerM - h);
    if (d < dBest) { dBest = d; tBest = t; }
  }
  const cam = tl070.stageFrame(exp070, tBest).camera;
  let fxMax = 0;
  for (let i = 0; i < 9000; i++) {
    const z = data066.SKYTREE_POINTS[i * 3 + 2];
    if (Math.abs(z - h) <= 37.5) fxMax = Math.max(fxMax, Math.abs(projCal070(cam, data066.SKYTREE_POINTS[i * 3], data066.SKYTREE_POINTS[i * 3 + 1], z).fx));
  }
  const px = fxMax * 1520;
  assert.ok(px / pxPrep >= 0.93 && px / pxPrep <= 1.07, `projected cross-section at ${h} m: ${px.toFixed(0)} px vs the prep's ${pxPrep} px (within 6%)`);
}
// The residue arithmetic, session 2 (the shader's law,
// mirrored): CHECK 1 found the session-1 ghost (floor 0.03)
// did not read as a body at 230 m, so the floor rises to
// 0.12 and the residue wears a 5.0 m disc. The camera-side
// core writes peak x floor = 0.084 — more than 6x under
// the bloom threshold 0.55, and a 3-disc stack stays under
// ~0.13 — so the ghost never blooms. The far side knowingly
// leaves the session-1 discard invariant behind: floor x
// the 0.07 facing residue = 0.0084 now passes the 0.003
// discard, bounded at 7% of the near side's core (a volume
// haze, not a second skin — re-registered in EXP-070.md;
// keeping the discard would cap the floor at 0.043, within
// noise of the failed 0.03).
assert.equal(cfg070.floor, 0.12, 'session 2: residue floor raised 0.03 -> 0.12 (CHECK 1: the ghost did not read as a body)');
assert.ok(cfg070.floor * cfg070.peak < 0.55 / 6, 'residue core (floor x peak = 0.084) sits >6x under the bloom threshold');
assert.ok(cfg070.floor * 0.07 > 0.003 && cfg070.floor * 0.07 * cfg070.peak < 0.006, 'far-side residue passes the discard at 0.0084, bounded at 7% of the near side (volume haze, not a second skin)');
assert.equal(cfg070.residueSizeM, 5.0, 'session 2: the residue wears a 5.0 m disc (a continuous skin at 230 m)');
assert.equal(cfg070.peak, 0.7, 'session 2: peak lowered 0.9 -> 0.7 (halo suppression)');
assert.equal(cfg070.sizeM, 2.6, 'session 2: band sprite lowered 3.0 -> 2.6 m (stacking suppression at 230 m)');
// Viewer + desc wiring (source contracts).
assert.ok(viewer.includes('gazeTargetM'), 'viewer publishes the tracked target height');
assert.ok(viewer.includes('· gaze ') && viewer.includes('gazeTargetM as number'), 'the probe line renders the gaze segment (CHECK 1 discrepancy fix: the value was published to __stage but never composed into the probe text)');
assert.ok(viewer.includes('残光のゴーストとして残り'), 'the dark caption names the ghost on the residue recipe (never claims a full dark)');
assert.ok(viewer.includes('sizeM: recipe.performance.skytreeBand.sizeM'), 'viewer hands the sprite size to the desc');
assert.ok(viewer.includes('floor: recipe.performance.skytreeBand.floor'), 'viewer hands the residue floor to the desc');
assert.ok(viewer.includes('residueSizeM: recipe.performance.skytreeBand.residueSizeM'), 'viewer hands the residue sprite size to the desc');
const desc070 = read('src/skytreePointsMesh.ts');
for (const marker of ['uniform float uFloor;', 'max(inBand, uFloor)', '?? POINT_SIZE_M', 'const POINT_SIZE_M = 3.6;', 'floor ?? 0', 'peak ?? PEAK', 'uniform float uResidueSizeM;', 'mix(uResidueSizeM, uSizeM, inBand)', 'residueSizeM ?? ']) assert.ok(desc070.includes(marker), `desc: ${marker}`);
console.log('PASS: EXP-070 skytree band tracking (EXP-066 law/dataset/desc shared, its payload untouched; session 2 — slowed 34 s loop (29.6 moving + 2 x 1.2 dwell + 2.0 dark), tracking law pinned — 230 m horizontal, target = band centre, pitch +12 deg / foot clamp 10 m, dwell stillness, context only at the dark seam; registration under projCal: centre exact, core within 0.8, slice fy -1.008..+0.962, ground ~18%; cross-section widths reproduce the prep px table within 6% at six heights; residue floor 0.12 on a 5.0 m disc (core 0.084, >6x under bloom; far side re-registered as a 7% haze), peak 0.7 / band sprite 2.6 m; probe gaze segment composed)');

// EXP-074 contract: 『呼吸する街・勾配』 (queue 8 draw 1's
// registered re-draw after EXP-071's gate rejected the sign
// form; EXP-074.md) — the gradient form of the MLIT/Agoop
// human-flow census. The clock is stage.ts's breathAt (one
// cycle between the census's two real states), the data module
// is the gate's census baked verbatim by
// scripts/build_breath_cells.py (21 meshes, both states, the
// emblem facts asserted there against EXP-071.md), the desc is
// EXP-039's subclassed (src/breathMesh.ts) with two real
// heights per pillar, and — unlike the whole ridge family —
// the tilesets ARE drawn: the pillars stand in the real fabric.
const tl074 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, breathAt, RECIPES, PLACES});');
const data074 = vm.runInNewContext(stripTypeScriptTypes(read('src/breathCells.ts')).replaceAll('export ', '') + '\n({BREATH_CELLS, BREATH_META});');
const exp074 = tl074.RECIPES.find(r => r.id === 'exp074-breath-gradient');
assert.ok(exp074, 'exp074 recipe exists');
assert.equal(exp074.experiment, 'EXP-074', 'piece belongs to EXP-074');
assert.equal(exp074.place, 'tokyo');
assert.equal(exp074.time, 'shadowpm', 'the fabric keeps the full-colour afternoon grade (the breath clock is a population clock, not a sun clock)');
assert.ok(exp074.title.includes('呼吸する街・勾配'), 'title names the piece');
assert.ok(exp074.title.includes('色は昼夜比の級'), 'title states the ratio encoding');
const cfg074 = exp074.performance.breathMesh;
assert.deepEqual(JSON.parse(JSON.stringify(cfg074)), { cycleSec: 24, dayHoldSec: 6, sinkSec: 6, nightHoldSec: 6, riseSec: 6, heightScale: 0.002, thresholds: [2, 3, 4], shades: [0.779, 0.347, 0.19, 0.115] }, 'breath config = EXP-074.md design (24 s cycle in four 6 s segments, 0.002 m per person, ratio thresholds [2,3,4], the displayed-luminance ladder solved through B1 chain C)');
assert.equal(cfg074.dayHoldSec + cfg074.sinkSec + cfg074.nightHoldSec + cfg074.riseSec, cfg074.cycleSec, 'the four segments sum to the cycle');
assert.equal(exp074.performance.shots.reduce((s, x) => s + x.durationSec, 0), cfg074.cycleSec, 'the shots tile the same 24 s as the breath cycle');
assert.deepEqual(JSON.parse(JSON.stringify(exp074.cameraOverride)), { lng: 139.7671, lat: 35.6812, distance: 10000, heading: 0, pitch: -22 }, 'cameraOverride = the mesh anchor (Tokyo Station) at the wide keyframe (session 2: pitch -22)');
assert.deepEqual(JSON.parse(JSON.stringify(exp074.performance.shots.map(s => s.camera))), [
  { lng: 139.76875, lat: 35.68333, distance: 10000, heading: 0, pitch: -22 },
  { lng: 139.775, lat: 35.6792, distance: 5600, heading: 0, pitch: -22 },
  { lng: 139.76875, lat: 35.68333, distance: 10000, heading: 0, pitch: -22 },
], 'shots = wide / emblem close / wide (the sink is watched wide then close, the rise wide; session 2 lowered both to pitch -22 so the pillar sides and the fall read in the default view)');
for (const r of tl074.RECIPES) {
  if (r.id !== 'exp074-breath-gradient') assert.equal(r.performance?.breathMesh, undefined, `${r.id} must not set breathMesh`);
}
// The breath clock: exact segment values (boundaries belong to
// the NEW segment, the usageRidgeAt discipline), the wrap is
// exact, and the factor is monotone within each travel.
const breathAt074 = (t) => JSON.parse(JSON.stringify(tl074.breathAt(t, cfg074)));
assert.deepEqual(breathAt074(0), { breath: 0, phase: 'day', phaseElapsed: 0 });
assert.deepEqual(breathAt074(3), { breath: 0, phase: 'day', phaseElapsed: 3 });
assert.deepEqual(breathAt074(6), { breath: 0, phase: 'sink', phaseElapsed: 0 });
assert.deepEqual(breathAt074(9), { breath: 0.5, phase: 'sink', phaseElapsed: 3 });
assert.deepEqual(breathAt074(12), { breath: 1, phase: 'night', phaseElapsed: 0 });
assert.deepEqual(breathAt074(15), { breath: 1, phase: 'night', phaseElapsed: 3 });
assert.deepEqual(breathAt074(18), { breath: 1, phase: 'rise', phaseElapsed: 0 });
assert.deepEqual(breathAt074(21), { breath: 0.5, phase: 'rise', phaseElapsed: 3 });
assert.deepEqual(breathAt074(24), { breath: 0, phase: 'day', phaseElapsed: 0 }, 'the wrap is exact: breath 0 on both sides of the seam');
{
  let prev = -Infinity;
  for (let t = 6; t <= 12; t += 0.25) { const b = tl074.breathAt(t, cfg074).breath; assert.ok(b >= prev - 1e-12, 'sink: the factor never retreats'); prev = b; }
  prev = Infinity;
  for (let t = 18; t <= 24; t += 0.25) { const b = tl074.breathAt(t, cfg074).breath; assert.ok(b <= prev + 1e-12, 'rise: the factor never retreats'); prev = b; }
}
// stageFrame publication, and the control recipe stays clean.
assert.equal(tl074.stageFrame(exp074, 0).breathFactor, 0);
assert.equal(tl074.stageFrame(exp074, 0).breathPhase, 'day');
assert.equal(tl074.stageFrame(exp074, 9).breathFactor, 0.5);
assert.equal(tl074.stageFrame(exp074, 9).breathPhase, 'sink');
assert.equal(tl074.stageFrame(exp074, 15).breathFactor, 1);
assert.equal(tl074.stageFrame(exp074, 15).breathPhase, 'night');
assert.equal(tl074.stageFrame(tl074.RECIPES.find(r => r.id === 'exp039-volume-ridge'), 5).breathFactor, undefined, 'control recipe exposes no breath state');
// The dataset, verbatim from the gate's census: 21 meshes, both
// states everywhere, the emblem facts of EXP-071.md.
const cells074 = data074.BREATH_CELLS;
const meta074 = data074.BREATH_META;
assert.equal(cells074.length, 21, 'field A is 21 meshes');
assert.equal(meta074.meshCount, 21);
assert.equal(meta074.fieldDayTotal, 1891578, 'field day total (the census sum)');
assert.equal(meta074.fieldNightTotal, 595663, 'field night total — the whole field keeps 31.5% of itself');
assert.deepEqual(JSON.parse(JSON.stringify(meta074.emblems)), {
  tokyoStation: { mesh: '53394611', day: 218623, night: 55313, ratio: 3.95 },
  otemachi: { mesh: '53394621', day: 199555, night: 45839, ratio: 4.35 },
  tsukishima: { mesh: '53393692', day: 24705, night: 20465, ratio: 1.21 },
}, 'the emblems are the gate record numbers (Tokyo Station 218,623 -> 55,313 = 1/3.95 — the tasking note 1/2.96 does not survive the census; Otemachi 1/4.35; Tsukishima 1/1.21)');
assert.deepEqual(JSON.parse(JSON.stringify(meta074.thresholds)), JSON.parse(JSON.stringify(cfg074.thresholds)), 'meta thresholds = recipe thresholds');
assert.deepEqual(JSON.parse(JSON.stringify(meta074.shades)), JSON.parse(JSON.stringify(cfg074.shades)), 'meta shades = recipe shades (the build script solved them; the recipe is the desc source)');
assert.deepEqual(JSON.parse(JSON.stringify(meta074.ladderTargets)), [0.6, 0.408, 0.278, 0.189], 'ladder targets are displayed relative luminances, geometric x0.68');
for (let k = 0; k < 3; k++) assert.ok(Math.abs(meta074.ladderTargets[k + 1] / meta074.ladderTargets[k] - 0.68) < 0.01, 'ladder steps are geometric');
for (let k = 0; k < 3; k++) assert.ok(cfg074.shades[k] > cfg074.shades[k + 1], 'shades strictly decrease: class 0 (flattest) is the brightest — the survivor pole');
{
  const counts = [0, 0, 0, 0];
  for (const cell of cells074) {
    assert.equal(cell.ring.length, 4, `${cell.mesh}: the drawn outline is the mesh square`);
    assert.ok(Math.abs(cell.dh - cell.day * cfg074.heightScale) <= 0.05 + 1e-9, `${cell.mesh}: day height = day population x heightScale`);
    assert.ok(Math.abs(cell.nh - cell.night * cfg074.heightScale) <= 0.05 + 1e-9, `${cell.mesh}: night height = night population x heightScale`);
    assert.ok(Math.abs(cell.r - cell.day / cell.night) <= 0.001, `${cell.mesh}: ratio = day / night`);
    assert.ok(cell.day > cell.night, `${cell.mesh}: every mesh in the field is day-dominant (the gate's fact — the piece never implies a residential return)`);
    let cls = 0;
    for (const t of cfg074.thresholds) if (cell.r >= t) cls++;
    counts[cls]++;
  }
  assert.deepEqual(counts, [4, 3, 9, 5], 'class counts under [2,3,4] (53394602 at ratio 1.999 falls in class 0 — it does not meet 2.0)');
  assert.deepEqual(JSON.parse(JSON.stringify(meta074.classCounts)), counts, 'meta class counts = recomputed counts');
  const byMesh = Object.fromEntries(cells074.map(c => [c.mesh, c]));
  assert.equal(byMesh['53394611'].dh, 437.2, 'Tokyo Station pillar: 437.2 m by day');
  assert.equal(byMesh['53394611'].nh, 110.6, 'Tokyo Station pillar: 110.6 m at night');
  assert.equal(byMesh['53394621'].dh, 399.1, 'Otemachi pillar: 399.1 m by day');
  assert.equal(byMesh['53394621'].nh, 91.7, 'Otemachi pillar: 91.7 m at night');
  assert.equal(byMesh['53393692'].dh, 49.4, 'Tsukishima pillar: 49.4 m by day');
  assert.equal(byMesh['53393692'].nh, 40.9, 'Tsukishima pillar: 40.9 m at night — it barely moves');
  assert.equal(meta074.maxDayHeightM, 437.2, 'the field peak is the Tokyo Station mesh');
}
// Framing registration under the calibrated projector (the
// lab's projCal, K = 1.25, in anchor-relative east/north
// metres; cell centres/rings arrive as x = -east, z = +north).
const projCal074 = (cam, east, north, h) => {
  const kx = 111320 * Math.cos(35.6812 * Math.PI / 180);
  const tx = (cam.lng - 139.7671) * kx, ty = (cam.lat - 35.6812) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: east - E.x, y: north - E.y, z: h - E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return { fx: 99, fy: 99 };
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
{
  const wide = exp074.performance.shots[0].camera;
  let worst = 0;
  for (const cell of cells074) {
    for (const [x, z] of cell.ring) {
      for (const h of [0, cell.dh]) {
        const p = projCal074(wide, -x, z, h);
        worst = Math.max(worst, Math.abs(p.fx), Math.abs(p.fy));
      }
    }
  }
  assert.ok(worst <= 0.8, `wide shot: the whole field (feet + day tops) holds the calibrated margin (worst ${worst.toFixed(3)} <= 0.8)`);
  const close = exp074.performance.shots[1].camera;
  const byMesh = Object.fromEntries(cells074.map(c => [c.mesh, c]));
  let worstPair = 0;
  for (const mid of ['53394611', '53394621']) {
    for (const [x, z] of byMesh[mid].ring) {
      for (const h of [0, byMesh[mid].dh]) {
        const p = projCal074(close, -x, z, h);
        worstPair = Math.max(worstPair, Math.abs(p.fx), Math.abs(p.fy));
      }
    }
  }
  assert.ok(worstPair <= 0.8, `close shot: the emblem pair's full extents hold the margin (worst ${worstPair.toFixed(3)} <= 0.8)`);
  // Registered top positions (offline-computed from the census
  // centres; the baked centres are rounded to 0.1 m, so the
  // tolerance is 0.01 of frame).
  const topAt = (cam, cell, h) => projCal074(cam, -cell.c[0], cell.c[1], h).fy;
  const near = (a, b) => Math.abs(a - b) <= 0.01;
  assert.ok(near(topAt(wide, byMesh['53394611'], 437.2), 0.075), 'wide: Tokyo Station day top at fy +0.075 (session-2 framing)');
  assert.ok(near(topAt(wide, byMesh['53394611'], 110.6), -0.022), 'wide: Tokyo Station night top at fy -0.022 (session-2 framing)');
  assert.ok(near(topAt(wide, byMesh['53393692'], 49.4), -0.314), 'wide: Tsukishima day top at fy -0.314 (session-2 framing)');
  assert.ok(near(topAt(close, byMesh['53394611'], 437.2), 0.224), 'close: Tokyo Station day top at fy +0.224 (session-2 framing)');
  assert.ok(near(topAt(close, byMesh['53394611'], 110.6), 0.055), 'close: Tokyo Station night top at fy +0.055 (session-2 framing)');
  assert.ok(near(topAt(close, byMesh['53394621'], 399.1), 0.342), 'close: Otemachi day top at fy +0.342 (session-2 framing)');
  assert.ok(near(topAt(close, byMesh['53394621'], 91.7), 0.202), 'close: Otemachi night top at fy +0.202 (session-2 framing)');
  assert.ok(near(topAt(close, byMesh['53393692'], 49.4), -0.504), 'close: Tsukishima day top at fy -0.504 (session-2 framing — the whole pillar now sits inside the close frame)');
  // The gradient as screen travel: the emblem tops fall far,
  // Tsukishima's top does not move — the pre-registered CHECK
  // contrast (EXP-074.md).
  const travel = (cam, cell) => topAt(cam, cell, cell.nh) - topAt(cam, cell, cell.dh);
  const dTokyoClose = travel(close, byMesh['53394611']);
  const dOtemachiClose = travel(close, byMesh['53394621']);
  const dTsukishimaClose = travel(close, byMesh['53393692']);
  assert.ok(dTokyoClose < -0.155 && dTokyoClose > -0.185, `close: Tokyo Station top travel ${dTokyoClose.toFixed(3)} (~-0.169 of frame, session-2 framing)`);
  assert.ok(dOtemachiClose < -0.125 && dOtemachiClose > -0.155, `close: Otemachi top travel ${dOtemachiClose.toFixed(3)} (~-0.140, session-2 framing)`);
  assert.ok(Math.abs(dTsukishimaClose) <= 0.01, `close: Tsukishima top travel ${dTsukishimaClose.toFixed(3)} (~-0.006 — it stands still while the centre falls)`);
  const dTokyoWide = travel(wide, byMesh['53394611']);
  const dTsukishimaWide = travel(wide, byMesh['53393692']);
  assert.ok(dTokyoWide < -0.085 && dTokyoWide > -0.11, `wide: Tokyo Station top travel ${dTokyoWide.toFixed(3)} (~-0.097, session-2 framing)`);
  assert.ok(Math.abs(dTsukishimaWide) <= 0.01, `wide: Tsukishima top travel ${dTsukishimaWide.toFixed(3)} (~-0.003)`);
}
// Viewer + desc wiring (source contracts). The tileset skip
// list must NOT name breathMesh — the fabric is drawn.
assert.ok(!viewer.includes('breathMesh ? []'), 'breathMesh is absent from the tileset skip list (the pillars stand in the real fabric)');
assert.ok(viewer.includes('breathMesh: { thresholds: recipe.performance.breathMesh.thresholds, shades: recipe.performance.breathMesh.shades }'), 'viewer hands the recipe thresholds/shades to the desc');
assert.ok(viewer.includes('breathMesh.ref.setBreath(frame.breathFactor)'), 'viewer drives the desc with the published factor');
assert.ok(viewer.includes('夜に増えるメッシュはこの範囲にない'), 'the night caption carries the honesty line (no mesh in range gains at night)');
assert.ok(viewer.includes(' · breath '), 'the probe publishes the breath state');
const desc074 = read('src/breathMesh.ts');
for (const marker of ['uniform float uBreath;', 'mix(aData.x, aData.y, uBreath)', 'setBreath(v: number)', 'BREATH_CELLS', 'classOf'.length ? 'for (const t of this.breathThresholds)' : '']) assert.ok(desc074.includes(marker), `desc: ${marker}`);
console.log('PASS: EXP-074 breath gradient (breathAt: four 6 s segments, boundaries to the new segment, exact wrap, monotone travels; dataset verbatim from the EXP-071 gate census — 21 meshes, both states, emblems 218,623->55,313 / 199,555->45,839 / 24,705->20,465, heights = population x 0.002, classes [4,3,9,5] under [2,3,4], ladder solved in displayed terms [0.600/0.408/0.278/0.189 -> 0.779/0.347/0.190/0.115], class 0 brightest; framing under projCal (session 2, pitch -22 both shots): wide worst 0.644 within 0.8, pair extents 0.416 within 0.8, registered tops, emblem travel ~-0.17 of frame vs Tsukishima ~-0.006; tilesets drawn, viewer + desc wiring)');

// EXP-072『走る線』(queue 8 draw 2): the subject is a LINE —
// the Yamanote loop's real centreline (OSM relation 1972920,
// the gate's graph assembly, baked by
// scripts/build_yamanote_line.py) drawn as a raised luminous
// ribbon over the night fabric of all three tileset wards,
// plus the Chuo segment Tokyo -> Shinjuku (relation 9069258;
// session 1's carried continuity check: 4 legs, 0 fails,
// 10.17 km). The spike (exp072-spike-line) is the gate's
// presentation spike retained as a take: one line, one fixed
// framing, chuo off.
const tl072 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, linePulseAt, lineStationAt, RECIPES, PLACES});');
const data072 = vm.runInNewContext(stripTypeScriptTypes(read('src/yamanoteLine.ts')).replaceAll('export ', '') + '\n({RAIL_META, YAMANOTE_RING, YAMANOTE_STATIONS, CHUO_SEGMENT});');
const exp072 = tl072.RECIPES.find(r => r.id === 'exp072-running-line');
const spike072 = tl072.RECIPES.find(r => r.id === 'exp072-spike-line');
assert.ok(exp072 && spike072, 'exp072 piece and spike recipes exist');
assert.equal(exp072.experiment, 'EXP-072');
assert.equal(exp072.place, 'loop');
assert.equal(exp072.time, 'night', 'the line identity needs the night preset (EXP-030/047)');
assert.ok(exp072.title.includes('走る線'), 'title names the piece');
assert.equal(tl072.PLACES.loop.tilesets.length, 3, 'the loop place draws all three ward tilesets (the fabric is real)');
assert.deepEqual(JSON.parse(JSON.stringify(tl072.PLACES.loop.camera)), { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38, roll: 0 }, 'loop place camera = the baked anchor at the whole-loop wide');
const cfg072 = exp072.performance.yamanoteLine;
assert.deepEqual(JSON.parse(JSON.stringify(cfg072)), { heightM: 45, widthM: 45, speedMps: 500, spacingM: 4307, sigmaM: 260, base: 1, pulse: 1.4, chuo: true, ringLengthM: 34457, tint: [0.023, 0.354, 0] }, 'piece config = EXP-072.md session-2 design (45 m ribbon — the lowest height clearing the corridor maximum 39.3 m; 45 m wide; 8 heads per direction at 500 m/s; tint solved displayed-first through chain C for the Yamanote green, base 1.0 under the bloom threshold, head x2.4 just over it)');
assert.equal(spike072.performance.yamanoteLine.chuo, false, 'the spike is one line only (the gate minimum form)');
assert.deepEqual(JSON.parse(JSON.stringify(spike072.performance.yamanoteLine)), { heightM: 60, widthM: 45, speedMps: 500, spacingM: 4307, sigmaM: 260, base: 0.62, pulse: 1.5, chuo: false, ringLengthM: 34457, tint: [0.502, 0.761, 0.255] }, 'the spike retains session 1 exactly (60 m, written tint = the linear of #80c241 at base 0.62 / pulse 1.5 — the take CHECK 1 judged)');
assert.deepEqual(JSON.parse(JSON.stringify(spike072.performance.shots.map(s => s.camera))), [
  { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38 },
  { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38 },
  { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38 },
], 'the spike holds ONE framing (the gate pre-registered framing)');
assert.deepEqual(JSON.parse(JSON.stringify(exp072.performance.shots.map(s => s.camera))), [
  { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38 },
  { lng: 139.7671, lat: 35.6812, distance: 5200, heading: 305, pitch: -42 },
  { lng: 139.7005, lat: 35.6938, distance: 5600, heading: 125, pitch: -40 },
], 'piece shots = whole-loop wide / east arc over Tokyo Station / west arc over Shinjuku');
for (const r of tl072.RECIPES) {
  if (r.id !== 'exp072-running-line' && r.id !== 'exp072-spike-line') assert.equal(r.performance?.yamanoteLine, undefined, `${r.id} must not set yamanoteLine`);
}
// The pulse clock: one comb phase + head #0's arc position.
const pulse072 = (t) => JSON.parse(JSON.stringify(tl072.linePulseAt(t, cfg072)));
assert.deepEqual(pulse072(0), { phaseM: 0, headM: 0 });
assert.deepEqual(pulse072(5), { phaseM: 2500, headM: 2500 }, 'at 5 s the comb has travelled 2,500 m at 500 m/s');
assert.ok(Math.abs(tl072.linePulseAt(4307 / 500, cfg072).phaseM) < 1e-6, 'the phase wraps at exactly one spacing');
assert.ok(Math.abs(tl072.linePulseAt(34457 / 500, cfg072).headM) < 1e-6, 'head #0 circuits the ring in 68.914 s and wraps to arc 0');
assert.equal(tl072.stageFrame(exp072, 5).linePulsePhase, 2500, 'stageFrame publishes the phase');
assert.equal(tl072.stageFrame(exp072, 5).linePulseHead, 2500, 'stageFrame publishes head #0');
assert.equal(tl072.stageFrame(tl072.RECIPES.find(r => r.id === 'exp039-volume-ridge'), 5).linePulsePhase, undefined, 'control recipe exposes no line state');
// Session 2: the pulse clock is CONTINUOUS across the camera
// loop (30 s) — session 1 fed it the loop-reduced elapsed, so
// head #0 reset to arc 0 at every wrap and could never pass
// 15,000 m (Mejiro). At 35 s the head must stand at 17,500 m
// of arc, not 2,500; at 75 s it has lapped once (37,500 mod
// 34,457 = 3,043); and the comb phase must advance smoothly
// through the 30 s wrap (50 m of travel in 0.1 s, no jump).
assert.equal(tl072.stageFrame(exp072, 35).linePulseHead, 17500, 'the pulse clock runs on continuous time: at 35 s head #0 is at 17,500 m, past the camera-loop wrap');
assert.equal(tl072.stageFrame(exp072, 75).linePulseHead, 3043, 'head #0 laps the ring on continuous time (75 s -> 37,500 m -> arc 3,043)');
assert.ok(Math.abs((tl072.stageFrame(exp072, 30.05).linePulsePhase - tl072.stageFrame(exp072, 29.95).linePulsePhase) - 50) < 1e-6, 'the comb phase is continuous through the camera-loop wrap (no 30 s teleport)');
// The station readout law (lineStationAt over the baked
// table): one designated head, monotone advance, one wrap.
assert.equal(tl072.lineStationAt(0, data072.YAMANOTE_STATIONS), '品川', 'arc 0 names Shinagawa');
assert.equal(tl072.lineStationAt(27737.8, data072.YAMANOTE_STATIONS), '神田', 'just short of Tokyo arc names Kanda');
assert.equal(tl072.lineStationAt(27737.9, data072.YAMANOTE_STATIONS), '東京', 'at Tokyo arc the readout names Tokyo (the sequence CHECK 1 could never see)');
assert.equal(tl072.lineStationAt(34456, data072.YAMANOTE_STATIONS), '高輪ゲートウェイ', 'the last station before the wrap');
{
  // Monotonicity over two full laps at 0.05 s sampling: the
  // station index never decreases except at the single wrap
  // per lap (index 29 -> 0 as head #0 crosses arc 0).
  const idx072 = (t) => data072.YAMANOTE_STATIONS.findIndex(s => s.name === tl072.lineStationAt(tl072.linePulseAt(t, cfg072).headM, data072.YAMANOTE_STATIONS));
  let prev = idx072(0), wraps = 0;
  for (let t = 0.05; t <= 140; t += 0.05) {
    const cur = idx072(t);
    if (cur < prev) { wraps++; assert.equal(prev, 29, 'the only backward step is the lap wrap'); assert.equal(cur, 0, 'the wrap lands on Shinagawa'); }
    prev = cur;
  }
  assert.equal(wraps, 2, 'two laps in 140 s wrap exactly twice');
}
// The dataset, verbatim from the gate's assembly: the ring is
// 34.46 km of real track, closed, resampled to <= 25 m; the
// stations are the gate's canonical 30 in outer-loop order.
const meta072 = data072.RAIL_META;
assert.equal(meta072.ringLengthM, cfg072.ringLengthM, 'meta ring length = the recipe ringLengthM (one source)');
assert.ok(Math.abs(meta072.ringLengthM - 34457) < 1, 'ring length 34,457 m (gate: 34.46 km; JR official 34.5 km)');
assert.equal(meta072.ringCount, 1724);
assert.equal(data072.YAMANOTE_RING.length, 1724 * 2);
assert.ok(Math.abs(meta072.chuoLengthM - 10167.3) < 1, 'Chuo segment 10,167 m (session 1 check: 10.17 km; JR official 10.3 km)');
assert.equal(meta072.chuoCount, 510);
assert.equal(data072.CHUO_SEGMENT.length, 510 * 2);
{
  const ring = data072.YAMANOTE_RING;
  assert.ok(Math.abs(ring[0] - ring[ring.length - 2]) < 0.011 && Math.abs(ring[1] - ring[ring.length - 1]) < 0.011, 'the ring seam closes (last vertex = first, to bake rounding)');
  let maxGap = 0, sum = 0;
  for (let i = 1; i < ring.length / 2; i++) {
    const g = Math.hypot(ring[i * 2] - ring[(i - 1) * 2], ring[i * 2 + 1] - ring[(i - 1) * 2 + 1]);
    maxGap = Math.max(maxGap, g); sum += g;
  }
  assert.ok(maxGap <= 25.0, `ring vertex spacing <= 25 m (max ${maxGap.toFixed(1)})`);
  assert.ok(Math.abs(sum - meta072.ringLengthM) < 30, 'the baked vertices sum to the ring length');
  const st = data072.YAMANOTE_STATIONS;
  assert.equal(st.length, 30, '30 stations');
  assert.deepEqual(JSON.parse(JSON.stringify(st.map(s => s.name))), ['品川', '大崎', '五反田', '目黒', '恵比寿', '渋谷', '原宿', '代々木', '新宿', '新大久保', '高田馬場', '目白', '池袋', '大塚', '巣鴨', '駒込', '田端', '西日暮里', '日暮里', '鶯谷', '上野', '御徒町', '秋葉原', '神田', '東京', '有楽町', '新橋', '浜松町', '田町', '高輪ゲートウェイ'], 'the canonical outer-loop order (the gate record)');
  assert.equal(st[0].arcM, 0, 'Shinagawa is arc 0 (the baked direction starts there)');
  for (let i = 1; i < st.length; i++) assert.ok(st[i].arcM > st[i - 1].arcM, 'station arcs strictly ascend in travel order');
  assert.ok(st[st.length - 1].arcM < meta072.ringLengthM, 'the last station sits inside the ring');
  // The Chuo segment runs from Tokyo (east of the anchor) to
  // Shinjuku (west): its first vertex is ~2.9 km east, its last
  // ~3.3 km west of the anchor.
  const seg = data072.CHUO_SEGMENT;
  assert.ok(seg[0] > 2500 && seg[0] < 3300, 'Chuo starts east of the anchor (Tokyo)');
  assert.ok(seg[seg.length - 2] < -2900 && seg[seg.length - 2] > -3700, 'Chuo ends west of the anchor (Shinjuku)');
}
// Framing registration under the calibrated projector (projCal,
// K = 1.25): the whole ring at the wide framing holds the
// calibrated margin — the spike's condition 3, offline numbers
// (0.768, 0.715) from the EPSG:6677 analysis.
const projCal072 = (cam, east, north, h) => {
  const kx = 111320 * Math.cos(meta072.anchorLat * Math.PI / 180);
  const tx = (cam.lng - meta072.anchorLng) * kx, ty = (cam.lat - meta072.anchorLat) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: east - E.x, y: north - E.y, z: h - E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return { fx: 99, fy: 99 };
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
{
  const wide = exp072.performance.shots[0].camera;
  let worstX = 0, worstY = 0;
  const ring = data072.YAMANOTE_RING;
  for (let i = 0; i < ring.length / 2; i++) {
    const p = projCal072(wide, ring[i * 2], ring[i * 2 + 1], cfg072.heightM);
    worstX = Math.max(worstX, Math.abs(p.fx)); worstY = Math.max(worstY, Math.abs(p.fy));
  }
  assert.ok(worstX <= 0.8 && worstY <= 0.8, `wide: the whole ring holds the calibrated margin (worst ${worstX.toFixed(3)}, ${worstY.toFixed(3)} <= 0.8)`);
  assert.ok(Math.abs(worstX - 0.768) < 0.03 && Math.abs(worstY - 0.715) < 0.03, `wide: the extents reproduce the offline EPSG:6677 analysis (0.768, 0.715) — got (${worstX.toFixed(3)}, ${worstY.toFixed(3)})`);
}
// Viewer + desc wiring (source contracts). The tileset skip
// list must NOT name yamanoteLine — the fabric is drawn.
assert.ok(!viewer.includes('yamanoteLine ? []'), 'yamanoteLine is absent from the tileset skip list (the line threads the real fabric)');
assert.ok(viewer.includes('view.registerMesh("yamanoteLine", YamanoteLineDesc as any)'), 'viewer registers the line desc');
assert.ok(viewer.includes('lineMesh.ref.setPulse(frame.linePulsePhase)'), 'viewer drives the desc with the published phase');
assert.ok(viewer.includes('© OpenStreetMap contributors（ODbL）'), 'the caption carries the OSM attribution in its source line (ODbL)');
assert.ok(viewer.includes(' · line head '), 'the probe publishes the line head state');
const desc072 = read('src/yamanoteLineMesh.ts');
for (const marker of ['attribute float aArc;', 'headDist(vArc, 1.0)', 'headDist(vArc, -1.0)', 'depthTest: true', 'o.tint ?? DEFAULT_TINT', 'const DEFAULT_TINT: [number, number, number] = [0.023, 0.354, 0];', 'setPulse(phaseM: number)', 'CHUO_SEGMENT', 'YAMANOTE_RING']) assert.ok(desc072.includes(marker), `desc: ${marker}`);
assert.ok(viewer.includes('lineStationAt(frame.linePulseHead ?? 0, YAMANOTE_STATIONS)'), 'viewer reads the station through the shared lineStationAt law');
console.log('PASS: EXP-072 running line (spike retained as the session-1 take — one line, one framing, chuo off, 60 m, written tint at base 0.62 / pulse 1.5; session 2: ribbon lowered to 45 m (corridor max 39.3 m + margin), tint solved displayed-first through chain C — written (0.023, 0.354, 0) displays (127, 189, 88), head x2.4 displays (172, 221, 134) and stays green; pulse clock CONTINUOUS across the 30 s camera loop (head 17,500 m at 35 s, lap wrap pinned, phase continuous through the wrap) and the station law monotone over two laps with 東京 reachable; dataset verbatim from the gate assembly — ring 34,457 m closed, <= 25 m spacing, 30 stations in canonical outer-loop order, Chuo 10,167 m Tokyo->Shinjuku; wide framing under projCal worst (0.768, 0.715) within 0.8, reproducing the offline analysis; tilesets drawn, viewer + desc wiring, OSM attribution in the caption)');

// EXP-073『編集の火花』(queue 8 draw 3): the subject is a
// PROCESS — one year of OpenStreetMap edits in the EXP-039
// field replayed as decaying sparks over the real fabric.
// The dataset (src/editSparks.ts, baked by
// scripts/build_edit_sparks.py from the gate's saved Overpass
// adiff extracts) holds HUMAN edits only: the PLATEAU import
// account's edits are excluded and disclosed, relation edits
// carry no position and are excluded — both counts baked into
// EDIT_SPARK_META and asserted here against the gate record.
const tl073 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, sparkClockAt, sparkViewAt, RECIPES, PLACES});');
const data073 = vm.runInNewContext(stripTypeScriptTypes(read('src/editSparks.ts')).replaceAll('export ', '') + '\n({EDIT_SPARK_META, SPARK_POSITIONS, SPARK_BIRTH});');
const exp073 = tl073.RECIPES.find(r => r.id === 'exp073-edit-sparks');
assert.ok(exp073, 'exp073 recipe exists');
assert.equal(exp073.experiment, 'EXP-073');
assert.equal(exp073.place, 'tokyo');
assert.equal(exp073.time, 'night', 'the spark identity needs the night preset (EXP-030/047)');
assert.ok(exp073.title.includes('編集の火花'), 'title names the piece');
const cfg073 = exp073.performance.editSparks;
assert.deepEqual(JSON.parse(JSON.stringify(cfg073)), { loopSec: 30, tauSec: 0.6, heightM: 60, sizeM: 45, peak: 1.5, tint: [1.2, 0.22, 0], startISO: '2025-12-01', viewNearM: 3400, viewFarM: 9500, closePeak: 1.25 }, 'piece config = EXP-073.md session-1 design + session-2 view law (year -> 30 s loop; tau 0.6 s decay; 60 m display layer; 45 m sprites; tint solved displayed-first through chain C — written (1.2, 0.22, 0) at peak 1.5 displays hot pale gold at the core, grading to burnt orange down the decay; the view law anchors at the two shot distances — near 3,400 m / far 9,500 m, close peak 1.25)');
assert.deepEqual(JSON.parse(JSON.stringify(exp073.performance.shots.map(s => s.camera))), [
  { lng: 139.7671, lat: 35.6812, distance: 9500, heading: 315, pitch: -45 },
  { lng: 139.7671, lat: 35.6812, distance: 3400, heading: 315, pitch: -48 },
  { lng: 139.7671, lat: 35.6812, distance: 9500, heading: 315, pitch: -45 },
], 'piece shots = field wide / station close / field wide');
assert.equal(exp073.performance.shots.reduce((s, x) => s + x.durationSec, 0), cfg073.loopSec, 'the shots tile the loop the year maps onto');
for (const r of tl073.RECIPES) {
  if (r.id !== 'exp073-edit-sparks') assert.equal(r.performance?.editSparks, undefined, `${r.id} must not set editSparks`);
}
// The year clock: linear, real calendar, clamped.
assert.deepEqual((({ timeSec, dateISO, dateLabel }) => ({ timeSec, dateISO, dateLabel }))(tl073.sparkClockAt(0, cfg073)), { timeSec: 0, dateISO: '2025-12-01', dateLabel: '2025年12月1日' }, 'the year opens on 2025-12-01');
assert.equal(tl073.sparkClockAt(30 * 31 / 365, cfg073).dateISO, '2026-01-01', 'day 31 is New Year (December has 31 days)');
assert.equal(tl073.sparkClockAt(15, cfg073).dateISO, '2026-06-01', 'the loop midpoint is 2026-06-01');
assert.equal(tl073.sparkClockAt(30, cfg073).dateISO, '2026-12-01', 'the loop closes on 2026-12-01 (clamped)');
assert.equal(tl073.stageFrame(exp073, 0).sparkDate, '2025-12-01', 'stageFrame publishes the opening date');
assert.equal(tl073.stageFrame(exp073, 15).sparkTime, 15, 'stageFrame publishes the replay time');
assert.equal(tl073.stageFrame(exp073, 15).sparkDateLabel, '2026年6月1日', 'stageFrame publishes the date label');
assert.equal(tl073.stageFrame(tl073.RECIPES.find(r => r.id === 'exp039-volume-ridge'), 5).sparkTime, undefined, 'control recipe exposes no spark state');
// The session-2 view law (CHECK 1's close-shot blob): sprite
// size proportional to camera distance between the anchors
// (constant screen size), peak lerping close -> authored.
// At the far anchor and beyond, the authored values hold
// EXACTLY (the wide shot's verified read is untouched); at
// the near anchor the close values hold (45 m -> 16.1 m at
// 3,400 m, peak 1.25 — written lum 0.495, under the bloom
// threshold, on session 1's chain C).
assert.deepEqual(JSON.parse(JSON.stringify(tl073.sparkViewAt(9500, cfg073))), { sizeM: 45, peak: 1.5 }, 'view law: the far anchor returns the authored values exactly');
assert.deepEqual(JSON.parse(JSON.stringify(tl073.sparkViewAt(14000, cfg073))), { sizeM: 45, peak: 1.5 }, 'view law: beyond the far anchor clamps to the authored values');
{
  const near = tl073.sparkViewAt(3400, cfg073);
  assert.ok(Math.abs(near.sizeM - 45 * 3400 / 9500) < 1e-9 && near.peak === 1.25, `view law: the near anchor scales the sprite to 16.1 m and the peak to closePeak (got ${near.sizeM}, ${near.peak})`);
  const inner = tl073.sparkViewAt(2000, cfg073);
  assert.ok(Math.abs(inner.sizeM - near.sizeM) < 1e-9 && inner.peak === 1.25, 'view law: inside the near anchor clamps to the close values');
  const mid = tl073.sparkViewAt(6450, cfg073);
  assert.ok(Math.abs(mid.sizeM - 45 * 6450 / 9500) < 1e-9 && Math.abs(mid.peak - 1.375) < 1e-9, 'view law: the midpoint rides both lerps (30.6 m, peak 1.375)');
}
assert.deepEqual(JSON.parse(JSON.stringify((({ sparkSizeM, sparkPeak }) => ({ sparkSizeM, sparkPeak }))(tl073.stageFrame(exp073, 5)))), { sparkSizeM: 45, sparkPeak: 1.5 }, 'stageFrame publishes the authored view values in the wide shot');
{
  const f20 = tl073.stageFrame(exp073, 20);
  assert.ok(Math.abs(f20.sparkSizeM - 45 * 3400 / 9500) < 1e-9 && f20.sparkPeak === 1.25, 'stageFrame publishes the close view values at the close shot boundary');
}
assert.equal(tl073.stageFrame(tl073.RECIPES.find(r => r.id === 'exp039-volume-ridge'), 5).sparkSizeM, undefined, 'control recipe exposes no spark view state');
// The dataset, reconciled with the gate record (EXP-073.md):
// 65,616 total actions; the gate's own out-of-window echo
// count (2,835) reconciles the direct total 62,781 (the
// gate's 63,796 headline carried 1,015 further cross-window
// echoes — the bake counts each direct edit once).
const meta073 = data073.EDIT_SPARK_META;
assert.equal(meta073.anchorLng, 139.7671); assert.equal(meta073.anchorLat, 35.6812);
assert.equal(meta073.radiusM, 2800);
assert.equal(meta073.loopSec, cfg073.loopSec, 'meta loopSec = the recipe loopSec (one source)');
assert.equal(meta073.startISO, cfg073.startISO, 'meta startISO = the recipe startISO');
assert.equal(meta073.totalActions, 65616, 'the gate total, verbatim');
assert.equal(meta073.directInWindow, 62781, 'direct edits, each counted once (65,616 - 2,835 echoes)');
assert.equal(meta073.inFieldDirect, 41576, 'in-field direct node/way edits (gate 41,766 with echoes)');
assert.equal(meta073.importInField, 15627, 'the excluded PLATEAU import inside the field (gate 15,683 with echoes; 37.6% of the field)');
assert.equal(meta073.relationsHumanExcluded, 1527, 'human relation edits excluded for want of a position');
assert.equal(meta073.count, 25949, 'the spark field: human in-field edits');
assert.equal(meta073.nodeCreate + meta073.nodeModify + meta073.nodeDelete + meta073.wayCreate + meta073.wayModify + meta073.wayDelete, meta073.count, 'the type split sums to the field (published, not drawn: type wears no visual channel)');
assert.deepEqual([meta073.nodeCreate, meta073.nodeModify, meta073.nodeDelete, meta073.wayCreate, meta073.wayModify, meta073.wayDelete], [5728, 8780, 1299, 1291, 8612, 239], 'the type split, verbatim from the bake');
assert.equal(data073.SPARK_POSITIONS.length, meta073.count * 2);
assert.equal(data073.SPARK_BIRTH.length, meta073.count);
{
  const pos = data073.SPARK_POSITIONS, birth = data073.SPARK_BIRTH;
  let within300 = 0;
  for (let i = 0; i < meta073.count; i++) {
    const r = Math.hypot(pos[i * 2], pos[i * 2 + 1]);
    assert.ok(r <= 2800.2, `spark ${i} inside the field (r ${r.toFixed(1)})`);
    if (r <= 300) within300++;
    assert.ok(birth[i] >= 0 && birth[i] < 30, `birth ${i} inside the loop`);
    if (i > 0) assert.ok(birth[i] >= birth[i - 1], 'births ascend (the year plays in order)');
  }
  assert.equal(within300, 2367, 'the station knot: 2,367 edits within 300 m of Tokyo Station (the gate geography — hottest cell at the station itself)');
  // No replay day is an import spike: the densest human day
  // holds 784 births (the import's 25,741-edit day is NOT in
  // this field — separation verified in the time domain too).
  const perDay = new Array(365).fill(0);
  for (const b of birth) perDay[Math.min(364, Math.floor(b / 30 * 365))]++;
  assert.equal(Math.max(...perDay), 784, 'the densest replay day is a human day (784 edits)');
  assert.equal(perDay.reduce((s, v) => s + v, 0), meta073.count);
  // Spatial cross-check vs the gate: 412 non-empty 250 m
  // cells, top-decile share 0.437, hottest cell at the gate's
  // magnitude (871 here on rounded positions in EPSG:6677;
  // the gate's 906 was its tangent grid, echoes included).
  const cell = new Map();
  for (let i = 0; i < meta073.count; i++) {
    const k = `${Math.floor(pos[i * 2] / 250)},${Math.floor(pos[i * 2 + 1] / 250)}`;
    cell.set(k, (cell.get(k) ?? 0) + 1);
  }
  const counts = [...cell.values()].sort((a, b) => b - a);
  assert.equal(counts.length, meta073.cells, 'cell count matches META');
  assert.equal(counts.length, 412, 'the gate cell count, verbatim');
  assert.equal(counts[0], meta073.hottestCell, 'hottest cell matches META');
  const td = Math.max(1, Math.ceil(counts.length * 0.10));
  assert.ok(Math.abs(counts.slice(0, td).reduce((s, v) => s + v, 0) / meta073.count - meta073.topDecileShare) < 0.001, 'top-decile share matches META');
  assert.ok(Math.abs(meta073.topDecileShare - 0.4367) < 0.001, 'top-decile share 0.437 — the gate value');
}
// Framing registration under the calibrated projector
// (projCal, K = 1.25): the wide holds the WHOLE field circle
// (the sparks' extent) and the close holds the station disc.
const projCal073 = (cam, east, north, h) => {
  const kx = 111320 * Math.cos(meta073.anchorLat * Math.PI / 180);
  const tx = (cam.lng - meta073.anchorLng) * kx, ty = (cam.lat - meta073.anchorLat) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: east - E.x, y: north - E.y, z: h - E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return { fx: 99, fy: 99 };
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
{
  const wide = exp073.performance.shots[0].camera, close = exp073.performance.shots[1].camera;
  let wx = 0, wy = 0;
  for (let i = 0; i < meta073.count; i++) {
    const p = projCal073(wide, data073.SPARK_POSITIONS[i * 2], data073.SPARK_POSITIONS[i * 2 + 1], cfg073.heightM);
    wx = Math.max(wx, Math.abs(p.fx)); wy = Math.max(wy, Math.abs(p.fy));
  }
  assert.ok(wx <= 0.8 && wy <= 0.8, `wide: every spark holds the calibrated margin (worst ${wx.toFixed(3)}, ${wy.toFixed(3)} <= 0.8)`);
  assert.ok(Math.abs(wx - 0.571) < 0.03 && Math.abs(wy - 0.738) < 0.03, `wide: the spark-set extents (0.571, 0.738) sit inside the offline circle bound (0.571, 0.782) — got (${wx.toFixed(3)}, ${wy.toFixed(3)})`);
  let cx = 0, cy = 0;
  for (let i = 0; i < meta073.count; i++) {
    const e = data073.SPARK_POSITIONS[i * 2], n = data073.SPARK_POSITIONS[i * 2 + 1];
    if (Math.hypot(e, n) > 1000) continue;
    const p = projCal073(close, e, n, cfg073.heightM);
    cx = Math.max(cx, Math.abs(p.fx)); cy = Math.max(cy, Math.abs(p.fy));
  }
  assert.ok(cx <= 0.8 && cy <= 0.8, `close: the station disc (r 1,000 m) holds the calibrated margin (worst ${cx.toFixed(3)}, ${cy.toFixed(3)} <= 0.8)`);
  assert.ok(Math.abs(cx - 0.574) < 0.03 && Math.abs(cy - 0.790) < 0.03, `close: the extents reproduce the offline analysis (0.574, 0.790) — got (${cx.toFixed(3)}, ${cy.toFixed(3)})`);
}
// Viewer + desc wiring (source contracts). The tileset skip
// list must NOT name editSparks — the fabric is drawn.
assert.ok(!viewer.includes('editSparks ? []'), 'editSparks is absent from the tileset skip list (the sparks flash over the real fabric)');
assert.ok(viewer.includes('view.registerMesh("editSparks", EditSparksDesc as any)'), 'viewer registers the spark desc');
assert.ok(viewer.includes('sparkMesh.ref.setTime(frame.sparkTime)'), 'viewer drives the desc with the published replay time');
assert.ok(viewer.includes('sparkMesh.ref.setView(frame.sparkSizeM, frame.sparkPeak)'), 'viewer drives the desc with the frame view pair (session 2)');
assert.ok(viewer.includes('© OpenStreetMap contributors（ODbL）'), 'the caption carries the OSM attribution in its source line (ODbL)');
assert.ok(viewer.includes('PLATEAUインポート ${EDIT_SPARK_META.importInField}件'), 'the caption discloses the excluded PLATEAU import by its baked count (the gate condition)');
assert.ok(viewer.includes('位置のないリレーション ${EDIT_SPARK_META.relationsHumanExcluded}件は除く'), 'the caption discloses the excluded relation edits by their baked count');
assert.ok(viewer.includes('1秒＝約12日で1年を再生'), 'the caption states the time mapping');
assert.ok(viewer.includes(' · spark '), 'the probe publishes the spark date');
const desc073 = read('src/editSparksMesh.ts');
for (const marker of ['attribute float aBirth;', 'exp(-age / uTau)', 'depthTest: true', 'setTime(sec: number)', 'setView(sizeM: number, peak: number)', 'SPARK_POSITIONS', 'SPARK_BIRTH', 'o.tint ?? DEFAULT_TINT', 'const DEFAULT_TINT: [number, number, number] = [1.2, 0.22, 0];']) assert.ok(desc073.includes(marker), `desc: ${marker}`);
console.log('PASS: EXP-073 edit sparks (dataset reconciled with the gate — 65,616 actions, direct 62,781 counted once, field 41,576, import 15,627 excluded and disclosed, relations 1,527 excluded for want of a position, sparks 25,949 human edits; geography verbatim — 412 cells, top-decile 0.437, station knot 2,367 within 300 m, densest day a human 784; the year clock linear and calendar-true (2025-12-01 -> 2026-12-01 over 30 s, midpoint 2026-06-01); colour one amber solved displayed-first through chain C (core (251,198,153) at lum 0.619 just over the bloom threshold, tail grading to (158,81,31)); session-2 view law — size proportional to camera distance between the 3,400 m / 9,500 m anchors (45 m -> 16.1 m, constant screen size), peak lerping 1.25 -> 1.5 (close written lum 0.495 under the bloom threshold, core (247,190,143)), the wide values exact at and beyond the far anchor; framing under projCal — wide holds every spark (set 0.571, 0.738 within the circle bound 0.782), close holds the station disc (0.574, 0.790); tilesets drawn, viewer + desc wiring, ODbL attribution + import disclosure in the caption)');

// EXP-075 contract: 『器と住人』 (the Whereabouts toolbox's
// adopted seed, gate passed in EXP-075.md) — the flat class map
// on the field's REAL 町丁目 polygons. The clock is the family's
// assembly clock (stage.ts's storeysMapAt, published as the
// townMap* fields), the class rule is stage.ts's townClassOf
// (volume per resident; a zero-population town's ratio is
// unbounded — the top class), the data module is the gate census
// baked verbatim by scripts/build_town_areas.py (262 towns, the
// eligible 173 ranked, 67 no-census + 22 rim-cut towns dark),
// the desc is the family's flat-map form on ear-clipped real
// polygons (src/townMapMesh.ts), and — unlike the storeysMap
// family — the tilesets ARE drawn: the towns lie under their
// own buildings.
const tl075 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, townClassOf, storeysMapAt, RECIPES, PLACES});');
const data075 = vm.runInNewContext(stripTypeScriptTypes(read('src/townAreas.ts')).replaceAll('export ', '') + '\n({TOWN_AREAS, TOWN_META});');
const exp075 = tl075.RECIPES.find(r => r.id === 'exp075-vessel-residents');
assert.ok(exp075, 'exp075 recipe exists');
assert.equal(exp075.experiment, 'EXP-075', 'piece belongs to EXP-075');
assert.equal(exp075.place, 'tokyo');
assert.equal(exp075.time, 'shadowpm', 'the fabric keeps the full-colour afternoon grade (the towns assemble under the real buildings)');
assert.ok(exp075.title.includes('器と住人'), 'title names the piece');
assert.ok(exp075.title.includes('1人あたりの建物量の級'), 'title states the per-resident encoding');
const cfg075 = exp075.performance.townMap;
assert.deepEqual(JSON.parse(JSON.stringify(cfg075)), { classCount: 5, thresholds: [400, 2000, 10000, 50000], shades: [0.779, 0.296, 0.148, 0.084, 0.052], startSec: 2, stepSec: 3.6, flashSec: 0.45 }, 'town config = EXP-075.md design (5 classes by volume per resident [400, 2000, 10000, 50000], the displayed-luminance ladder solved through B1 chain C for shadowpm at pitch -40 — session 2 widened it to x0.62 per step with the hollow end at 0.089 — the family assembly clock)');
assert.equal(exp075.performance.shots.reduce((s, x) => s + x.durationSec, 0), 24, 'the shots tile the 24 s loop');
assert.deepEqual(JSON.parse(JSON.stringify(exp075.cameraOverride)), { lng: 139.7671, lat: 35.6812, distance: 10500, heading: 0, pitch: -40 }, 'cameraOverride = the mesh anchor (Tokyo Station) at the wide keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp075.performance.shots.map(s => s.camera))), [
  { lng: 139.7671, lat: 35.6812, distance: 10500, heading: 0, pitch: -40 },
  { lng: 139.76696, lat: 35.68148, distance: 2400, heading: 0, pitch: -40 },
  { lng: 139.78575, lat: 35.66779, distance: 2800, heading: 0, pitch: -40 },
], 'shots = wide / hollow-core close (丸の内1丁目) / inhabited-island close (佃2丁目)');
for (const r of tl075.RECIPES) {
  if (r.id !== 'exp075-vessel-residents') assert.equal(r.performance?.townMap, undefined, `${r.id} must not set townMap`);
}
// The class rule: the emblem pair at the two poles, the
// zero-population case, the threshold boundary, invalid input.
assert.equal(tl075.townClassOf(10, 1540768.8, cfg075.thresholds), 4, 'Marunouchi 1-chome: 1,540,769 m3/person — the top class');
assert.equal(tl075.townClassOf(0, null, cfg075.thresholds), 4, 'a zero-population town takes the top class (its ratio is unbounded)');
assert.equal(tl075.townClassOf(10374, 228.3, cfg075.thresholds), 0, 'Tsukuda 2-chome: 228 m3/person — the inhabited pole');
assert.equal(tl075.townClassOf(6132, 387.7, cfg075.thresholds), 0, 'Shinkawa 2-chome at 388 still falls in class 0');
assert.equal(tl075.townClassOf(100, 400, cfg075.thresholds), 1, 'the threshold itself belongs to the upper class (meet-or-exceed)');
assert.equal(tl075.townClassOf(-1, 100, cfg075.thresholds), -1, 'invalid population is no class');
assert.equal(tl075.townClassOf(100, null, cfg075.thresholds), -1, 'a resident town with no ratio is no class');
// The assembly clock, through stageFrame: empty, then the
// classes descend 4 -> 0 in 3.6 s steps from 2 s, the flash
// rides each entry, the hold begins only after the last class's
// own step, and the wrap is exact.
const frame075 = (t) => tl075.stageFrame(exp075, t);
assert.equal(frame075(0).townMapPhase, 'empty');
assert.equal(frame075(0).townMapStep, 0);
assert.equal(frame075(0).townMapMinClass, 5, 'nothing is on the map before the first reveal');
assert.deepEqual([frame075(2).townMapStep, frame075(2).townMapMinClass, frame075(2).townMapFlashClass], [1, 4, 4], 'the hollow class enters first, flashing');
assert.deepEqual([frame075(5.6).townMapStep, frame075(5.6).townMapMinClass], [2, 3]);
assert.deepEqual([frame075(16.4).townMapStep, frame075(16.4).townMapMinClass], [5, 0], 'the inhabited class enters last');
assert.equal(frame075(19).townMapPhase, 'assemble', 'the last class keeps its own entry step');
assert.equal(frame075(20).townMapPhase, 'hold');
assert.equal(frame075(24).townMapPhase, 'empty', 'the wrap resets to darkness');
assert.equal(tl075.stageFrame(tl075.RECIPES.find(r => r.id === 'exp039-volume-ridge'), 5).townMapStep, undefined, 'control recipe exposes no town state');
// The dataset, verbatim from the gate census: 262 towns, the
// ranked 173, the dark 89 split by reason, the emblem facts of
// EXP-075.md, and every baked class the rule's own output.
const towns075 = data075.TOWN_AREAS;
const meta075 = data075.TOWN_META;
assert.equal(towns075.length, 262, '262 towns have land in the circle');
assert.equal(meta075.eligibleCount, 173, 'the ranking field is 173 towns');
assert.equal(meta075.eligibleVolTotal, 225285002, 'eligible building volume (the gate sum)');
assert.equal(meta075.eligiblePopTotal, 166712, 'eligible resident population (the gate sum)');
assert.deepEqual(JSON.parse(JSON.stringify(meta075.nearZero)), { count: 22, volSharePct: 35.4, pop: 224 }, 'the hollow core: 22 towns, 35.4% of the volume, 224 residents');
assert.deepEqual(JSON.parse(JSON.stringify(meta075.emblems)), {
  marunouchi1: { area: '丸の内1丁目', pop: 10, vol: 15407688, vpr: 1540769 },
  tsukuda2: { area: '佃2丁目', pop: 10374, vol: 2368907, vpr: 228 },
  otemachi1: { area: '大手町1丁目', pop: 0, vol: 13354352 },
  uchisaiwaicho1: { area: '内幸町1丁目', pop: 1, vol: 4715067 },
}, 'the emblems are the gate record numbers');
assert.deepEqual(JSON.parse(JSON.stringify(meta075.thresholds)), JSON.parse(JSON.stringify(cfg075.thresholds)), 'meta thresholds = recipe thresholds');
assert.deepEqual(JSON.parse(JSON.stringify(meta075.shades)), JSON.parse(JSON.stringify(cfg075.shades)), 'meta shades = recipe shades (the build script solved them; the recipe is the desc source)');
assert.deepEqual(JSON.parse(JSON.stringify(meta075.ladderTargets)), [0.6, 0.372, 0.231, 0.143, 0.089], 'ladder targets are displayed relative luminances, geometric x0.62 (session 2: widened from x0.70, class 0 unchanged, the hollow end darker at 0.089)');
for (let k = 0; k < 4; k++) assert.ok(Math.abs(meta075.ladderTargets[k + 1] / meta075.ladderTargets[k] - 0.62) < 0.01, 'ladder steps are geometric');
for (let k = 0; k < 4; k++) assert.ok(cfg075.shades[k] > cfg075.shades[k + 1], 'shades strictly decrease: class 0 (the inhabited pole) is the brightest');
{
  const counts = [0, 0, 0, 0, 0];
  let darkNo = 0, darkRim = 0, parts = 0, volSum = 0, popSum = 0;
  for (const a of towns075) {
    parts += a.parts.length;
    for (const p of a.parts) assert.equal(p.holes.length, 0, `${a.area}: this dataset has no hole rings`);
    if (a.dark === 1) {
      assert.equal(a.cls, -1, `${a.area}: a dark town carries no class`);
      if (a.darkReason === 'nocensus') darkNo++;
      else if (a.darkReason === 'rim') darkRim++;
      else assert.fail(`${a.area}: unknown dark reason ${a.darkReason}`);
      continue;
    }
    assert.equal(a.cls, tl075.townClassOf(a.pop, a.vpr, cfg075.thresholds), `${a.area}: baked class = the rule's output`);
    counts[a.cls]++;
    volSum += a.vol;
    popSum += a.pop;
  }
  assert.deepEqual(counts, [18, 81, 34, 14, 26], 'class counts under [400, 2000, 10000, 50000] (class 0 holds all 14 residential towns; class 4 holds 20 of the 22 near-zero towns)');
  assert.deepEqual(JSON.parse(JSON.stringify(meta075.classCounts)), counts, 'meta class counts = recomputed counts');
  assert.equal(darkNo, 67, '67 towns have a population but no building census');
  assert.equal(darkRim, 22, '22 rim-cut towns are excluded from ranking');
  assert.equal(parts, 265, '265 polygon parts over the 262 towns');
  assert.equal(volSum, meta075.eligibleVolTotal, 'the classed towns sum to the eligible volume');
  assert.equal(popSum, meta075.eligiblePopTotal, 'the classed towns sum to the eligible population');
  const byArea = Object.fromEntries(towns075.map(a => [a.area, a]));
  assert.equal(byArea['丸の内1丁目'].cls, 4);
  assert.equal(byArea['佃2丁目'].cls, 0);
  assert.equal(byArea['大手町1丁目'].vpr, null, 'a zero-population town bakes no ratio');
  assert.equal(towns075.filter(a => a.dark === 0 && a.pop === 0).length, 11, '11 ranked towns have exactly 0 residents');
}
// The caption's cumulative table, recomputed with the viewer's
// own loop (for each reveal step, the ranked towns whose class
// meets the entering class) and pinned row by row. EXP-075
// CHECK 1 read a step-1 caption of 9 towns / 23.5% / 4 residents
// against the doc's 26 / 34.9% / 155; the reconciliation
// (EXP-075.md) recomputed from this baked census — and from the
// deployed bundle — and the shipped table IS the doc's table,
// while no subset of the census yields the screen triple. This
// pin keeps the table, the data and the doc from ever drifting
// apart silently again.
{
  const rows075 = [];
  for (let step = 1; step <= cfg075.classCount; step++) {
    const entering = cfg075.classCount - step;
    let cumAreas = 0, cumVol = 0, cumPop = 0;
    for (const a of towns075) {
      if (a.dark === 1) continue;
      if (tl075.townClassOf(a.pop, a.vpr, cfg075.thresholds) >= entering) { cumAreas++; cumVol += a.vol; cumPop += a.pop; }
    }
    rows075.push([cumAreas, cumVol, cumPop, Math.round(1000 * cumVol / meta075.eligibleVolTotal) / 10]);
  }
  assert.deepEqual(rows075, [
    [26, 78709337, 155, 34.9],
    [40, 98224352, 978, 43.6],
    [74, 136048635, 11919, 60.4],
    [155, 209003205, 109421, 92.8],
    [173, 225285002, 166712, 100],
  ], 'the caption table: descending accumulation over the ranked towns (step 1 = the hollow class alone: 26 towns, 34.9% of the volume, 155 residents)');
  assert.ok(viewer.includes('if (townClassOf(area.pop, area.vpr, tmCfg.thresholds) >= entering)'), 'viewer builds the caption table with the class rule over the ranked towns');
}
// Framing registration under the calibrated projector (the
// lab's projCal, K = 1.25, in anchor-relative east/north
// metres; baked rings arrive as x = -east, z = +north, tile
// tops at h = 1.2).
const projCal075 = (cam, east, north, h) => {
  const kx = 111320 * Math.cos(35.6812 * Math.PI / 180);
  const tx = (cam.lng - 139.7671) * kx, ty = (cam.lat - 35.6812) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: east - E.x, y: north - E.y, z: h - E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return { fx: 99, fy: 99 };
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
{
  const worst075 = (cam, areas) => {
    let w = 0;
    for (const a of areas) for (const p of a.parts) for (const [x, z] of p.ring) {
      const q = projCal075(cam, -x, z, 1.2);
      w = Math.max(w, Math.abs(q.fx), Math.abs(q.fy));
    }
    return w;
  };
  const wide = exp075.performance.shots[0].camera;
  const wElig = worst075(wide, towns075.filter(a => a.dark === 0));
  assert.ok(wElig <= 0.8 && Math.abs(wElig - 0.634) < 0.01, `wide: every ranked town holds the calibrated margin (worst ${wElig.toFixed(3)} ~ 0.634 <= 0.8)`);
  const wAll = worst075(wide, towns075);
  assert.ok(wAll <= 0.8 && Math.abs(wAll - 0.785) < 0.01, `wide: the full drawn set, rim polygons included, holds the margin (worst ${wAll.toFixed(3)} ~ 0.785 <= 0.8)`);
  const byArea = Object.fromEntries(towns075.map(a => [a.area, a]));
  const wCore = worst075(exp075.performance.shots[1].camera, [byArea['丸の内1丁目'], byArea['大手町1丁目']]);
  assert.ok(wCore <= 0.8 && Math.abs(wCore - 0.650) < 0.01, `core close: the emblem pair's full extents hold the margin (worst ${wCore.toFixed(3)} ~ 0.650)`);
  const wIsl = worst075(exp075.performance.shots[2].camera, [byArea['佃2丁目'], byArea['月島3丁目']]);
  assert.ok(wIsl <= 0.8 && Math.abs(wIsl - 0.747) < 0.01, `island close: the emblem pair's full extents hold the margin (worst ${wIsl.toFixed(3)} ~ 0.747)`);
  // Session 2's rim walls rise to 12 m on the same rings (the
  // desc insets them 0.35 m, so the true rings are the
  // conservative bound): their tops hold the same margin.
  const worstRim075 = (cam, areas) => {
    let w = 0;
    for (const a of areas) for (const p of a.parts) for (const [x, z] of p.ring) {
      const q = projCal075(cam, -x, z, 12);
      w = Math.max(w, Math.abs(q.fx), Math.abs(q.fy));
    }
    return w;
  };
  const rAll = worstRim075(wide, towns075);
  assert.ok(rAll <= 0.8 && Math.abs(rAll - 0.782) < 0.01, `wide: rim tops at 12 m hold the margin (worst ${rAll.toFixed(3)} ~ 0.782 <= 0.8)`);
  const rCore = worstRim075(exp075.performance.shots[1].camera, [byArea['丸の内1丁目'], byArea['大手町1丁目']]);
  assert.ok(rCore <= 0.8 && Math.abs(rCore - 0.660) < 0.01, `core close: rim tops at 12 m hold the margin (worst ${rCore.toFixed(3)} ~ 0.660 <= 0.8)`);
  const rIsl = worstRim075(exp075.performance.shots[2].camera, [byArea['佃2丁目'], byArea['月島3丁目']]);
  assert.ok(rIsl <= 0.8 && Math.abs(rIsl - 0.736) < 0.01, `island close: rim tops at 12 m hold the margin (worst ${rIsl.toFixed(3)} ~ 0.736 <= 0.8)`);
}
// Viewer + desc wiring (source contracts). The tileset skip
// list must NOT name townMap — the fabric is drawn.
assert.ok(!viewer.includes('townMap ? []'), 'townMap is absent from the tileset skip list (the towns lie under their own buildings)');
assert.ok(viewer.includes('view.registerMesh("townMap", TownMapDesc as any)'), 'viewer registers the town desc');
assert.ok(viewer.includes('townMap: { thresholds: tmCfg.thresholds, shades: tmCfg.shades, flashSec: tmCfg.flashSec }'), 'viewer hands the recipe thresholds/shades to the desc');
assert.ok(viewer.includes('townMapMesh.ref.setReveal(frame.townMapMinClass, frame.townMapFlashClass, frame.townMapStepElapsed)'), 'viewer drives the desc with the published reveal state');
assert.ok(viewer.includes('常住人口 令和2年国勢調査 小地域（e-Stat）'), 'the caption names the resident population and its census (never daytime presence)');
assert.ok(viewer.includes('町丁目の結合 Re:Earth Whereabouts'), 'the caption credits the join route (the toolbox attribution discipline)');
assert.ok(viewer.includes('建物センサスのない区域と縁で切れる区域は暗いまま'), 'the caption carries the dark-town honesty line in every frame');
assert.ok(viewer.includes(' · town '), 'the probe publishes the town state');
const desc075 = read('src/townMapMesh.ts');
for (const marker of ['ShapeUtils.triangulateShape', 'setReveal(minClass: number, flashClass: number, flashAge: number)', 'TOWN_AREAS', 'uMinClass', 'uFlashClass', 'uWallHeight', 'DEFAULT_WALL_HEIGHT', 'insetWallRing']) assert.ok(desc075.includes(marker), `desc: ${marker}`);
console.log('PASS: EXP-075 vessel and residents (townClassOf: the emblem poles, zero-population to the top class, meet-or-exceed boundaries; assembly clock shared with EXP-050 — descending, accumulating, hold after the last step, exact wrap; dataset verbatim from the gate census — 262 towns, 173 ranked, volume 225,285,002 m3, residents 166,712, classes [18, 81, 34, 14, 26] under [400, 2000, 10000, 50000], dark 67 no-census + 22 rim, emblems 丸の内1丁目 15,407,688 m3 / 10 residents vs 佃2丁目 10,374 residents / 228 m3 per person, the near-zero 22 holding 35.4% on 224 residents; the caption table pinned row by row (step 1 = 26 towns / 34.9% / 155 residents, descending to the full 173 / 166,712); ladder solved in displayed terms [0.600/0.372/0.231/0.143/0.089 -> 0.779/0.296/0.148/0.084/0.052] (session 2: x0.62 steps, class 0 brightest); session-2 rim walls at 12 m on 0.35 m-inset rings, tops still at 1.2 m; framing under projCal: wide worst 0.634 ranked / 0.785 full set at tile height, rim tops 0.782, core pair 0.650 / rim 0.660, island pair 0.747 / rim 0.736; tilesets drawn, viewer + desc wiring)');

// EXP-077『濠と線路』(queue 9, the EXP-076 gate's re-specified
// seed): the subject is a BARRIER PORTRAIT — 11 real walk
// routes (Whereabouts /v1/jp-route, the gate's cache, baked by
// scripts/build_bend_routes.py) drawn as luminous ribbons over
// the night fabric, each paired with its straight-line ghost
// (derived by the desc from the route's own endpoints). The
// staging law is stage.ts's bendGroupAt (published as bendPhase
// / bendEmphasis): groups assemble in the wide, then hold act
// emphases. The gate's specified form (a field-wide detour
// index map) was REJECTED by measurement — this piece is the
// narrower truth the gate returned (EXP-076.md).
const tl077 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, bendGroupAt, bendTaperAt, RECIPES, PLACES});');
const data077 = vm.runInNewContext(stripTypeScriptTypes(read('src/bendRoutes.ts')).replaceAll('export ', '') + '\n({BEND_META, BEND_ROUTES});');
const exp077 = tl077.RECIPES.find(r => r.id === 'exp077-bend-routes');
assert.ok(exp077, 'exp077 recipe exists');
assert.equal(exp077.experiment, 'EXP-077');
assert.equal(exp077.place, 'tokyo');
assert.equal(exp077.time, 'night', 'the line identity needs the night preset (EXP-030/047)');
assert.ok(exp077.title.includes('濠と線路'), 'title names the piece');
assert.equal(tl077.PLACES.tokyo.tilesets.length, 2, 'the tokyo place draws the Chiyoda + Chuo tilesets (the field fabric is real)');
const cfg077 = exp077.performance.bendRoutes;
assert.deepEqual(JSON.parse(JSON.stringify(cfg077)), { heightM: 75, widthM: 25, routeBase: 1, ghostBase: 0.2, taperM: 300, tint: [1.0, 0.227, 0], loopSec: 30, routeCount: 11 }, 'piece config = EXP-077.md design (one 75 m plane — clears the measured 67 m corridor maximum with 8 m; 25 m ribbons; ghost at 0.20 of the route tint solved displayed-first through chain C — session 2 raised it from 0.14 for legibility over bright ground; endpoint taper 300 m, bendTaperAt)');
assert.equal(exp077.performance.shots.reduce((s, x) => s + x.durationSec, 0), cfg077.loopSec, 'the shots tile the 30 s loop (the staging law shares the timeline)');
assert.deepEqual(JSON.parse(JSON.stringify(exp077.performance.shots.map(s => s.camera))), [
  { lng: 139.7570, lat: 35.6824, distance: 5800, heading: 320, pitch: -52 },
  { lng: 139.7545, lat: 35.6852, distance: 4600, heading: 300, pitch: -46 },
  { lng: 139.7662, lat: 35.6802, distance: 3400, heading: 325, pitch: -44 },
], 'shots = field wide (assemble) / palace close / station close');
for (const r of tl077.RECIPES) {
  if (r.id !== 'exp077-bend-routes') assert.equal(r.performance?.bendRoutes, undefined, `${r.id} must not set bendRoutes`);
}
// The staging law: black at 0, groups arrive in order in the
// wide, act emphases hold, everything continuous (no jump
// anywhere in the loop, the wrap included).
const bend077 = (t) => tl077.bendGroupAt(t, cfg077);
assert.equal(bend077(0).phase, 'assemble-palace');
assert.deepEqual(JSON.parse(JSON.stringify(bend077(0).emphasis)), [0, 0, 0], 'the loop opens black — the portrait assembles');
assert.equal(bend077(6).phase, 'assemble-north');
assert.equal(bend077(6).emphasis[0], 1, 'the palace group holds full while the north arrives');
assert.equal(bend077(6).emphasis[2], 0, 'the south group has not arrived at 6 s');
assert.equal(bend077(8).phase, 'assemble-south');
assert.equal(bend077(8).emphasis[1], 1, 'the north group holds full while the south arrives');
assert.equal(bend077(15).phase, 'palace');
assert.deepEqual(JSON.parse(JSON.stringify(bend077(15).emphasis)), [1, 0.22, 0.22], 'the palace act: palace full, station groups at the floor');
assert.equal(bend077(25).phase, 'station');
assert.deepEqual(JSON.parse(JSON.stringify(bend077(25).emphasis)), [0.22, 1, 1], 'the station act: station groups full, palace at the floor');
{
  let prev = bend077(0).emphasis;
  for (let t = 0.05; t <= 30; t += 0.05) {
    const cur = bend077(t % 30).emphasis;
    for (let g = 0; g < 3; g++) assert.ok(Math.abs(cur[g] - prev[g]) <= 0.09, `emphasis is continuous (t=${t.toFixed(2)}, group ${g}: ${prev[g]} -> ${cur[g]})`);
    prev = cur;
  }
}
assert.equal(tl077.stageFrame(exp077, 15).bendPhase, 'palace', 'stageFrame publishes the beat');
assert.deepEqual(JSON.parse(JSON.stringify(tl077.stageFrame(exp077, 15).bendEmphasis)), [1, 0.22, 0.22], 'stageFrame publishes the emphasis');
assert.equal(tl077.stageFrame(tl077.RECIPES.find(r => r.id === 'exp039-volume-ridge'), 5).bendPhase, undefined, 'control recipe exposes no bend state');
// The endpoint taper law (session 2, CHECK 1 D2): width and
// fade both sit at the 0.30 floor AT the shared endpoint and
// reach full at taperM out; monotone in between; the station
// mass's own scale (300 m) is the taper length.
const taper077 = (d) => tl077.bendTaperAt(d, cfg077);
assert.deepEqual(JSON.parse(JSON.stringify(taper077(0))), { fade: 0.3, width: 0.3 }, 'taper: at the endpoint both channels sit at the 0.30 floor — the threads arrive, thinned');
const mid077 = taper077(150);
assert.ok(Math.abs(mid077.fade - 0.65) < 1e-9 && Math.abs(mid077.width - 0.65) < 1e-9, 'taper: halfway out (smoothstep 0.5) both channels are at 0.65');
assert.deepEqual(JSON.parse(JSON.stringify(taper077(300))), { fade: 1, width: 1 }, 'taper: full width and strength at taperM');
assert.deepEqual(JSON.parse(JSON.stringify(taper077(1200))), { fade: 1, width: 1 }, 'taper: clamped at full beyond taperM (the bends live out here)');
{
  let prevFade = 0;
  for (let d = 0; d <= 300; d += 10) {
    const cur = taper077(d);
    assert.ok(cur.fade >= prevFade && cur.width >= prevFade, `taper is monotone (d=${d})`);
    prevFade = cur.fade;
  }
}
// The dataset, verbatim from the gate: 11 heroes in gate
// order (palace 4 / north 4 / south 3), the gate's own figures.
const meta077 = data077.BEND_META;
assert.equal(meta077.anchorLng, 139.767049);
assert.equal(meta077.anchorLat, 35.681126);
assert.equal(meta077.routeCount, cfg077.routeCount, 'meta route count = the recipe routeCount (one source)');
assert.equal(meta077.totalWalkM, 19737, 'the heroes walk 19,737 m in total (gate rows)');
assert.equal(meta077.corridorMaxM, 67, 'corridor evidence: max building within 25 m of any hero polyline is 67 m (exp032 census) — the 75 m plane clears it');
const hero077 = [
  // id, group, straight, walk, excess, index, devGate, devDrawn
  ['g-6_+2', 0, 1897, 3008, 1111, 1.585, 555, 549],
  ['g-6_+4', 0, 2163, 3312, 1149, 1.531, 379, 380],
  ['g-7_+0', 0, 2100, 3119, 1019, 1.485, null, 488],
  ['g-7_-1', 0, 2121, 2944, 823, 1.388, null, 310],
  ['g-3_+1', 1, 949, 1698, 749, 1.79, 313, 310],
  ['g-3_+2', 1, 1082, 1693, 611, 1.565, 189, 182],
  ['g-2_+0', 1, 600, 1007, 407, 1.678, 222, 221],
  ['g-1_+0', 1, 300, 490, 190, 1.633, 66, 59],
  ['g+0_-1', 2, 300, 471, 171, 1.57, 93, 90],
  ['g+1_-1', 2, 424, 646, 222, 1.523, null, 90],
  ['g+1_-3', 2, 949, 1349, 400, 1.422, null, 96],
];
assert.equal(data077.BEND_ROUTES.length, 11);
data077.BEND_ROUTES.forEach((r, i) => {
  const [id, group, straight, walk, excess, index, devGate, devDrawn] = hero077[i];
  assert.equal(r.id, id); assert.equal(r.group, group);
  assert.equal(r.straightM, straight, `${id} straight (gate)`); assert.equal(r.walkM, walk, `${id} walk (gate)`);
  assert.equal(r.excessM, excess, `${id} excess (gate)`); assert.equal(r.index, index, `${id} index (gate)`);
  assert.equal(r.devGateM, devGate, `${id} gate-chord bend`); assert.equal(r.devDrawnM, devDrawn, `${id} drawn-chord bend`);
  assert.equal(r.pts.length, r.count * 2, `${id}: pts length = count x 2`);
  assert.equal(r.pts[r.pts.length - 2], 0, `${id}: last vertex E = 0 (the station anchor)`);
  assert.equal(r.pts[r.pts.length - 1], 0, `${id}: last vertex N = 0 (the station anchor)`);
  let maxGap = 0, sum = 0;
  for (let v = 1; v < r.count; v++) {
    const g = Math.hypot(r.pts[v * 2] - r.pts[(v - 1) * 2], r.pts[v * 2 + 1] - r.pts[(v - 1) * 2 + 1]);
    maxGap = Math.max(maxGap, g); sum += g;
  }
  assert.ok(maxGap <= 25.5, `${id}: vertex spacing <= 25 m (max ${maxGap.toFixed(1)})`);
  assert.ok(Math.abs(sum - walk) <= 15, `${id}: the baked polyline sums to the gate walk length (${sum.toFixed(0)} vs ${walk})`);
});
assert.equal(Math.max(...data077.BEND_ROUTES.map(r => r.index)), 1.79, 'the field-max index is the north emblem (大手町北 1.79x)');
assert.equal(Math.max(...data077.BEND_ROUTES.map(r => r.devDrawnM)), 549, 'the largest drawn bend is the palace NE corner (549 m on the drawn chord; 555 m on the gate chord)');
// Framing registration under the calibrated projector (projCal,
// K = 1.25): the wide holds EVERY route vertex within the
// calibrated margin; the closes hold their acts' groups.
const projCal077 = (cam, east, north, h) => {
  const kx = 111320 * Math.cos(meta077.anchorLat * Math.PI / 180);
  const tx = (cam.lng - meta077.anchorLng) * kx, ty = (cam.lat - meta077.anchorLat) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: east - E.x, y: north - E.y, z: h - E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return { fx: 99, fy: 99 };
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
{
  const shots = exp077.performance.shots.map(s => s.camera);
  const worstFor = (cam, groups) => {
    let wx = 0, wy = 0;
    for (const r of data077.BEND_ROUTES) {
      if (!groups.includes(r.group)) continue;
      for (let v = 0; v < r.count; v++) {
        const p = projCal077(cam, r.pts[v * 2], r.pts[v * 2 + 1], cfg077.heightM);
        wx = Math.max(wx, Math.abs(p.fx)); wy = Math.max(wy, Math.abs(p.fy));
      }
    }
    return [wx, wy];
  };
  const [w0x, w0y] = worstFor(shots[0], [0, 1, 2]);
  assert.ok(w0x <= 0.8 && w0y <= 0.8, `wide: every route holds the calibrated margin (worst ${w0x.toFixed(3)}, ${w0y.toFixed(3)} <= 0.8)`);
  assert.ok(Math.abs(w0x - 0.391) < 0.03 && Math.abs(w0y - 0.760) < 0.03, `wide: the extents reproduce the offline EPSG:6677 analysis (0.391, 0.760) — got (${w0x.toFixed(3)}, ${w0y.toFixed(3)})`);
  const [w1x, w1y] = worstFor(shots[1], [0]);
  assert.ok(w1x <= 0.8 && w1y <= 0.8, `palace close: group 0 holds the margin (worst ${w1x.toFixed(3)}, ${w1y.toFixed(3)})`);
  assert.ok(Math.abs(w1x - 0.461) < 0.03 && Math.abs(w1y - 0.681) < 0.03, `palace close: reproduces the offline analysis (0.461, 0.681) — got (${w1x.toFixed(3)}, ${w1y.toFixed(3)})`);
  const [w2x, w2y] = worstFor(shots[2], [1, 2]);
  assert.ok(w2x <= 0.8 && w2y <= 0.8, `station close: groups 1+2 hold the margin (worst ${w2x.toFixed(3)}, ${w2y.toFixed(3)})`);
  assert.ok(Math.abs(w2x - 0.234) < 0.03 && Math.abs(w2y - 0.619) < 0.03, `station close: reproduces the offline analysis (0.234, 0.619) — got (${w2x.toFixed(3)}, ${w2y.toFixed(3)})`);
}
// Viewer + desc wiring (source contracts). The tileset skip
// list must NOT name bendRoutes — the fabric is drawn.
assert.ok(!viewer.includes('bendRoutes ? []'), 'bendRoutes is absent from the tileset skip list (the routes thread the real fabric)');
assert.ok(viewer.includes('view.registerMesh("bendRoutes", BendRoutesDesc as any)'), 'viewer registers the bend desc');
assert.ok(viewer.includes('bendMesh.ref.setEmphasis(frame.bendEmphasis)'), 'viewer drives the desc with the published emphasis');
assert.ok(viewer.includes('© OpenStreetMap contributors（ODbL）· Re:Earth Whereabouts'), 'the caption carries the OSM attribution + Whereabouts source line (ODbL, every frame)');
assert.ok(viewer.includes('皇居 — 敷地と濠が直線を拒む · 皇居・東御苑発 直線1,897m→徒歩3,008m（1.59倍）'), 'the palace ACT caption carries its emblem figures (session 2, CHECK 1 D1: 1,897 m -> 3,008 m, 1.59x — the palace beat shows its numbers, not only its assemble window)');
assert.ok(viewer.includes('taperM: recipe.performance.bendRoutes.taperM'), 'viewer threads the taper length into the bend desc');
assert.ok(viewer.includes(' · bend '), 'the probe publishes the bend state');
const desc077 = read('src/bendRoutesMesh.ts');
for (const marker of ['attribute float aGroup;', 'attribute float aKind;', 'attribute float aFade;', 'bendTaperAt', 'setEmphasis(e: [number, number, number])', 'BEND_ROUTES', 'depthTest: true', 'const DEFAULT_TINT: [number, number, number] = [1.0, 0.227, 0];', 'uEmphasis']) assert.ok(desc077.includes(marker), `desc: ${marker}`);
console.log('PASS: EXP-077 bend routes (the EXP-076 gate re-specified as a barrier portrait — 11 hero routes from the gate cache: palace 4 / north 4 / south 3, gate figures verbatim (field max 1.79x at the north throat, largest excess 1,149 m, palace bend 555 m gate chord / 549 m drawn chord), every route ending at the station anchor (0,0), spacing <= 25 m, polylines summing to the gate walk lengths; one 75 m plane clearing the measured 67 m corridor max; tint solved displayed-first through chain C — written (1.0, 0.227, 0) displays (236, 179, 125), ghost at 0.20 displays (173, 103, 46) at ~0.37x the route luminance (session 2: raised from 0.14 for bright-ground legibility, hierarchy kept); session-2 endpoint taper (bendTaperAt: width and fade to the 0.30 floor at the station over 300 m, full beyond — the knot untangles, the wide fan still converges); the palace act caption carries its emblem figures (1,897 m -> 3,008 m, 1.59x); staging law assembles groups in the wide then holds act emphases [1, .22, .22] / [.22, 1, 1], continuous across the whole loop incl. the wrap; framing under projCal: wide (0.391, 0.760), palace (0.461, 0.681), station (0.234, 0.619), all <= 0.8 and reproducing the offline analysis; tilesets drawn, viewer + desc wiring, ODbL attribution in the caption)');

// EXP-078 contract: 『器と住人・再抽選』 — EXP-075's re-draw
// under its bank-return prescription (EXP-075.md): the same
// baked census (src/townAreas.ts, verbatim), the same class
// rule and thresholds, the same displayed-luminance ladder on
// the top faces — but the class ALSO rides the relief channel
// (each town a mesa at its class's height, the inhabited pole
// lowest, the hollow core a raised dark plateau), and the
// staging holds the COMPLETED state in the wide top-down shot
// (24 s of the 30 s loop) with the closes after the hold. The
// desc is src/townReliefMesh.ts; the clock is the family's
// storeysMapAt published as the townRelief* fields; the tilesets
// ARE drawn (the buildings keep their true bases and pierce
// their mesas); dark towns take no relief and stay flat.
const tl078 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, townClassOf, storeysMapAt, RECIPES, PLACES});');
const exp078 = tl078.RECIPES.find(r => r.id === 'exp078-vessel-residents-relief');
assert.ok(exp078, 'exp078 recipe exists');
assert.equal(exp078.experiment, 'EXP-078', 'piece belongs to EXP-078');
assert.equal(exp078.place, 'tokyo');
assert.equal(exp078.time, 'shadowpm', 'the fabric keeps the full-colour afternoon grade (the mesas stand under the real buildings)');
assert.ok(exp078.title.includes('器と住人'), 'title names the piece');
assert.ok(exp078.title.includes('台地の高さは1人あたりの建物量の級'), 'title states the relief encoding');
const cfg078 = exp078.performance.townRelief;
assert.deepEqual(JSON.parse(JSON.stringify(cfg078)), { classCount: 5, thresholds: [400, 2000, 10000, 50000], shades: [0.779, 0.296, 0.148, 0.084, 0.052], heights: [2, 6, 10, 16, 24], startSec: 2, stepSec: 3.6, flashSec: 0.45 }, 'relief config = EXP-078.md design (EXP-075 classes/thresholds/ladder unchanged; mesa heights [2, 6, 10, 16, 24] m capped per class against the gate census building heights — EXP-078.md cap arithmetic; the family assembly clock)');
assert.equal(exp078.performance.townMap, undefined, 'exp078 is not EXP-075 (no townMap — the flat form stays with exp075)');
assert.equal(exp078.performance.shots.reduce((s, x) => s + x.durationSec, 0), 30, 'the shots tile the 30 s loop');
assert.deepEqual(JSON.parse(JSON.stringify(exp078.cameraOverride)), { lng: 139.7671, lat: 35.6812, distance: 10500, heading: 0, pitch: -40 }, 'cameraOverride = the mesh anchor (Tokyo Station) at the wide keyframe');
assert.deepEqual(JSON.parse(JSON.stringify(exp078.performance.shots.map(s => [s.camera, s.durationSec]))), [
  [{ lng: 139.7671, lat: 35.6812, distance: 10500, heading: 0, pitch: -40 }, 24],
  [{ lng: 139.76696, lat: 35.68148, distance: 2400, heading: 0, pitch: -40 }, 3],
  [{ lng: 139.78575, lat: 35.66779, distance: 2800, heading: 0, pitch: -40 }, 3],
], 'shots = the wide held for 24 s (assembly + completed hold in the wide — the prescription) / hollow-core close / inhabited-island close, the closes AFTER the hold');
for (let k = 0; k < 4; k++) assert.ok(cfg078.heights[k] < cfg078.heights[k + 1], 'mesa heights strictly rise toward the hollow end (the inhabited pole is the lowest ground)');
for (const r of tl078.RECIPES) {
  if (r.id !== 'exp078-vessel-residents-relief') assert.equal(r.performance?.townRelief, undefined, `${r.id} must not set townRelief`);
}
// The assembly clock, through stageFrame: the same law as
// EXP-075's, on the townRelief* fields, over the 30 s loop —
// empty, classes descend 4 -> 0 in 3.6 s steps from 2 s, the
// hold begins after the last class's own step (20 s, inside
// the wide shot), and the wrap is exact at 30 s.
const frame078 = (t) => tl078.stageFrame(exp078, t);
assert.equal(frame078(0).townReliefPhase, 'empty');
assert.equal(frame078(0).townReliefStep, 0);
assert.equal(frame078(0).townReliefMinClass, 5, 'nothing is on the map before the first reveal');
assert.deepEqual([frame078(2).townReliefStep, frame078(2).townReliefMinClass, frame078(2).townReliefFlashClass], [1, 4, 4], 'the hollow class enters first, flashing');
assert.deepEqual([frame078(16.4).townReliefStep, frame078(16.4).townReliefMinClass], [5, 0], 'the inhabited class enters last');
assert.equal(frame078(19).townReliefPhase, 'assemble', 'the last class keeps its own entry step');
assert.equal(frame078(20).townReliefPhase, 'hold');
assert.equal(frame078(24).townReliefPhase, 'hold', 'the completed state still holds when the wide shot ends (24 s) — the hold is staged wide');
assert.equal(frame078(29).townReliefPhase, 'hold', 'the closes play inside the hold');
assert.equal(frame078(30).townReliefPhase, 'empty', 'the wrap resets to darkness');
assert.equal(tl078.stageFrame(tl078.RECIPES.find(r => r.id === 'exp039-volume-ridge'), 5).townReliefStep, undefined, 'control recipe exposes no relief state');
assert.equal(frame078(5).townMapStep, undefined, 'the relief piece exposes no EXP-075 town state (no aliasing)');
// The caption's cumulative table, recomputed with the relief
// viewer's own loop and pinned row by row — the facts are
// EXP-075's, unchanged (the EXP-075 reconciliation pin, applied
// to the re-draw: table, data and doc cannot drift apart).
{
  const rows078 = [];
  for (let step = 1; step <= cfg078.classCount; step++) {
    const entering = cfg078.classCount - step;
    let cumAreas = 0, cumVol = 0, cumPop = 0;
    for (const a of towns075) {
      if (a.dark === 1) continue;
      if (tl078.townClassOf(a.pop, a.vpr, cfg078.thresholds) >= entering) { cumAreas++; cumVol += a.vol; cumPop += a.pop; }
    }
    rows078.push([cumAreas, cumVol, cumPop, Math.round(1000 * cumVol / meta075.eligibleVolTotal) / 10]);
  }
  assert.deepEqual(rows078, [
    [26, 78709337, 155, 34.9],
    [40, 98224352, 978, 43.6],
    [74, 136048635, 11919, 60.4],
    [155, 209003205, 109421, 92.8],
    [173, 225285002, 166712, 100],
  ], 'the relief caption table = EXP-075 pinned table, row by row (the census facts did not move)');
  assert.ok(viewer.includes('if (townClassOf(area.pop, area.vpr, trCfg.thresholds) >= entering)'), 'relief viewer builds its caption table with the class rule over the ranked towns');
}
// Framing registration under the calibrated projector (projCal,
// K = 1.25): ring vertices at their MESA TOP heights (classed
// towns at heights[class], dark towns flat at 1.2 m).
{
  const hOf078 = (a) => a.dark === 1 ? 1.2 : cfg078.heights[a.cls];
  const worst078 = (cam, areas) => {
    let w = 0;
    for (const a of areas) for (const p of a.parts) for (const [x, z] of p.ring) {
      const q = projCal075(cam, -x, z, hOf078(a));
      w = Math.max(w, Math.abs(q.fx), Math.abs(q.fy));
    }
    return w;
  };
  const wide078 = exp078.performance.shots[0].camera;
  const wElig078 = worst078(wide078, towns075.filter(a => a.dark === 0));
  assert.ok(wElig078 <= 0.8 && Math.abs(wElig078 - 0.629) < 0.01, `wide: every ranked mesa top holds the calibrated margin (worst ${wElig078.toFixed(3)} ~ 0.629 <= 0.8)`);
  const wAll078 = worst078(wide078, towns075);
  assert.ok(wAll078 <= 0.8 && Math.abs(wAll078 - 0.784) < 0.01, `wide: the full drawn set (dark sheets at 1.2 m included) holds the margin (worst ${wAll078.toFixed(3)} ~ 0.784 <= 0.8)`);
  const byArea078 = Object.fromEntries(towns075.map(a => [a.area, a]));
  const wCore078 = worst078(exp078.performance.shots[1].camera, [byArea078['丸の内1丁目'], byArea078['大手町1丁目']]);
  assert.ok(wCore078 <= 0.8 && Math.abs(wCore078 - 0.670) < 0.01, `core close: the emblem pair's 24 m mesa tops hold the margin (worst ${wCore078.toFixed(3)} ~ 0.670)`);
  const wIsl078 = worst078(exp078.performance.shots[2].camera, [byArea078['佃2丁目'], byArea078['月島3丁目']]);
  assert.ok(wIsl078 <= 0.8 && Math.abs(wIsl078 - 0.745) < 0.01, `island close: the emblem pair's 2 m mesa tops hold the margin (worst ${wIsl078.toFixed(3)} ~ 0.745)`);
}
// Viewer + desc wiring (source contracts). The tileset skip
// list must NOT name townRelief — the fabric is drawn.
assert.ok(!viewer.includes('townRelief ? []'), 'townRelief is absent from the tileset skip list (the buildings keep their true bases and pierce their mesas)');
assert.ok(viewer.includes('view.registerMesh("townRelief", TownReliefDesc as any)'), 'viewer registers the relief desc');
assert.ok(viewer.includes('townRelief: { thresholds: trCfg.thresholds, shades: trCfg.shades, heights: trCfg.heights, flashSec: trCfg.flashSec }'), 'viewer hands the recipe thresholds/shades/heights to the desc');
assert.ok(viewer.includes('townReliefMesh.ref.setReveal(frame.townReliefMinClass, frame.townReliefFlashClass, frame.townReliefStepElapsed)'), 'viewer drives the desc with the published reveal state');
assert.ok(viewer.includes('台地${trCfg078.heights[frame.townReliefMinClass]}m'), 'the step captions name the entering class mesa height (the relief stated as the piece design parameter)');
assert.ok(viewer.includes('建物センサスのない区域と縁で切れる区域は暗く平らなまま'), 'the caption carries the relief dark-town honesty line in every frame (dark AND flat — no relief)');
assert.ok(viewer.includes(' · relief '), 'the probe publishes the relief state');
const desc078 = read('src/townReliefMesh.ts');
for (const marker of ['ShapeUtils.triangulateShape', 'setReveal(minClass: number, flashClass: number, flashAge: number)', 'TOWN_AREAS', 'uMinClass', 'uFlashClass', 'insetWallRing', 'townHeight(area: TownArea)', 'aInfo.z']) assert.ok(desc078.includes(marker), `relief desc: ${marker}`);
console.log('PASS: EXP-078 vessel and residents, re-drawn (the EXP-075 prescription executed: staging — assembly and the completed hold in the wide top-down (24 s of the 30 s loop, hold from 20 s), closes after the hold; channel — per-class mesa heights [2, 6, 10, 16, 24] m under the unchanged displayed-luminance ladder [0.600/0.372/0.231/0.143/0.089], the hollow core a raised dark plateau, dark towns flat at 1.2 m in every phase; the census verbatim (262 towns, 173 ranked, classes [18, 81, 34, 14, 26], caption table pinned row by row = EXP-075 table); framing under projCal at mesa tops: wide worst 0.629 ranked / 0.784 full set, core pair 0.670 at 24 m, island pair 0.745 at 2 m; tilesets drawn, viewer + desc wiring)');

// EXP-081『見えるのに、届かない』(queue 9, the EXP-080 gate's
// re-specified seed): the subject is a POCKET PORTRAIT — 12
// real walk routes (Whereabouts /v1/jp-route, the gate's
// cache, baked by scripts/build_pocket_routes.py), each
// running from a severed point to ITS OWN nearest station,
// drawn as luminous ribbons over the night fabric, each paired
// with its straight-line ghost (derived by the desc from the
// route's own endpoints). The staging law is stage.ts's
// pocketGroupAt (published as pocketPhase / pocketEmphasis):
// six groups assemble in the wide in a geographic sweep, then
// hold act emphases keyed to the closes. The gate's specified
// form (a field-wide severed-catchment map) was REJECTED by
// measurement — severance is pockets, not a field (EXP-080.md).
const tl081 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, pocketGroupAt, bendTaperAt, RECIPES, PLACES});');
const data081 = vm.runInNewContext(stripTypeScriptTypes(read('src/pocketRoutes.ts')).replaceAll('export ', '') + '\n({POCKET_META, POCKET_ROUTES});');
const exp081 = tl081.RECIPES.find(r => r.id === 'exp081-pocket-routes');
assert.ok(exp081, 'exp081 recipe exists');
assert.equal(exp081.experiment, 'EXP-081');
assert.equal(exp081.place, 'tokyo');
assert.equal(exp081.time, 'night', 'the line identity needs the night preset (EXP-030/047)');
assert.ok(exp081.title.includes('見えるのに、届かない'), 'title names the piece');
assert.equal(tl081.PLACES.tokyo.tilesets.length, 2, 'the tokyo place draws the Chiyoda + Chuo tilesets (where the stage has fabric, it is real)');
const cfg081 = exp081.performance.pocketRoutes;
assert.deepEqual(JSON.parse(JSON.stringify(cfg081)), { heightM: 60, widthM: 30, routeBase: 1, ghostBase: 0.2, taperM: 200, stationBase: 1.3, tint: [1.0, 0.227, 0], loopSec: 30, routeCount: 12 }, 'piece config = EXP-081.md design (one 60 m plane — clears the measured 42 m covered-corridor maximum with 18 m; 30 m ribbons for the 11.5 km wide; EXP-077s displayed-first tint and ghost value verbatim; endpoint taper 200 m, bendTaperAt reused; stationBase 1.3 — the session-2 station marker, written luminance 0.49 under the bloom threshold)');
assert.equal(exp081.performance.shots.reduce((s, x) => s + x.durationSec, 0), cfg081.loopSec, 'the shots tile the 30 s loop (the staging law shares the timeline)');
assert.deepEqual(JSON.parse(JSON.stringify(exp081.performance.shots.map(s => s.camera))), [
  { lng: 139.781, lat: 35.684, distance: 11500, heading: 35, pitch: -50 },
  { lng: 139.800, lat: 35.677, distance: 8500, heading: 35, pitch: -47 },
  { lng: 139.758, lat: 35.6755, distance: 5800, heading: 0, pitch: -46 },
  { lng: 139.786, lat: 35.7045, distance: 3600, heading: 20, pitch: -46 },
  { lng: 139.7763, lat: 35.7134, distance: 400, heading: 20, pitch: -55 },
], 'shots = field wide (assemble) / east water close / south-west walls close / north extremes close / Ueno micro close (five shots — the scoped exception: six pockets over a 6.5 km field; session 2 split the north shot 3+3 so the extremes act hands its last 3 s to the Ueno micro beat)');
for (const r of tl081.RECIPES) {
  if (r.id !== 'exp081-pocket-routes') assert.equal(r.performance?.pocketRoutes, undefined, `${r.id} must not set pocketRoutes`);
}
// The staging law: black at 0, groups arrive in the sweep
// order (0 Ryogoku, 3 Koto, 1 Hamarikyu, 2 palace south,
// 4 throat, 5 Ueno) in the wide, act emphases hold per shot,
// everything continuous (no jump anywhere, wrap included).
const pocket081 = (t) => tl081.pocketGroupAt(t, cfg081);
assert.equal(pocket081(0).phase, 'assemble-ryogoku');
assert.deepEqual(JSON.parse(JSON.stringify(pocket081(0).emphasis)), [0, 0, 0, 0, 0, 0], 'the loop opens black — the portrait assembles');
assert.equal(pocket081(3).phase, 'assemble-koto');
assert.equal(pocket081(3).emphasis[0], 1, 'the Ryogoku group holds full while Koto arrives');
assert.equal(pocket081(3).emphasis[1], 0, 'the Hamarikyu group has not arrived at 3 s');
assert.equal(pocket081(9).phase, 'act-east');
assert.deepEqual(JSON.parse(JSON.stringify(pocket081(9).emphasis)), [1, 1, 1, 1, 1, 1], 'at the wide shot end every group has arrived and holds full (the act settle starts from here)');
assert.deepEqual(JSON.parse(JSON.stringify(pocket081(12).emphasis)), [1, 0.22, 0.22, 1, 0.22, 0.22], 'the east act: the water groups {0, 3} full, the rest at the floor');
assert.equal(pocket081(12).phase, 'act-east');
assert.deepEqual(JSON.parse(JSON.stringify(pocket081(20).emphasis)), [0.22, 1, 1, 0.22, 1, 0.22], 'the south-west act: the wall groups {1, 2, 4} full');
assert.equal(pocket081(20).phase, 'act-southwest');
assert.deepEqual(JSON.parse(JSON.stringify(pocket081(26).emphasis)), [1, 0.22, 0.22, 0.22, 0.22, 1], 'the extremes act: Ryogoku and Ueno full');
assert.equal(pocket081(26).phase, 'act-extremes');
assert.equal(pocket081(27).phase, 'act-ueno', 'at the micro shot boundary (u = 0.90) the beat is already Ueno (session 2)');
assert.deepEqual(JSON.parse(JSON.stringify(pocket081(27).emphasis)), [1, 0.22, 0.22, 0.22, 0.22, 1], 'at u = 0.90 the emphasis still holds the extremes keyframe — the settle to Ueno alone runs 0.90 -> 0.93');
assert.deepEqual(JSON.parse(JSON.stringify(pocket081(28.5).emphasis)), [0.22, 0.22, 0.22, 0.22, 0.22, 1], 'the Ueno micro beat: group 5 alone full, Ryogoku back at the floor');
assert.equal(pocket081(28.5).phase, 'act-ueno');
{
  let prev = pocket081(0).emphasis;
  for (let t = 0.05; t <= 30; t += 0.05) {
    const cur = pocket081(t % 30).emphasis;
    for (let g = 0; g < 6; g++) assert.ok(Math.abs(cur[g] - prev[g]) <= 0.09, `emphasis is continuous (t=${t.toFixed(2)}, group ${g}: ${prev[g]} -> ${cur[g]})`);
    prev = cur;
  }
}
assert.equal(tl081.stageFrame(exp081, 12).pocketPhase, 'act-east', 'stageFrame publishes the beat');
assert.deepEqual(JSON.parse(JSON.stringify(tl081.stageFrame(exp081, 12).pocketEmphasis)), [1, 0.22, 0.22, 1, 0.22, 0.22], 'stageFrame publishes the emphasis');
assert.equal(tl081.stageFrame(exp081, 28.5).pocketPhase, 'act-ueno', 'stageFrame publishes the Ueno micro beat');
assert.deepEqual(JSON.parse(JSON.stringify(tl081.stageFrame(exp081, 28.5).pocketEmphasis)), [0.22, 0.22, 0.22, 0.22, 0.22, 1], 'stageFrame publishes the micro-beat emphasis (Ueno alone)');
assert.equal(tl081.stageFrame(tl081.RECIPES.find(r => r.id === 'exp039-volume-ridge'), 5).pocketPhase, undefined, 'control recipe exposes no pocket state');
// The dataset, verbatim from the gate: 12 heroes in gate
// order (Ryogoku 1 / Hamarikyu 2 / palace south 3 / Koto 3 /
// throat 2 / Ueno 1), the gate's own figures.
const meta081 = data081.POCKET_META;
assert.equal(meta081.anchorLng, 139.781);
assert.equal(meta081.anchorLat, 35.684);
assert.equal(meta081.routeCount, cfg081.routeCount, 'meta route count = the recipe routeCount (one source)');
assert.equal(meta081.totalWalkM, 10586, 'the heroes walk 10,586 m in total (gate rows)');
assert.equal(meta081.corridorMaxM, 42, 'corridor evidence: max building within 25 m of a covered hero polyline is 42 m (exp032 census) — the 60 m plane clears it');
const hero081 = [
  // id, group, station, straight, walk, excess, index, devGate, devDrawn, corrMax
  ['g+3_+5', 0, '両国駅', 352, 1171, 819, 3.327, 311, 311, 0],
  ['g-4_-8', 1, '築地市場駅', 489, 1126, 637, 2.305, 318, 319, 10],
  ['g-5_-8', 1, '汐留駅', 434, 805, 371, 1.853, null, 250, 8.7],
  ['g-9_-3', 2, '霞ヶ関駅', 338, 886, 548, 2.625, 137, 125, 24],
  ['g-8_-3', 2, '霞ヶ関駅', 186, 552, 366, 2.964, null, 122, 8],
  ['g-9_-4', 2, '虎ノ門駅', 267, 557, 290, 2.089, null, 70, 42],
  ['g+6_-6', 3, '木場駅', 526, 1024, 498, 1.948, 232, 232, 0],
  ['g+6_-4', 3, '木場駅', 526, 864, 338, 1.643, null, 298, 0],
  ['g+6_-8', 3, '豊洲駅', 921, 1406, 485, 1.527, 190, 190, 0],
  ['g-6_+1', 4, '竹橋駅', 423, 920, 497, 2.176, 207, 203, 3.8],
  ['g-7_+1', 4, '竹橋駅', 424, 709, 285, 1.673, null, 51, 0],
  ['g-1_+10', 5, '上野駅', 89, 566, 477, 6.332, null, 137, 0],
];
assert.equal(data081.POCKET_ROUTES.length, 12);
data081.POCKET_ROUTES.forEach((r, i) => {
  const [id, group, station, straight, walk, excess, index, devGate, devDrawn, corrMax] = hero081[i];
  assert.equal(r.id, id); assert.equal(r.group, group); assert.equal(r.station, station, `${id} station (its own nearest)`);
  assert.equal(r.straightM, straight, `${id} straight (gate)`); assert.equal(r.walkM, walk, `${id} walk (gate)`);
  assert.equal(r.excessM, excess, `${id} excess (gate)`); assert.equal(r.index, index, `${id} index (gate)`);
  assert.equal(r.devGateM, devGate, `${id} gate-chord bend`); assert.equal(r.devDrawnM, devDrawn, `${id} drawn-chord bend`);
  assert.equal(r.corrMaxM, corrMax, `${id} corridor max (census, where it covers)`);
  assert.ok(r.apexFade >= 0.99, `${id}: the bend apex sits essentially outside the 200 m taper (fade ${r.apexFade})`);
  assert.equal(r.pts.length, r.count * 2, `${id}: pts length = count x 2`);
  // THE formal difference from EXP-077: the last vertex is
  // this route's OWN station, not a shared anchor at (0, 0) —
  // it sits within the destination snap (+ projection slack)
  // of the requested station point.
  const kx081 = 111320 * Math.cos(meta081.anchorLat * Math.PI / 180);
  const stE = (r.stationLng - meta081.anchorLng) * kx081, stN = (r.stationLat - meta081.anchorLat) * 110540;
  const endGap = Math.hypot(r.pts[r.pts.length - 2] - stE, r.pts[r.pts.length - 1] - stN);
  assert.ok(endGap <= r.endSnapM + 15, `${id}: last vertex is its station (${endGap.toFixed(1)} m from the station point, snap ${r.endSnapM} m)`);
  assert.ok(Math.hypot(r.pts[r.pts.length - 2], r.pts[r.pts.length - 1]) > 500, `${id}: the endpoint is NOT the field anchor (no shared endpoint — the EXP-081 difference)`);
  let maxGap = 0, sum = 0;
  for (let v = 1; v < r.count; v++) {
    const g = Math.hypot(r.pts[v * 2] - r.pts[(v - 1) * 2], r.pts[v * 2 + 1] - r.pts[(v - 1) * 2 + 1]);
    maxGap = Math.max(maxGap, g); sum += g;
  }
  assert.ok(maxGap <= 25.5, `${id}: vertex spacing <= 25 m (max ${maxGap.toFixed(1)})`);
  assert.ok(Math.abs(sum - walk) <= 15, `${id}: the baked polyline sums to the gate walk length (${sum.toFixed(0)} vs ${walk})`);
});
// The pairs sharing a station converge on the same point:
// their last vertices sit within metres of each other (the
// taper's reason to exist in this piece).
for (const [a, b] of [['g+6_-6', 'g+6_-4'], ['g-9_-3', 'g-8_-3'], ['g-6_+1', 'g-7_+1']]) {
  const ra = data081.POCKET_ROUTES.find(r => r.id === a), rb = data081.POCKET_ROUTES.find(r => r.id === b);
  const d = Math.hypot(ra.pts[ra.pts.length - 2] - rb.pts[rb.pts.length - 2], ra.pts[ra.pts.length - 1] - rb.pts[rb.pts.length - 1]);
  assert.ok(d <= 15, `${a}/${b}: shared-station endpoints converge (${d.toFixed(1)} m apart)`);
}
assert.equal(Math.max(...data081.POCKET_ROUTES.map(r => r.excessM)), 819, 'the field-max excess is Ryogoku (819 m — the route crosses the Sumida on Ryogoku Bridge itself)');
assert.equal(Math.max(...data081.POCKET_ROUTES.map(r => r.index)), 6.332, 'the field-max index is the Ueno micro-pocket (89 m straight, 6.33x)');
assert.equal(Math.max(...data081.POCKET_ROUTES.map(r => r.devDrawnM)), 319, 'the largest drawn bend is the Hamarikyu wall (319 m)');
// Framing registration under the calibrated projector (projCal,
// K = 1.25): the wide holds EVERY route vertex within the
// calibrated margin; each close holds its act's groups.
const projCal081 = (cam, east, north, h) => {
  const kx = 111320 * Math.cos(meta081.anchorLat * Math.PI / 180);
  const tx = (cam.lng - meta081.anchorLng) * kx, ty = (cam.lat - meta081.anchorLat) * 110540;
  const th = cam.heading * Math.PI / 180, ph = cam.pitch * Math.PI / 180;
  const f = { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th) * Math.cos(ph), z: Math.sin(ph) };
  const E = { x: tx - cam.distance * f.x, y: ty - cam.distance * f.y, z: -cam.distance * f.z };
  let r = { x: f.y, y: -f.x, z: 0 };
  const rl = Math.hypot(r.x, r.y); r = { x: r.x / rl, y: r.y / rl, z: 0 };
  const u2 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = { x: east - E.x, y: north - E.y, z: h - E.z };
  const depth = v.x * f.x + v.y * f.y + v.z * f.z;
  if (depth <= 0) return { fx: 99, fy: 99 };
  const tanV = Math.tan(22.5 * Math.PI / 180) / 1.25;
  return { fx: (v.x * r.x + v.y * r.y + v.z * r.z) / (depth * 1.6 * tanV), fy: (v.x * u2.x + v.y * u2.y + v.z * u2.z) / (depth * tanV) };
};
{
  const shots = exp081.performance.shots.map(s => s.camera);
  const worstFor = (cam, groups) => {
    let wx = 0, wy = 0;
    for (const r of data081.POCKET_ROUTES) {
      if (!groups.includes(r.group)) continue;
      for (let v = 0; v < r.count; v++) {
        const p = projCal081(cam, r.pts[v * 2], r.pts[v * 2 + 1], cfg081.heightM);
        wx = Math.max(wx, Math.abs(p.fx)); wy = Math.max(wy, Math.abs(p.fy));
      }
    }
    return [wx, wy];
  };
  const [w0x, w0y] = worstFor(shots[0], [0, 1, 2, 3, 4, 5]);
  assert.ok(w0x <= 0.8 && w0y <= 0.8, `wide: every route holds the calibrated margin (worst ${w0x.toFixed(3)}, ${w0y.toFixed(3)} <= 0.8)`);
  assert.ok(Math.abs(w0x - 0.564) < 0.03 && Math.abs(w0y - 0.733) < 0.03, `wide: the extents reproduce the offline EPSG:6677 analysis (0.564, 0.733) — got (${w0x.toFixed(3)}, ${w0y.toFixed(3)})`);
  const [w1x, w1y] = worstFor(shots[1], [0, 3]);
  assert.ok(w1x <= 0.8 && w1y <= 0.8, `east close: groups 0+3 hold the margin (worst ${w1x.toFixed(3)}, ${w1y.toFixed(3)})`);
  assert.ok(Math.abs(w1x - 0.407) < 0.03 && Math.abs(w1y - 0.708) < 0.03, `east close: reproduces the offline analysis (0.407, 0.708) — got (${w1x.toFixed(3)}, ${w1y.toFixed(3)})`);
  const [w2x, w2y] = worstFor(shots[2], [1, 2, 4]);
  assert.ok(w2x <= 0.8 && w2y <= 0.8, `south-west close: groups 1+2+4 hold the margin (worst ${w2x.toFixed(3)}, ${w2y.toFixed(3)})`);
  assert.ok(Math.abs(w2x - 0.337) < 0.03 && Math.abs(w2y - 0.769) < 0.03, `south-west close: reproduces the offline analysis (0.337, 0.769) — got (${w2x.toFixed(3)}, ${w2y.toFixed(3)})`);
  const [w3x, w3y] = worstFor(shots[3], [0, 5]);
  assert.ok(w3x <= 0.8 && w3y <= 0.8, `north close: groups 0+5 hold the margin (worst ${w3x.toFixed(3)}, ${w3y.toFixed(3)})`);
  assert.ok(Math.abs(w3x - 0.593) < 0.03 && Math.abs(w3y - 0.468) < 0.03, `north close: reproduces the offline analysis (0.593, 0.468) — got (${w3x.toFixed(3)}, ${w3y.toFixed(3)})`);
  // Session 2: the Ueno micro close is framed on the Ueno
  // route's OWN extent. In the north close above, that route
  // spans only fx 0.094 x fy 0.084 of the half-frame (~5% x
  // ~4% of the frame — the ~90 px glyph CHECK 1 measured);
  // in its own framing it spans ~0.97 x ~1.24 (about half
  // the frame each way) — a shape, not a glyph.
  const [w4x, w4y] = worstFor(shots[4], [5]);
  assert.ok(w4x <= 0.8 && w4y <= 0.8, `Ueno micro close: the Ueno route holds the margin (worst ${w4x.toFixed(3)}, ${w4y.toFixed(3)})`);
  assert.ok(Math.abs(w4x - 0.504) < 0.03 && Math.abs(w4y - 0.702) < 0.03, `Ueno micro close: reproduces the offline analysis (0.504, 0.702) — got (${w4x.toFixed(3)}, ${w4y.toFixed(3)})`);
  {
    let fxMin = 9, fxMax = -9, fyMin = 9, fyMax = -9;
    const ueno = data081.POCKET_ROUTES.find(r => r.group === 5);
    for (let v = 0; v < ueno.count; v++) {
      const pN = projCal081(shots[3], ueno.pts[v * 2], ueno.pts[v * 2 + 1], cfg081.heightM);
      fxMin = Math.min(fxMin, pN.fx); fxMax = Math.max(fxMax, pN.fx); fyMin = Math.min(fyMin, pN.fy); fyMax = Math.max(fyMax, pN.fy);
    }
    assert.ok(fxMax - fxMin < 0.12 && fyMax - fyMin < 0.12, `the glyph evidence stays pinned: in the north close the Ueno route spans fx ${(fxMax - fxMin).toFixed(3)} x fy ${(fyMax - fyMin).toFixed(3)} of the half-frame (CHECK 1's ~90 px hook)`);
  }
}
// Viewer + desc wiring (source contracts). The tileset skip
// list must NOT name pocketRoutes — where the stage has
// fabric, it is drawn.
assert.ok(!viewer.includes('pocketRoutes ? []'), 'pocketRoutes is absent from the tileset skip list (the routes thread the real fabric)');
assert.ok(viewer.includes('view.registerMesh("pocketRoutes", PocketRoutesDesc as any)'), 'viewer registers the pocket desc');
assert.ok(viewer.includes('pocketMesh.ref.setEmphasis(frame.pocketEmphasis)'), 'viewer drives the desc with the published emphasis');
assert.ok(viewer.includes('© OpenStreetMap contributors（ODbL）· Re:Earth Whereabouts'), 'the caption carries the OSM attribution + Whereabouts source line (ODbL, every frame)');
assert.ok(viewer.includes('両国橋 — 蔵前1丁目発 直線352m→徒歩1,171m（3.33倍）· 渡るのは両国橋そのもの'), 'the Ryogoku caption carries the emblem figures AND the punchline (the forced crossing is the bridge itself, measured 3 m from it)');
assert.ok(viewer.includes('上野の駅マッス — 上野7丁目発 直線89m→徒歩566m（6.33倍）'), 'the Ueno caption carries the micro-emblem figures (89 m straight, 6.33x)');
assert.ok(viewer.includes('最も近い上野（上野7丁目発 直線89m→徒歩566m（6.33倍））'), 'session 2: the extremes-act caption carries Ueno\'s full figures (CHECK 1 found only 直線89m there — the walk and the 6.33x never reached the acts)');
assert.ok(viewer.includes('駅舎と線路ヤードが、89mを566mに伸ばす'), 'session 2: the Ueno micro beat has its own caption, carrying the full figures again');
assert.ok(viewer.includes('taperM: recipe.performance.pocketRoutes.taperM'), 'viewer threads the taper length into the pocket desc');
assert.ok(viewer.includes('stationBase: recipe.performance.pocketRoutes.stationBase'), 'session 2: viewer threads the station marker intensity into the pocket desc');
assert.ok(viewer.includes(' · pocket '), 'the probe publishes the pocket state');
const desc081 = read('src/pocketRoutesMesh.ts');
for (const marker of ['attribute float aGroup;', 'attribute float aKind;', 'attribute float aFade;', 'bendTaperAt', 'setEmphasis(e: [number, number, number, number, number, number])', 'POCKET_ROUTES', 'depthTest: true', 'const DEFAULT_TINT: [number, number, number] = [1.0, 0.227, 0];', 'uEmphasisA', 'uEmphasisB', 'uniform float uStationBase;', 'appendStationDot', 'const DEFAULT_STATION_BASE = 1.3;', 'vKind < 1.5 ? uGhostBase : uStationBase']) assert.ok(desc081.includes(marker), `desc: ${marker}`);
console.log('PASS: EXP-081 pocket routes (the EXP-080 gate re-specified as a pocket portrait — 12 hero routes from the gate cache: Ryogoku 1 / Hamarikyu 2 / palace south 3 / Koto 3 / throat 2 / Ueno 1, gate figures verbatim (field-max excess 819 m at Ryogoku — the crossing is the bridge itself; field-max index 6.33x at Ueno, 89 m straight; largest drawn bend 319 m at the Hamarikyu wall), each route ending at ITS OWN station (no shared endpoint — the formal difference from EXP-077; shared-station pairs converge within metres), spacing <= 25 m, polylines summing to the gate walk lengths, every bend apex at taper fade >= 0.994 under the 200 m taper; one 60 m plane clearing the measured 42 m covered-corridor max; EXP-077s tint/ghost values verbatim (written (1.0, 0.227, 0) displays (236, 179, 125), ghost at 0.20 displays (173, 103, 46)); staging law assembles six groups in a geographic sweep in the wide, then holds act emphases {0,3} / {1,2,4} / {0,5} keyed to the closes, continuous across the whole loop incl. the wrap; framing under projCal: wide (0.564, 0.733), east (0.407, 0.708), south-west (0.337, 0.769), north (0.593, 0.468), all <= 0.8 and reproducing the offline analysis; tilesets drawn, viewer + desc wiring, ODbL attribution in the caption; SESSION 2 (CHECK 1 fixes): the extremes act hands its last 3 s to a Ueno micro beat — a fifth shot framed on the Ueno route own extent (worst (0.504, 0.702), the route spanning ~48% x 62% of the frame against the north close\'s pinned glyph span fx 0.094 x fy 0.084), the staging settles to group 5 alone over u 0.90 -> 0.93, the extremes and micro captions both carry Ueno\'s full figures (直線89m→徒歩566m（6.33倍）), and the desc draws station endpoint markers (soft discs, stationBase 1.3, exempt from the taper) so shared-station arrivals have a brightening destination during their group\'s act)');

// EXP-085『時速300km』(the owner's own proposal): from Tokyo
// Station, the viewer picks one of four baked destinations and
// flies its real Whereabouts WALK route at a constant TRUE
// 300 km/h (stage.ts's flightCameraAt / flightPointAt — the
// laws are pure; the SELECTION state is the viewer's, so the
// tick publishes the law's camera itself rather than through
// stageFrame). The gate (EXP-085.md) found all seven candidates
// in both modes and measured the walk durations at 300 km/h
// inside the registered 20–100 s band — so the piece adopts no
// adjusted speed, and the caption's seconds are the baked
// lengths divided by the true speed.
const tl085 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, flightPointAt, flightCameraAt, RECIPES, PLACES});');
const data085 = vm.runInNewContext(stripTypeScriptTypes(read('src/flightRoutes.ts')).replaceAll('export ', '') + '\n({FLIGHT_META, FLIGHT_ROUTES});');
const exp085 = tl085.RECIPES.find(r => r.id === 'exp085-flight-routes');
assert.ok(exp085, 'exp085 recipe exists');
assert.equal(exp085.experiment, 'EXP-085');
assert.equal(exp085.place, 'loop', 'the loop place: every route starts in Chiyoda fabric and the Tocho route ends inside the Shinjuku tileset');
assert.equal(exp085.time, 'night', 'the line identity needs the night preset (EXP-030/047)');
assert.ok(exp085.title.includes('時速300km'), 'title names the piece');
assert.equal(tl085.PLACES.loop.tilesets.length, 3, 'the loop place draws all three tilesets (the flight streams the real fabric)');
const cfg085 = exp085.performance.flightRoutes;
assert.deepEqual(JSON.parse(JSON.stringify(cfg085)), { speedMps: 83.3333, widthM: 30, camUpM: 60, backM: 240, drawLeadM: 600, blendSec: 2.5, arrivalDistanceM: 900, arrivalPitchDeg: 34, arrivalHeadingOffsetDeg: 155, menuBase: 0.3, dimBase: 0.05, pathBase: 0.3, tint: [1.0, 0.227, 0], routeCount: 4 }, 'piece config = EXP-085.md design (true 300 km/h = 83.3333 m/s, unadjusted; session-2 chase camera 60 m above the nose drape height, 240 m behind it — lowered from 130/420 after CHECK 1; progressive-draw lead 600 m; arrival 900 m at -34 deg)');
assert.equal(cfg085.speedMps, 83.3333, 'the flown speed is 300 km/h (300000/3600 = 83.3333) — the caption claims exactly this');
assert.equal(exp085.performance.shots.length, 3, 'the shots are only the idle menu framing (the flight is viewer state)');
assert.equal(exp085.performance.shots.reduce((s, x) => s + x.durationSec, 0), 24, 'the menu orbit loop is 24 s');
for (const r of tl085.RECIPES) {
  if (r.id !== 'exp085-flight-routes') assert.equal(r.performance?.flightRoutes, undefined, `${r.id} must not set flightRoutes`);
}
// The dataset, verbatim from the gate: four walk routes from
// Tokyo Station (baked lengths EPSG:6677, the API's metres
// beside them, corridor maxima from the exp032 + exp045
// censuses). Session 2 replaced the flat flight planes with
// the drape profile hs (per-vertex heights: >= 12 m above
// the max census building within 25 m of the centreline,
// floor 15 m, grade <= 0.10 — the bake asserts the rule
// against the census; the pins here hold its shape: the
// endpoints, the median and the maximum per route).
const meta085 = data085.FLIGHT_META;
assert.equal(meta085.anchorLng, 139.767049);
assert.equal(meta085.anchorLat, 35.681126);
assert.equal(meta085.routeCount, cfg085.routeCount, 'meta route count = the recipe routeCount (one source)');
const expect085 = [
  // id, name, baked lengthM, apiM, corridor25M, profileMaxM, flight seconds at 300 km/h, hs[0], hs[last], hs median
  ['tokyo-tower', '東京タワー', 3695, 3706, 43.4, 55.4, 44, 24.3, 15.0, 15.0],
  ['ueno', '上野駅', 4050, 4066, 78.2, 90.2, 49, 30.1, 15.0, 40.8],
  ['skytree', '東京スカイツリー', 5892, 5902, 167.2, 179.2, 71, 135.7, 15.0, 32.0],
  ['tocho', '東京都庁', 8130, 8135, 226, 238.0, 98, 24.3, 238.0, 37.7],
];
assert.equal(data085.FLIGHT_ROUTES.length, 4);
data085.FLIGHT_ROUTES.forEach((r, i) => {
  const [id, name, lengthM, apiM, corridor25M, profileMaxM, , hFirst, hLast, hMed] = expect085[i];
  assert.equal(r.id, id); assert.equal(r.name, name);
  assert.equal(r.lengthM, lengthM, `${id}: baked length (gate geometry, EPSG:6677)`);
  assert.equal(r.apiM, apiM, `${id}: the API's own metres`);
  assert.ok(Math.abs(r.lengthM - r.apiM) <= 20, `${id}: baked length and API metres agree within 20 m`);
  assert.equal(r.corridor25M, corridor25M, `${id}: corridor maximum within 25 m (the gate's census measurement)`);
  assert.equal(r.profileMaxM, profileMaxM, `${id}: the drape profile's maximum (the corridor obstacle + the 12 m margin, reached only at that obstacle)`);
  assert.equal(r.hs.length, r.pts.length / 2, `${id}: one drape height per vertex`);
  assert.equal(Math.max(...r.hs), r.profileMaxM, `${id}: profileMaxM is the profile's maximum`);
  assert.ok(Math.abs(r.hs[0] - hFirst) <= 0.15 && Math.abs(r.hs[r.hs.length - 1] - hLast) <= 0.15, `${id}: profile endpoints (${r.hs[0]} / ${r.hs[r.hs.length - 1]})`);
  const hsSorted = [...r.hs].sort((a, b) => a - b);
  assert.ok(Math.abs(hsSorted[hsSorted.length >> 1] - hMed) <= 0.6, `${id}: profile median ${hsSorted[hsSorted.length >> 1]} (the ribbon hugs the fabric — session 1's flat planes were 60 / 95 / 185 / 245 m)`);
  assert.ok(r.hs.every(h => h >= 15 && h <= r.profileMaxM), `${id}: every height inside [floor 15, profileMaxM]`);
  assert.equal(r.pts[0], 0); assert.equal(r.pts[1], 0, `${id}: every route starts at the anchor (0, 0) — Tokyo Station`);
  let recomputed = 0, maxSeg = 0;
  for (let v = 1; v < r.pts.length / 2; v++) {
    const seg = Math.hypot(r.pts[v * 2] - r.pts[(v - 1) * 2], r.pts[v * 2 + 1] - r.pts[(v - 1) * 2 + 1]);
    recomputed += seg; maxSeg = Math.max(maxSeg, seg);
    assert.ok(Math.abs(r.hs[v] - r.hs[v - 1]) <= 0.10 * seg + 0.3, `${id}: profile grade at vertex ${v} within the 0.10 cap (${Math.abs(r.hs[v] - r.hs[v - 1]).toFixed(2)} over ${seg.toFixed(1)} m)`);
  }
  assert.ok(Math.abs(recomputed - r.lengthM) <= 2, `${id}: the baked polyline sums to lengthM (${recomputed.toFixed(1)} vs ${r.lengthM})`);
  assert.ok(maxSeg <= 25.5, `${id}: vertex spacing <= 25 m (max ${maxSeg.toFixed(1)})`);
});
// The flight law: point interpolation, the chase camera, the
// arrival blend — and the honest clock (headM = speed x t,
// never more than the route's length).
const anchor085 = { lng: meta085.anchorLng, lat: meta085.anchorLat };
const kx085 = 111320 * Math.cos(anchor085.lat * Math.PI / 180);
data085.FLIGHT_ROUTES.forEach((r, i) => {
  const p0 = tl085.flightPointAt(r.pts, 0);
  assert.equal(p0.e, 0); assert.equal(p0.n, 0, `${r.id}: arc 0 is the station`);
  assert.ok(Math.abs(p0.totalM - r.lengthM) <= 2, `${r.id}: the law's total is the baked length`);
  const pEnd = tl085.flightPointAt(r.pts, p0.totalM);
  assert.ok(Math.abs(pEnd.e - r.pts[r.pts.length - 2]) < 0.2 && Math.abs(pEnd.n - r.pts[r.pts.length - 1]) < 0.2, `${r.id}: arc total lands on the last vertex`);
  const f0 = tl085.flightCameraAt(tl085.PLACES.loop.camera, anchor085, r, cfg085, 0);
  assert.equal(f0.phase, 'fly'); assert.equal(f0.headM, 0, `${r.id}: the flight opens at the station`);
  assert.ok(Math.abs(f0.flySec - expect085[i][6]) <= 1, `${r.id}: flight time at 300 km/h is ${expect085[i][6]} s (got ${f0.flySec.toFixed(1)}) — the gate's measured duration`);
  assert.equal(f0.camera.height, r.hs[0], `${r.id}: the look-at point rides the route's drape height at the nose (session 2 — no flat plane)`);
  assert.equal(tl085.flightPointAt(r.pts, 0, r.hs).h, r.hs[0], `${r.id}: the point law's h at arc 0 is the profile's first height`);
  assert.equal(tl085.flightPointAt(r.pts, p0.totalM, r.hs).h, r.hs[r.hs.length - 1], `${r.id}: the point law's h at the end is the profile's last height`);
  assert.equal(f0.drawM, cfg085.drawLeadM, `${r.id}: at departure the progressive frontier is one lead (600 m) ahead of the nose`);
  const fMid = tl085.flightCameraAt(tl085.PLACES.loop.camera, anchor085, r, cfg085, f0.flySec / 2);
  assert.ok(Math.abs(fMid.camera.height - tl085.flightPointAt(r.pts, fMid.headM, r.hs).h) <= 0.6, `${r.id}: mid-flight the camera target height is the drape height at the nose (${fMid.camera.height.toFixed(1)} m)`);
  assert.ok(Math.abs(fMid.drawM - Math.min(r.lengthM, fMid.headM + cfg085.drawLeadM)) <= 2, `${r.id}: the frontier rides one lead ahead of the nose, clamped at the length`);
  assert.ok(Math.abs(fMid.headM - r.lengthM / 2) <= 2, `${r.id}: at half time the nose is at half length (constant true speed)`);
  assert.ok(fMid.camera.pitch < -5 && fMid.camera.pitch > -35, `${r.id}: the chase pitch is a dive, not a glide (${fMid.camera.pitch.toFixed(1)} deg)`);
  assert.ok(fMid.camera.distance > 200 && fMid.camera.distance < 500, `${r.id}: the chase distance is the backM/camUpM ray (${fMid.camera.distance.toFixed(0)} m)`);
  const noseMid = tl085.flightPointAt(r.pts, fMid.headM);
  const camE = (fMid.camera.lng - anchor085.lng) * kx085, camN = (fMid.camera.lat - anchor085.lat) * 110540;
  assert.ok(Math.hypot(camE - noseMid.e, camN - noseMid.n) <= 2, `${r.id}: the camera target IS the nose point on the route`);
  let prevHead = -1, prevE = null, prevN = null;
  for (let t = 0; t <= f0.flySec; t += 0.25) {
    const f = tl085.flightCameraAt(tl085.PLACES.loop.camera, anchor085, r, cfg085, t);
    assert.ok(f.headM >= prevHead, `${r.id}: headM is monotone (t=${t})`);
    prevHead = f.headM;
    const e = (f.camera.lng - anchor085.lng) * kx085, n = (f.camera.lat - anchor085.lat) * 110540;
    if (prevE !== null) assert.ok(Math.hypot(e - prevE, n - prevN) <= 21.5, `${r.id}: the target never jumps (t=${t}, step ${Math.hypot(e - prevE, n - prevN).toFixed(1)} m > the 300 km/h step 20.8 m)`);
    prevE = e; prevN = n;
  }
  const fArr = tl085.flightCameraAt(tl085.PLACES.loop.camera, anchor085, r, cfg085, f0.flySec + cfg085.blendSec + 1);
  assert.equal(fArr.phase, 'arrive', `${r.id}: after the blend the arrival framing holds`);
  assert.ok(Math.abs(fArr.headM - r.lengthM) <= 2, `${r.id}: headM clamps at the route length`);
  assert.ok(Math.abs(fArr.drawM - r.lengthM) <= 2, `${r.id}: at arrival the frontier has reached the end — the whole route stands drawn`);
  assert.equal(fArr.camera.lng, r.destLng); assert.equal(fArr.camera.lat, r.destLat, `${r.id}: the arrival framing targets the destination point`);
  assert.equal(fArr.camera.distance, cfg085.arrivalDistanceM); assert.equal(fArr.camera.pitch, -cfg085.arrivalPitchDeg);
  const fBlend = tl085.flightCameraAt(tl085.PLACES.loop.camera, anchor085, r, cfg085, f0.flySec + cfg085.blendSec / 2);
  assert.equal(fBlend.phase, 'blend', `${r.id}: the blend phase separates fly and arrive`);
});
// Viewer + desc wiring (source contracts). The tileset skip
// list must NOT name flightRoutes — the fabric is drawn (the
// flight streams the real buildings below).
assert.ok(!viewer.includes('flightRoutes ? []'), 'flightRoutes is absent from the tileset skip list (the routes thread the real fabric)');
assert.ok(viewer.includes('view.registerMesh("flightRoutes", FlightRoutesDesc as any)'), 'viewer registers the flight desc');
assert.ok(viewer.includes('flightMesh.ref.setFlight(flightSel, fc.headM, fc.drawM)'), 'viewer drives the desc with the same headM / drawM the camera law published');
assert.ok(viewer.includes('flightMesh.ref.setFlight(-1, 0, 0)'), 'the menu state is published to the desc (all routes faint)');
assert.ok(viewer.includes('flightCameraAt('), 'viewer flies the stage.ts law');
assert.ok(viewer.includes('行き先を選んでください'), 'the menu caption invites the selection with the measured lengths');
assert.ok(viewer.includes('を時速300kmで飛行中'), 'the flight caption claims exactly the flown speed (300 km/h, unadjusted)');
assert.ok(viewer.includes('到着 — '), 'the arrival caption names the destination with its measured seconds');
assert.ok(viewer.includes('© OpenStreetMap contributors（ODbL）· Re:Earth Whereabouts'), 'the caption carries the OSM attribution + Whereabouts source line (ODbL, every frame)');
assert.ok(viewer.includes(' · flight '), 'the probe publishes the flight state');
assert.ok(viewer.includes('東京駅にもどる'), 'the selector carries the return-to-menu button');
const desc085 = read('src/flightRoutesMesh.ts');
for (const marker of ['attribute float aSide;', 'attribute float aRoute;', 'attribute float aArc;', 'setFlight(active: number, headM: number, drawM: number)', 'FLIGHT_ROUTES', 'depthTest: true', 'const DEFAULT_TINT: [number, number, number] = [1.0, 0.227, 0];', 'uHeadM', 'uDrawM', 'uActive', 'uMenuBase', 'route.hs', 'if (vArc > uDrawM) discard;']) assert.ok(desc085.includes(marker), `desc: ${marker}`);
console.log('PASS: EXP-085 flight routes (the owner\'s proposal as a spike — the gate found all 7 candidates in both modes (walk ratios 1.12–1.30, drive 1.20–1.53, geometry/API agreement within 20 m, no suspect route); WALK adopted (shorter, lower-ratio, street-following; drive adds one-way detours and expressway jumps); four destinations baked (東京タワー 3,695 m / 上野駅 4,050 m / 東京スカイツリー 5,892 m / 東京都庁 8,130 m), each starting at the anchor (0,0), spacing <= 25 m; SESSION 2 (owner CHECK 1: the session-1 flat planes floated a median 43–210 m above the local fabric and the line read detached from the streets; the baked geometry itself was faithful to the raw routes within 0.07 m) — the planes are replaced by per-vertex DRAPE profiles (>= 12 m above the max census building within 25 m of the centreline — corridor maxima 43.4 / 78.2 / 167.2 / 226.0 m, exp032 + exp045 censuses — floor 15 m, grade <= 0.10, bake-asserted per vertex; medians 15.0 / 40.8 / 32.0 / 37.7 m, maxima 55.4 / 90.2 / 179.2 / 238.0 m only at their obstacles), the chase camera lowered to 240 m behind / 60 m above the nose, and the selected route now DRAWS PROGRESSIVELY (the owner\'s addition: the frontier rides drawLeadM = 600 m ahead of the nose, the shader discards beyond it, the whole route stands drawn at arrival; the menu keeps all four routes faint and full-length); TRUE 300 km/h adopted with no adjustment (durations 44 / 49 / 71 / 98 s, all inside the registered 20–100 s band — the caption\'s seconds are length/speed, nothing else); the flight law: nose = speed x t clamped at the length, its height the drape height at the nose, target continuous (<= the 20.8 m step), blend 2.5 s into the arrival framing at the destination point; tilesets drawn, viewer + desc wiring, ODbL attribution in the caption)');
// EXP-086: the distance race (the gate's re-specified form —
// the TIME race was rejected on the gate's own measurements:
// the router's car seconds are free-flow and the walk wins on
// time in 0 of 9 pairs; the owner approved the distance reframe
// 2026-12-06). Contract: the recipe carries the race config
// verbatim; the baked dataset IS the gate record (the build
// script asserts the API metres against the gate table; here
// the table is pinned again, with the endpoint gaps and the
// one measured corridor); polylines sum to the baked lengths
// at <= 25 m spacing (EXP-072's bake discipline); the race law
// is FAIR — at one shared speed both heads are identical until
// the walk arrives, the walk leg takes exactly raceSec, the car
// is still en route by exactly the measured difference, and the
// cycle wraps; the viewer wires the selection state, the pair
// buttons and the captions (figures + rule + detour cause +
// ODbL attribution); the desc carries the race bands. No
// travel-time figure exists anywhere in the piece.
{
  const tl086 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({raceHeadsAt, RECIPES, PLACES});');
  const exp086 = tl086.RECIPES.find((r) => r.id === 'exp086-distance-race');
  assert.ok(exp086, 'exp086-distance-race recipe exists');
  assert.deepEqual(JSON.parse(JSON.stringify(exp086.performance.raceRoutes)), { raceSec: 24, holdSec: 6, widthM: 26, menuBase: 0.3, dimBase: 0.05, pathBase: 0.3, walkTint: [1.0, 0.227, 0], carTint: [0.19, 0.42, 0.76], pairCount: 3 });
  assert.equal(exp086.place, 'loop');
  assert.equal(exp086.time, 'night');
  const data086 = vm.runInNewContext(stripTypeScriptTypes(read('src/raceRoutes.ts')).replaceAll('export ', '') + '\n({RACE_META, RACE_PAIRS});');
  assert.equal(data086.RACE_META.anchorLng, 139.72159); assert.equal(data086.RACE_META.anchorLat, 35.676176);
  assert.equal(data086.RACE_META.pairCount, 3);
  assert.equal(exp086.performance.raceRoutes.pairCount, data086.RACE_META.pairCount, 'the recipe pairCount mirrors the dataset');
  const expect086 = [
    // id, walkApiM, driveApiM, ratio, walkLengthM, driveLengthM, startGapM, goalGapM, corridor25M, planeM, camLng, camLat, camDistanceM
    ['shinagawa', 1216, 2520, 2.07, 1215, 2520, 59, 164, null, 50, 139.739201, 35.627377, 2560],
    ['ikebukuro', 552, 873, 1.58, 550, 873, 0, 9, null, 50, 139.710385, 35.728285, 1100],
    ['shinjuku', 679, 961, 1.42, 678, 961, 0, 0, 45.8, 60, 139.701053, 35.690046, 1214],
  ];
  assert.equal(data086.RACE_PAIRS.length, 3);
  data086.RACE_PAIRS.forEach((p, i) => {
    const e = expect086[i];
    assert.equal(p.id, e[0]); assert.equal(p.walkApiM, e[1], `${p.id}: walk metres = the gate figure`);
    assert.equal(p.driveApiM, e[2], `${p.id}: drive metres = the gate figure`);
    assert.equal(p.ratio, e[3]); assert.equal(p.walkLengthM, e[4]); assert.equal(p.driveLengthM, e[5]);
    assert.equal(p.startGapM, e[6]); assert.equal(p.goalGapM, e[7]);
    assert.equal(p.corridor25M, e[8]); assert.equal(p.planeM, e[9]);
    assert.equal(p.camLng, e[10]); assert.equal(p.camLat, e[11]); assert.equal(p.camDistanceM, e[12]);
    assert.equal(p.camHeadingDeg, 0); assert.equal(p.camPitchDeg, 48);
    assert.ok(Math.abs(p.driveApiM / p.walkApiM - p.ratio) <= 0.0051, `${p.id}: the ratio is the two API figures' quotient`);
    assert.ok(p.cause.length > 0 && p.startName.length > 0 && p.goalName.length > 0, `${p.id}: endpoints + detour cause named`);
    for (const key of ['walkPts', 'drivePts']) {
      const pts = p[key];
      assert.ok(pts.length >= 8 && pts.length % 2 === 0, `${p.id} ${key}: flat ENU pairs`);
      let sum = 0;
      for (let k = 2; k < pts.length; k += 2) {
        const seg = Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]);
        assert.ok(seg <= 25.05, `${p.id} ${key}: vertex spacing <= 25 m (the bake subdivides at 25 m and rounds coordinates to centimetres, so a subdivided segment can read 25.02)`);
        sum += seg;
      }
      const len = key === 'walkPts' ? p.walkLengthM : p.driveLengthM;
      assert.ok(Math.abs(sum - len) <= 0.51, `${p.id} ${key}: the polyline sums to its baked length`);
    }
  });
  // The race law: fairness first — identical heads at one
  // shared speed until the walk arrives; the walk leg is
  // exactly raceSec; at that moment the car has exactly the
  // measured difference left; then the car arrives and the
  // cycle holds and wraps.
  const cfg086 = exp086.performance.raceRoutes;
  for (const p of data086.RACE_PAIRS) {
    const h0 = tl086.raceHeadsAt(p, cfg086, 0);
    assert.equal(h0.walkHeadM, 0); assert.equal(h0.carHeadM, 0);
    assert.equal(h0.walkSec, cfg086.raceSec, `${p.id}: the walk leg takes raceSec by construction`);
    assert.ok(Math.abs(h0.speedMps - p.walkLengthM / cfg086.raceSec) <= 1e-9, `${p.id}: one shared speed, derived from the walk leg`);
    assert.ok(Math.abs(h0.carSec - cfg086.raceSec * (p.driveLengthM / p.walkLengthM)) <= 1e-6, `${p.id}: the car leg is raceSec x the length ratio`);
    assert.equal(h0.cycleSec, h0.carSec + cfg086.holdSec);
    const hMid = tl086.raceHeadsAt(p, cfg086, cfg086.raceSec / 2);
    assert.equal(hMid.walkHeadM, hMid.carHeadM, `${p.id}: FAIR — identical heads at the shared speed before any arrival`);
    assert.ok(!hMid.walkDone && !hMid.carDone);
    // Sampled, not just the midpoint: at every sampled time
    // before the walk arrives, both heads equal speed x t
    // exactly — the fairness is linear shared motion, not two
    // curves that happen to meet once.
    for (const frac of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const hs = tl086.raceHeadsAt(p, cfg086, cfg086.raceSec * frac);
      const expectM = h0.speedMps * cfg086.raceSec * frac;
      assert.ok(Math.abs(hs.walkHeadM - expectM) <= 0.01 && Math.abs(hs.carHeadM - expectM) <= 0.01, `${p.id}: at ${frac} of the walk leg both heads are at speed x t (${expectM.toFixed(1)} m)`);
    }
    const hWalk = tl086.raceHeadsAt(p, cfg086, cfg086.raceSec);
    assert.ok(hWalk.walkDone, `${p.id}: the pedestrian arrives at raceSec`);
    assert.ok(!hWalk.carDone, `${p.id}: the car is still en route when the pedestrian arrives`);
    assert.ok(Math.abs(hWalk.carRemainingM - (p.driveLengthM - p.walkLengthM)) <= 0.01, `${p.id}: what remains is exactly the measured length difference`);
    const hCar = tl086.raceHeadsAt(p, cfg086, h0.carSec + 0.01);
    assert.ok(hCar.carDone && hCar.phase === 'hold', `${p.id}: the car arrives, then the hold`);
    const hWrap = tl086.raceHeadsAt(p, cfg086, h0.cycleSec + 5);
    const h5 = tl086.raceHeadsAt(p, cfg086, 5);
    assert.ok(Math.abs(hWrap.walkHeadM - h5.walkHeadM) <= 0.01 && Math.abs(hWrap.carHeadM - h5.carHeadM) <= 0.01, `${p.id}: the cycle wraps — the race replays`);
  }
  const viewer = read('src/viewer.ts');
  assert.ok(viewer.includes('raceHeadsAt'), 'the viewer drives the race law');
  assert.ok(viewer.includes('id = "race-pairs"'), 'the pair selector bar exists');
  assert.ok(viewer.includes('RACE_PAIRS.forEach'), 'one button per baked pair');
  assert.ok(viewer.includes('一覧にもどる'), 'the selector carries the return-to-menu button');
  assert.ok(viewer.includes('車の迂回： '), 'the caption names the pair detour cause');
  assert.ok(viewer.includes('徒歩、到着 — 車はまだ走っている'), 'the walk-arrival caption states the car is still en route (distance, never time)');
  assert.ok(viewer.includes('徒歩 © OpenStreetMap contributors / 車 © Overture Maps + OpenStreetMap（ODbL）· Re:Earth Whereabouts'), 'the caption carries both route attributions + Whereabouts (ODbL, every frame)');
  assert.ok(viewer.includes('(stageState as any).racePhase'), 'the probe publishes the race state');
  assert.ok(viewer.includes('raceButtons.forEach((b) => { b.style.background = ""; b.setAttribute("aria-current", "false"); });'), 'the pageshow reset clears the pair buttons highlight with the selection (no stale selected button after a bfcache restore)');
  assert.ok(viewer.includes(' · race '), 'the probe carries the race segment');
  assert.ok(viewer.includes('"raceRoutes", RaceRoutesDesc'), 'the race desc is registered');
  assert.ok(viewer.includes('lng: RACE_META.anchorLng'), 'the race mesh is anchored at the dataset anchor');
  const skipLine = viewer.split('\n').find((l) => l.includes('place.tilesets)'));
  assert.ok(skipLine && !skipLine.includes('raceRoutes'), 'raceRoutes is absent from the tileset-skip chain (tilesets drawn)');
  // The no-travel-time guarantee, scoped honestly: the race
  // caption block (menu + pair captions, the only place race
  // text is composed) contains no seconds figure at all.
  const raceBlock086 = viewer.slice(viewer.indexOf('EXP-086: the distance race'), viewer.indexOf('if (frame.sparkTime'));
  assert.ok(raceBlock086.length > 500, 'the race tick block is located for the caption scan');
  assert.ok(!raceBlock086.includes('秒'), 'no seconds figure anywhere in the race caption block (the piece never states a travel time)');
  const desc086 = read('src/raceRoutesMesh.ts');
  for (const marker of ['attribute float aSide;', 'attribute float aPair;', 'attribute float aMode;', 'attribute float aKind;', 'attribute float aArc;', 'setRace(active: number, walkHeadM: number, carHeadM: number)', 'RACE_PAIRS', 'depthTest: true', 'uWalkHeadM', 'uCarHeadM', 'uActive', 'uMenuBase', 'const DEFAULT_WALK_TINT: [number, number, number] = [1.0, 0.227, 0];', 'i, 1, 2, p.driveLengthM', 'float goalHead = vMode < 0.5 ? uWalkHeadM : uCarHeadM;']) assert.ok(desc086.includes(marker), `desc: ${marker}`);
  console.log('PASS: EXP-086 distance race (the gate re-specified — TIME race rejected: the router car seconds are free-flow, walk wins on time in 0/9 pairs; DISTANCE race adopted with the owner approval: both markers at ONE shared speed, the walk leg = raceSec 24 s by construction, the car still en route by exactly the measured difference; three pairs baked verbatim from the gate cache (品川 港南口→高輪口 walk 1,216 m / drive 2,520 m = 2.07x, endpoint gaps 59/164 m kept unedited; 池袋 552/873 = 1.58x; 新宿 679/961 = 1.42x, the one pair with a measured corridor 45.8 m -> plane 60 m, the uncovered pairs at the flat 50 m rule); polylines sum to the baked lengths at <= 25 m spacing; the law is fair (identical heads until the walk arrives) and wraps after the car arrival + 6 s hold; per-pair north-up framings from the union bbox; captions carry both API metres, the ratio, the rule and the detour cause — and no travel-time figure in the caption block (source-pinned); each mode carries its own start/goal discs at its own snapped endpoints (Shinagawa goals 164 m apart, drawn); tilesets drawn, viewer + desc wiring, ODbL attribution in the caption)');
}

// EXP-091: the baked land-use shares, usage groups and peel clock
// must agree before a real Chrome check can judge the picture.
{
  const peelCode = stripTypeScriptTypes(read('src/peelLayers.ts')).replaceAll('export ', '');
  const tl091 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n' + peelCode + '\n({peelPhaseAt, peelGroupGone, RECIPES, PEEL_META, PEEL_GROUPS});');
  const { PEEL_META: meta, PEEL_GROUPS: groups, peelPhaseAt, peelGroupGone } = tl091;
  assert.equal(meta.groups.length, 8);
  assert.deepEqual(Array.from(meta.groups, g => g.name), ['公園・緑地', '水', '鉄道・港湾', '道路', '公共の建物', '仕事の建物', 'その他', '家']);
  assert.ok(Math.abs(meta.groups.reduce((sum, g) => sum + g.sharePct, 0) - 100) < 0.05);
  assert.ok(Math.abs(meta.groups[7].sharePct - 9.0) < 0.01);
  assert.ok(Math.abs(meta.totalKm2 - 21.816) < 0.01);
  assert.equal(groups.length, 8);
  assert.deepEqual(Array.from(meta.groups, g => g.sharePct), [6.44, 10.46, 1.47, 26.71, 15.55, 26.64, 3.72, 9.0]);
  assert.deepEqual(Array.from(groups, parts => parts.length), [412, 280, 61, 570, 864, 10449, 2143, 4660]);
  assert.equal(groups.flat().length, 19439);
  assert.ok(groups.every(parts => parts.every(part => part.ring.length >= 3)));
  // No ring may collapse below 3 DISTINCT points (quantisation):
  // the mesh triangulates the raw arrays, so a degenerate ring
  // would desync its face indices.
  assert.ok(groups.every(parts => parts.every(part =>
    new Set(part.ring.map(pt => pt[0] + ',' + pt[1])).size >= 3
    && part.holes.every(h => new Set(h.map(pt => pt[0] + ',' + pt[1])).size >= 3))));
  // The final caption's claim is data-backed: offices (LU_1 121)
  // hold more than twice the land of homes.
  assert.ok(Math.abs(meta.facts.officeSharePct - 18.9) < 0.01);
  assert.ok(meta.facts.officeSharePct > 2 * meta.groups[7].sharePct);
  const recipe091 = tl091.RECIPES.find(r => r.id === 'exp091-layer-peel');
  assert.ok(recipe091);
  const cfg = recipe091.performance.layerPeel;
  assert.equal(cfg.publicUsages.length, 3);
  assert.equal(cfg.workUsages.length, 7);
  assert.equal(cfg.homeUsages.length, 2);
  const usages = [...cfg.publicUsages, ...cfg.workUsages, ...cfg.homeUsages];
  assert.equal(new Set(usages).size, usages.length, 'usage lists are pairwise disjoint');
  assert.equal(cfg.tints.length, 8);
  const phase = t => peelPhaseAt({ ...cfg, stepCount: 7 }, t);
  assert.equal(phase(0).totalSec, 74);
  assert.equal(phase(0).uPeel, 0);
  assert.equal(phase(0).step, -1);
  assert.ok(phase(7).uPeel > 0 && phase(7).uPeel < 1);
  assert.equal(phase(7).step, 0);
  assert.ok(Math.abs(phase(8).uPeel - 1) < 1e-9);
  assert.equal(phase(6 + 7 * 8 + 6).uPeel, 7);
  assert.equal(phase(6 + 7 * 8 + 6).step, 7);
  assert.equal(phase(74).uPeel, 0);
  assert.equal(phase(74).step, -1);
  assert.ok(Math.abs(phase(74 + 6 + 2).uPeel - 1) < 1e-9);
  assert.equal(phase(-1).uPeel, 7);
  assert.equal(phase(-74).step, -1);
  assert.equal(peelGroupGone(1, 0), true);
  assert.equal(peelGroupGone(0.5, 0), false);
  assert.equal(peelGroupGone(7, 6), true);
  assert.equal(peelGroupGone(7, 7), false);
  for (const marker of ['peelPhaseAt', 'setPeel', 'layerPeel']) assert.ok(viewer.includes(marker), marker);
  assert.ok(read('src/recipes.ts').includes('exp091-layer-peel'));
  console.log('PASS: EXP-091 layer peel (baked shares and parts, disjoint building usages, 74-second law and wrap, viewer wiring)');
}

// EXP-092: pin the survey, the two record sites and the playback clock.
{
  const priceCode = stripTypeScriptTypes(read('src/priceHistory.ts')).replaceAll('export ', '');
  const tl092 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n' + priceCode + '\n({priceTimelineAt, RECIPES, PRICE_META, PRICE_POINTS});');
  const { PRICE_META: meta, PRICE_POINTS: points, priceTimelineAt } = tl092;
  assert.equal(meta.pointCount, 458);
  assert.equal(points.length, 458);
  assert.deepEqual(Array.from(meta.keyYears), [1983, 1988, 1991, 1994, 1998, 2002, 2006, 2010, 2015, 2020, 2025]);
  assert.equal(meta.yearStats.length, 43);
  const stats = year => meta.yearStats[year - 1983];
  assert.deepEqual({ ...stats(1991) }, { year: 1991, n: 86, medianMan: 1200, share10mPct: 58.1, maxMan: 3850 });
  assert.equal(stats(2002).n, 251);
  assert.equal(stats(2002).medianMan, 135);
  // The share counts prices strictly above 10M yen (the captions'
  // 「超」): one 2002 point sits exactly at 10M and is excluded.
  assert.equal(stats(2002).share10mPct, 6.8);
  assert.equal(stats(2025).n, 198);
  assert.equal(stats(2025).maxMan, 6050);
  const ginza = meta.heroes['中央区銀座4丁目103番1外'];
  assert.equal(ginza.p1991, 38500000);
  assert.equal(ginza.p2002, 9880000);
  assert.equal(ginza.p2025, 32100000);
  const nishi = meta.heroes['新宿区西新宿1丁目7番3'];
  assert.equal(nishi.p1991, 38500000);
  assert.equal(nishi.p2002, 9380000);
  assert.equal(nishi.p2025, 22200000);
  assert.deepEqual([meta.panelIndex[1991], meta.panelIndex[2002], meta.panelIndex[2025]], [100, 18, 37]);
  for (const { h } of points) {
    assert.ok(Array.isArray(h));
    assert.equal(h.length, 11);
    assert.ok(h.every(v => v >= 0 && v <= 300));
  }
  // The presence mask is the surveyed truth the shader shows: at
  // every key year, the points whose bit is set are exactly the
  // points the survey counted that year.
  for (let i = 0; i < meta.keyYears.length; i++) {
    assert.equal(points.filter(p => (p.mask >> i & 1) === 1).length, stats(meta.keyYears[i]).n, 'mask count at ' + meta.keyYears[i]);
  }
  assert.equal(points.filter(p => p.hero > 0).length, 2);
  assert.equal(points.filter(p => p.hero === 1).length, 1);
  assert.equal(points.filter(p => p.hero === 2).length, 1);
  assert.ok(Math.abs(points.find(p => p.hero === 1).h[2] - 280.3) < 0.2);
  assert.ok(Math.abs(points.find(p => p.hero === 2).h[2] - 280.3) < 0.2);
  assert.ok(Math.abs(points.find(p => p.hero === 1).h[10] - 273.4) < 0.2);
  assert.ok(Math.abs(points.find(p => p.hero === 2).h[10] - 259.3) < 0.2);
  // Identity pins: the heroes are specific surveyed lots, so their
  // baked positions and presence masks are pinned exactly (Ginza
  // enters the survey after 1983 — mask bit 0 clear; Nishi-Shinjuku
  // is present at every key year).
  const hero1 = points.find(p => p.hero === 1);
  const hero2 = points.find(p => p.hero === 2);
  assert.deepEqual([hero1.x, hero1.z, hero1.mask], [-3137.2, -1590.1, 2046]);
  assert.deepEqual([hero2.x, hero2.z, hero2.mask], [2850.2, 529.6, 2047]);
  assert.equal(points.filter(p => p.h[2] > 0).length, 86);
  assert.equal(points.filter(p => p.h[10] > 0).length, 198);

  const recipe = tl092.RECIPES.find(r => r.id === 'exp092-price-evolution');
  assert.ok(recipe);
  const cfg = recipe.performance.priceEvolution;
  assert.deepEqual({ ...cfg }, { introSec: 6, toPeakSec: 14, peakHoldSec: 5, toPresentSec: 40, finalSec: 10, columnM: 40 });
  for (const [t, year, phase] of [
    [0, 1983, -1], [6, 1983, 0], [13, 1987, 0], [20, 1991, 1], [22.5, 1991, 1],
    [25, 1991, 2], [42, 2005.45, 2], [45, 2008, 2],
    [65, 2025, 3], [70, 2025, 3], [75, 1983, -1], [-1, 2025, 3],
  ]) {
    assert.deepEqual({ ...priceTimelineAt(cfg, t) }, { year, phase, totalSec: 75 }, 't=' + t);
  }
  // House contract scope (same as every EXP block): source pins
  // establish that the wiring exists in the shipped source and the
  // data pins above establish what it draws; runtime behaviour is
  // verified through the stage probe at the owner's Chrome CHECK,
  // not by these static assertions.
  for (const marker of ['priceTimelineAt', 'setYear', 'priceEvolution', 'registerMesh("priceColumns"', 'setYear(year)', 'addEventListener("change", resumeFromSlider)']) assert.ok(viewer.includes(marker), marker);
  // The borrowed format is a FIXED camera: all three shots are the
  // same camera, so every loop shows every year from one viewpoint.
  const shots092 = recipe.performance.shots;
  assert.equal(shots092.length, 3);
  for (const shot of shots092) assert.deepEqual({ ...shot.camera }, { ...shots092[0].camera });
  assert.ok(read('src/recipes.ts').includes('exp092-price-evolution'));
  console.log('PASS: EXP-092 price evolution (baked survey and heroes, 75-second law and wrap, viewer wiring)');
}

// EXP-088: pin the gate figures, the baked route + ghost, the
// draw clock's climax and the far camera's two framings.
{
  const farCode = stripTypeScriptTypes(read('src/farRoute.ts')).replaceAll('export ', '');
  const tl088 = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n' + farCode + '\n({farTimelineAt, farCameraAt, RECIPES, FAR_META, FAR_ROUTE, PLACES});');
  const { FAR_META: meta, FAR_ROUTE: route, farTimelineAt, farCameraAt } = tl088;
  // The gate's figures, exactly (EXP-088.md): the API's own
  // metres / nominal seconds, the gate's straight and ratio.
  assert.deepEqual({ ...meta }, {
    anchorLng: 139.767049, anchorLat: 35.681126,
    apiM: 224475, apiSec: 13591, gateStraightM: 106492, gateRatio: 2.11,
    destName: '長野県南佐久郡南相木村三川立原', destLng: 138.654842, destLat: 36.006772,
    ghostM: 106654, remainingAtGhostM: 117818,
    finalCamLng: 139.10234, finalCamLat: 36.01283, spanEM: 119507, spanNM: 74284,
  });
  assert.equal(route.pts.length / 2, 4966);
  assert.equal(route.hs.length, 4966);
  assert.equal(route.ghostPts.length / 2, 73);
  assert.equal(route.ghostHs.length, 73);
  assert.equal(route.lengthM, 224472);
  assert.ok(Math.abs(route.lengthM - meta.apiM) <= 5, 'baked length reproduces the API metres');
  const plen = p => { let t = 0; for (let i = 1; i < p.length / 2; i++) t += Math.hypot(p[i * 2] - p[(i - 1) * 2], p[i * 2 + 1] - p[(i - 1) * 2 + 1]); return t; };
  assert.ok(Math.abs(plen(route.pts) - route.lengthM) < 1);
  // The ghost's baked length reproduces the gate's straight
  // figure (different origins — the gate's KSJ point vs the
  // geometry's endpoints — so the pin is the bake's 500 m
  // tolerance, not an equality).
  assert.ok(Math.abs(plen(route.ghostPts) - meta.gateStraightM) <= 500);
  assert.equal(meta.remainingAtGhostM, route.lengthM - meta.ghostM);
  assert.ok(meta.remainingAtGhostM > 115000 && meta.remainingAtGhostM < 121000, 'about 118 km remains at the climax');
  // The staging profile: finite everywhere, and no edge
  // falls steeper than the bake's grade rule (0.08 plus the
  // 0.3 m rounding allowance the build script asserts with).
  const cum = [0];
  for (let i = 1; i < route.pts.length / 2; i++) cum.push(cum[i - 1] + Math.hypot(route.pts[i * 2] - route.pts[(i - 1) * 2], route.pts[i * 2 + 1] - route.pts[(i - 1) * 2 + 1]));
  for (let i = 0; i < route.hs.length; i++) {
    assert.ok(Number.isFinite(route.hs[i]));
    if (i > 0) assert.ok(Math.abs(route.hs[i] - route.hs[i - 1]) <= 0.08 * (cum[i] - cum[i - 1]) + 0.3, 'grade at ' + i);
  }
  assert.equal(route.hs[0], 303.1);
  assert.equal(route.hs[route.hs.length - 1], 932.6);

  const recipe = tl088.RECIPES.find(r => r.id === 'exp088-farthest-drive');
  assert.ok(recipe);
  const cfg = recipe.performance.farRoute;
  assert.deepEqual({ ...cfg, tint: [...cfg.tint], ghostTint: [...cfg.ghostTint] }, {
    drawToGhostSec: 40, beatSec: 3, drawRestSec: 45, arriveSec: 12,
    backM: 1800, camUpM: 700, blendStartFrac: 0.15, blendEndFrac: 0.6,
    finalDistanceM: 190000, finalHeadingDeg: 300, finalPitchDeg: 50,
    widthM: 700, ghostWidthM: 350, ghostBase: 0.16, startDiscM: 900, destDiscM: 2200,
    tint: [1.0, 0.227, 0], ghostTint: [0.45, 0.58, 0.85],
  });
  const tl = t => farTimelineAt({ totalM: route.lengthM, ghostM: meta.ghostM }, cfg, t);
  assert.equal(tl(0).cycleSec, 100);
  assert.deepEqual([tl(0).phase, tl(0).drawM], ['draw', 0]);
  assert.ok(Math.abs(tl(20).drawM - meta.ghostM / 2) < 1e-6);
  // The climax: at drawToGhostSec the frontier is EXACTLY the
  // ghost's whole length, and it holds there through the beat.
  assert.deepEqual([tl(40).phase, tl(40).drawM, tl(40).ghostDim], ['beat', meta.ghostM, 1]);
  assert.ok(Math.abs(tl(41.5).beat - 1) < 1e-9);
  assert.deepEqual([tl(43).phase, tl(43).drawM, tl(43).ghostDim], ['draw2', meta.ghostM, 0.45]);
  assert.ok(Math.abs(tl(65.5).drawM - (meta.ghostM + route.lengthM) / 2) < 1e-6);
  assert.deepEqual([tl(88).phase, tl(88).drawM], ['arrive', route.lengthM]);
  assert.deepEqual([tl(100).phase, tl(100).drawM], ['draw', 0], 'the cycle wraps');
  assert.deepEqual([tl(-1).phase, tl(-1).drawM], ['arrive', route.lengthM], 'negative time wraps too');

  const anchor = { lng: meta.anchorLng, lat: meta.anchorLat };
  const metaArg = { totalM: route.lengthM, ghostM: meta.ghostM, finalCamLng: meta.finalCamLng, finalCamLat: meta.finalCamLat };
  const cam088 = t => farCameraAt(tl088.PLACES[recipe.place].camera, anchor, route, metaArg, cfg, t);
  const c0 = cam088(0);
  assert.equal(c0.phase, 'draw');
  assert.ok(Math.abs(c0.camera.lng - anchor.lng) < 0.05 && Math.abs(c0.camera.lat - anchor.lat) < 0.05, 'departure framing sits over Tokyo Station');
  assert.ok(c0.camera.distance < 6000, 'departure is a chase framing, not the wide');
  const cArr = cam088(95);
  assert.equal(cArr.phase, 'arrive');
  assert.deepEqual(
    { lng: cArr.camera.lng, lat: cArr.camera.lat, distance: cArr.camera.distance, heading: cArr.camera.heading, pitch: cArr.camera.pitch, height: cArr.camera.height },
    { lng: meta.finalCamLng, lat: meta.finalCamLat, distance: 190000, heading: 300, pitch: -50, height: 0 },
    'the arrival frame is exactly the baked wide',
  );
  const cMid = cam088(50);
  assert.ok(cMid.camera.distance > c0.camera.distance && cMid.camera.distance < 190000, 'the blend is under way mid-draw');
  // House contract scope (same as every EXP block): source pins
  // establish that the wiring exists in the shipped source and
  // the data pins above establish what it draws; runtime
  // behaviour is verified through the stage probe at the
  // owner's Chrome CHECK, not by these static assertions.
  for (const marker of ['farCameraAt', 'setDraw', 'farRoute', 'registerMesh("farRoute"', 'setDraw(fc088.drawM']) assert.ok(viewer.includes(marker), marker);
  assert.ok(read('src/recipes.ts').includes('exp088-farthest-drive'));
  console.log('PASS: EXP-088 farthest drive (gate figures, baked route and ghost, 100-second draw law with climax hold, far camera framings, viewer wiring)');
}
