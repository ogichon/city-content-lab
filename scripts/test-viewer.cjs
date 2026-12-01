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
const timeline = vm.runInNewContext(recipeCode + '\n' + stageCode + '\n({stageFrame, RECIPES, PLACES});');
const performances = timeline.RECIPES.filter(r => r.performance);
assert.equal(performances.length, 19);
for (const recipe of performances.filter(r => r.performance.progressCurve !== 'tide' && !r.performance.water)) {
  assert.equal(recipe.performance.shots.length, 3);
  const total = recipe.performance.shots.reduce((n, shot) => {
    assert.ok(Number.isFinite(shot.durationSec) && shot.durationSec > 0);
    for (const value of Object.values(shot.camera)) assert.ok(Number.isFinite(value));
    return n + shot.durationSec;
  }, 0);
  assert.ok(total >= 18 && total <= 30);
  assert.equal(timeline.stageFrame(recipe, total + 1).progress, 1 / total);
  const once = {...recipe, performance: {...recipe.performance, loop: false}};
  const end = timeline.stageFrame(once, total + 10);
  assert.equal(end.playing, false); assert.equal(end.progress, 1); assert.equal(end.shotIndex, 2);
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
assert.ok(viewer.includes('transmittance: false'), 'stage disables aerial-perspective transmittance');
assert.ok(viewer.includes('lit: false'), 'stage runs terrain unlit');
assert.ok(viewer.includes('hazeDensityScale: 0'), 'stage zeroes cloud haze density');
assert.ok(viewer.includes('stage-probe') && viewer.includes('sampleProbe'), 'stage luminance probe present');
console.log('PASS: EXP-016 stage grade (unlit ground, no transmittance, no haze) + luminance probe');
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
