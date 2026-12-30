// Recipe system — the core of the batch-prototyping engine.
// Every render must be reproducible from a recipe: place + camera + time
// grading + visual mode + animation + seed + code version.
// public/recipes/*.json mirrors these definitions as the durable record.

export type Mode = "material" | "growth" | "lift" | "standard";
export type GrowthOrder = "center-out" | "low-to-high" | "random" | "giants-last";

export interface PlaceDef {
  label: string;
  note: string;
  tilesets: string[];
  camera: { lng: number; lat: number; distance: number; heading: number; pitch: number; roll: number };
}

export const PLACES: Record<string, PlaceDef> = {
  tokyo: {
    label: "東京駅",
    note: "PLATEAU 千代田区+中央区 LOD2（テクスチャなし・白モデル）",
    tilesets: [
      "https://assets.cms.plateau.reearth.io/assets/db/070026-aa27-431b-8d53-7cc6b03244f8/13101_chiyoda-ku_pref_2023_citygml_1_op_bldg_3dtiles_13101_chiyoda-ku_lod2_no_texture/tileset.json",
      "https://assets.cms.plateau.reearth.io/assets/4c/f2436a-e2be-40e2-83da-f1781f36e30b/13102_chuo-ku_pref_2023_citygml_1_op_bldg_3dtiles_13102_chuo-ku_lod2_no_texture/tileset.json",
    ],
    camera: { lng: 139.7671, lat: 35.6812, distance: 520, heading: 55, pitch: -48, roll: 0 },
  },
  tocho: {
    label: "都庁（新宿）",
    note: "PLATEAU 新宿区 LOD2（テクスチャなし・白モデル）",
    tilesets: [
      "https://assets.cms.plateau.reearth.io/assets/f0/840fc4-114c-41e4-9a65-67768efd3629/13104_shinjuku-ku_pref_2023_citygml_2_op_bldg_3dtiles_13104_shinjuku-ku_lod2_no_texture/tileset.json",
    ],
    camera: { lng: 139.6917, lat: 35.6896, distance: 560, heading: 40, pitch: -46, roll: 0 },
  },
  // EXP-066: Sumida — the Skytree field. There is NO viewer
  // tileset for Sumida (Chiyoda/Chuo/Shinjuku only), and this
  // place carries none: the ground is the photo basemap and
  // terrain alone, and the subject is the point desc's tower
  // (src/skytreePointsMesh.ts) anchored at the tower itself.
  // The default camera is EXP-066's principal shot (the
  // recipe overrides it with the same keyframe). Session 2
  // brought the framing in close (CHECK 1: the session-1
  // wides left the band a ~20 px pillar): the eye now sits
  // at 256 m, below the decks, looking up the shaft.
  sumida: {
    label: "墨田（東京スカイツリー）",
    note: "ビューア用タイルセットなし — 地面写真と地形のみ。被写体は実メッシュ由来の点群（EXP-066）",
    tilesets: [],
    camera: { lng: 139.810709, lat: 35.7100375, distance: 2450, heading: 335, pitch: -6, roll: 0 },
  },
  // EXP-072: the Yamanote loop field — all three viewer
  // tilesets (Chiyoda + Chuo + Shinjuku), because the ring
  // threads all three wards (the gate measured ~67% of the
  // ring inside the three-ward fabric; the northern arc and
  // the Shinagawa side run over the photo basemap where the
  // stage has no tileset — recorded in EXP-072.md). The
  // default camera is the piece's wide: the loop centroid
  // (the baked dataset's anchor) at the projCal-verified
  // whole-loop framing.
  loop: {
    label: "山手線環（千代田・中央・新宿）",
    note: "PLATEAU 千代田区+中央区+新宿区 LOD2（テクスチャなし・白モデル）",
    tilesets: [
      "https://assets.cms.plateau.reearth.io/assets/db/070026-aa27-431b-8d53-7cc6b03244f8/13101_chiyoda-ku_pref_2023_citygml_1_op_bldg_3dtiles_13101_chiyoda-ku_lod2_no_texture/tileset.json",
      "https://assets.cms.plateau.reearth.io/assets/4c/f2436a-e2be-40e2-83da-f1781f36e30b/13102_chuo-ku_pref_2023_citygml_1_op_bldg_3dtiles_13102_chuo-ku_lod2_no_texture/tileset.json",
      "https://assets.cms.plateau.reearth.io/assets/f0/840fc4-114c-41e4-9a65-67768efd3629/13104_shinjuku-ku_pref_2023_citygml_2_op_bldg_3dtiles_13104_shinjuku-ku_lod2_no_texture/tileset.json",
    ],
    camera: { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38, roll: 0 },
  },
};

// Time grading presets. Ground photo is baked daylight, so grading is done
// via photo tint + ambient + exposure. Night values never go below the
// v14-proven floor (tint 0x51628c / ambient 0.6 / exposure 1.7 family).
export const TIMES: Record<string, { label: string; iso: string; groundTint: number; ambient: number; exposure: number }> = {
  day: { label: "昼 12:00 JST", iso: "2026-11-05T12:00:00+09:00", groundTint: 0xffffff, ambient: 0, exposure: 1.0 },
  sunset: { label: "夕 17:40 JST", iso: "2026-11-05T17:40:00+09:00", groundTint: 0xd8a878, ambient: 0.15, exposure: 1.05 },
  // EXP-023 diagnostic: sunset's grading with the sun still up (16:25, sun
  // ≈ +2.6°) — isolates sun position as the single variable vs sunset.
  golden: { label: "夕 16:25 JST", iso: "2026-11-05T16:25:00+09:00", groundTint: 0xd8a878, ambient: 0.15, exposure: 1.05 },
  // EXP-026: afternoon sun for the shadow-only piece. High enough that the
  // photo ground stays lit (the ground is the canvas the shadows fall on),
  // low enough for shadows several times the building height. The stage
  // sweep (performance.sunSweep) starts at this preset's instant.
  shadowpm: { label: "午後 14:45 JST", iso: "2026-11-05T14:45:00+09:00", groundTint: 0xffffff, ambient: 0.25, exposure: 1.15 },
  night: { label: "夜 21:00 JST", iso: "2026-11-05T21:00:00+09:00", groundTint: 0x51628c, ambient: 0.6, exposure: 1.7 },
};

// Material definitions for EXP-003. Each material is expressed ONLY with
// what Navara's FeatureEvaluator can actually do (color / metalness /
// roughness / opacity / emissive). Anything needing true refraction or
// environment-mapped reflection beyond this is recorded as NOT achieved
// and routed to the Blender track — never reported as implemented.
export interface MaterialDef {
  label: string;
  // color may be height-graded: [lowHex, highHex] interpolated by height.
  color: [number, number];
  metalness: number;
  roughness: number;
  opacity: number;
  emissive: [number, number];
  emissiveIntensity: number;
  note: string;
}

export const MATERIALS: Record<string, MaterialDef> = {
  porcelain: {
    label: "陶器 Porcelain",
    color: [0xe8e2d4, 0xf7f2e6], metalness: 0.0, roughness: 0.35, opacity: 1,
    emissive: [0x000000, 0x000000], emissiveIntensity: 0,
    note: "白磁のような均一な質感。形状が最も読みやすいはず、という仮説の基準案。",
  },
  gold: {
    label: "黄金 Gold",
    color: [0x9d510e, 0xffe8a0], metalness: 0.85, roughness: 0.3, opacity: 1,
    emissive: [0x201003, 0x694a12], emissiveIntensity: 0.35,
    note: "AWAKENING Goldの実証パレットを素材として再解釈。高さグラデーションで形状を保持。",
  },
  chrome: {
    label: "クローム Chrome",
    color: [0x8a939c, 0xe8eef2], metalness: 1.0, roughness: 0.12, opacity: 1,
    emissive: [0x000000, 0x000000], emissiveIntensity: 0,
    note: "金属反射は環境マップ依存。Navara上では近似に留まる可能性を明記する。",
  },
  ice: {
    label: "氷 Ice",
    color: [0x9fd4e8, 0xeaf7ff], metalness: 0.1, roughness: 0.15, opacity: 0.82,
    emissive: [0x0a2432, 0x1d4a5e], emissiveIntensity: 0.4,
    note: "半透明+微発光で氷の冷たさを近似。真の屈折は未実装（Blender候補）。",
  },
  glass: {
    label: "ガラス Glass",
    color: [0xbfe3dd, 0xf2fffc], metalness: 0.2, roughness: 0.08, opacity: 0.45,
    emissive: [0x000000, 0x000000], emissiveIntensity: 0,
    note: "透明度が高いほど建物形状が溶けるリスク。形状可読性とのトレードオフを測る案。",
  },
  crystal: {
    label: "発光クリスタル Crystal",
    color: [0x2a1a4a, 0x7a4ae8], metalness: 0.3, roughness: 0.2, opacity: 0.95,
    emissive: [0x4a1a8a, 0xb47aff], emissiveIntensity: 1.4,
    note: "選択的ブルームで発光させる。夜景前提。派手さと形状保持のバランスを測る。",
  },
};

export interface Recipe {
  id: string;
  experiment: string;
  title: string;
  place: keyof typeof PLACES;
  time: keyof typeof TIMES;
  mode: Mode;
  group?: "controlled" | "best";
  cameraOverride?: Partial<PlaceDef["camera"]>;
  material?: keyof typeof MATERIALS;
  growthOrder?: GrowthOrder;
  performance?: {
    shots: Array<{ camera: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number }; durationSec: number; ease?: "linear" | "inout" | "out" }>;
    timeFrom?: string;
    timeTo?: string;
    loop?: boolean;
    progressCurve?: "linear" | "tide"; clouds?: "off";
    water?: { maxHeight: number };
    // EXP-023 round-3 diagnostic opt-ins (viewer.ts). Existing recipes
    // never set these, so their behaviour is unchanged.
    sunFix?: boolean;
    waterHide?: boolean;
    // EXP-023 final diagnostic opt-in (viewer.ts): in stage mode only,
    // replaces the time preset's ambient intensity with this value
    // (round-3 fix 3 — raise the ambient floor). Existing recipes never
    // set it, so their behaviour is unchanged.
    ambientLift?: number;
    // EXP-026 opt-ins (viewer.ts / stage.ts). shadowOnly renders the 3D
    // Tiles layers as pure shadow casters: the layer model makes the
    // colour pass fully transparent while castShadow stays on, so only
    // the buildings' real shadows remain on the ground. sunSweep drives
    // view.atmosphere.date across the stage timeline (one clock for the
    // sun; stage.ts interpolates it). Existing recipes never set these,
    // so their behaviour is unchanged.
    shadowOnly?: boolean;
    sunSweep?: { fromIso: string; toIso: string };
    // D1 diagnostic opt-in (viewer.ts; EXP-026 appendix). NOT a piece:
    // on a shadowOnly clone, additionally enable the SDK's shadow map
    // debug viewers (view.shadowMapViewersEnabled) so a real-Chrome
    // session can see whether building depth reaches the cascade
    // shadow maps at all — the caster-side / receive-side
    // discrimination for the EXP-026 shadow blocker. Viewer-side only:
    // stage.ts is untouched and the stage timeline is identical to
    // exp026-shadow-only. Existing recipes never set this, so their
    // behaviour is unchanged.
    shadowDiag?: boolean;
    // EXP-027 opt-in (viewer.ts / stage.ts). band renders the night city
    // dark except the height stratum at the viewer's eye height: stage.ts
    // derives the band height from the stage camera (distance x
    // sin|pitch|) and the viewer glows every building whose real
    // bldg:measuredHeight falls within halfWidth of it. Existing recipes
    // never set this, so their behaviour is unchanged.
    band?: { halfWidth: number };
    // EXP-028 opt-in (viewer.ts / stage.ts). front is the sound front:
    // a flash at the recipe target, then each building flashes for
    // flashSec at the moment the front — expanding at speed m/s (the
    // real speed of sound, 343; no time compression) — reaches the
    // building's real centroid distance from the target. cycleSec
    // restarts the flash inside the stage loop; places names the
    // readout's landmark band by radius (m from the target, ascending).
    // Existing recipes never set this, so their behaviour is unchanged.
    // EXP-049 opt-in: centers names the strike points explicitly —
    // ALL of them, the recipe target included as the first entry.
    // A building then flashes when the FIRST front reaches it
    // (arrival = min over centers of distance / speed; the strikes
    // are simultaneous, so both fronts share the one published
    // frontRadius). Absent, the single center is the recipe target
    // and behaviour is EXP-028's exactly. See EXP-049.md.
    front?: { speed: number; flashSec: number; cycleSec: number; places?: Array<{ at: number; label: string }>; centers?: Array<{ lng: number; lat: number; label: string }>; ember?: { hex: number; intensity?: number; tint?: number; decaySec?: number; stepRead?: boolean } };
    // EXP-054 opt-in (viewer.ts front style): ember is the passed
    // state — a building the front has already passed this cycle
    // (frontRadius - dist > speed * flashSec) holds a faint steady
    // emissive instead of returning to the dark base, so the ground
    // the front has crossed stays readable. The flash itself (the
    // arrival instant) is unchanged; EXP-028/048/049 never set this,
    // so their behaviour is unchanged. See EXP-054.md.
    // EXP-060 opt-in: when ember names tint/decaySec instead of
    // intensity, the passed state takes the tint x decay form —
    // the ember leaves the emissive channel (an unlit addend,
    // identical on every face: the arithmetic of EXP-054's CHECK 2
    // failure) and becomes a diffuse blend, color = base lerped
    // toward hex by tint x exp(-tau / decaySec), tau = seconds
    // since the building's flash ended, emissive 0 — so the
    // scene lighting carries the building's own per-face shading
    // through the ember, and the warmth cools back to the base
    // behind the front (a wake, not a filled disc). The legacy
    // intensity form stays for exp054's retained take verbatim.
    // See EXP-060.md.
    // EXP-069 opt-in: when a tint-form ember names stepRead, the
    // ?tintstep=0.3|0.6|1.0 diagnostic (stage.ts's
    // tintStepCondition; viewer.ts's tint branch) may force the
    // blend factor to a constant beta with no decay, so the
    // practical beta floor is measured in real Chrome before the
    // decay design is judged. Unflagged runs never enter the step
    // branch. See EXP-069.md.
    // EXP-048 opt-in (viewer.ts / frontRingMesh.ts). frontRing
    // draws EXP-028's front itself as a ring: a custom MeshDesc
    // annulus (src/frontRingMesh.ts) centred on the recipe target,
    // its radius driven per tick by the SAME frontRadius stage.ts
    // publishes for front — so the ring and the ignition wave run
    // in one frame. bandWidth is the drawn band's width (m); height
    // is the ring plane's float above the target's terrain (m —
    // humo Day 11's +15 m form, depth test off, additive).
    // bandScale (the piece only; absent on the spike) grows the
    // band with the front's radius — effective width =
    // max(bandWidth, radius x bandScale) — the spike proof's
    // large-radius reservation answered in the shader (EXP-048.md).
    // Requires front on the same recipe. Existing recipes never
    // set this, so their behaviour is unchanged. See EXP-048.md.
    frontRing?: { bandWidth: number; height: number; bandScale?: number };
    // EXP-031 opt-in (viewer.ts / stage.ts). drop is free fall read as
    // a clock: every building ignites at the moment an object dropped
    // from its roof would land, t = sqrt(2h/g) with h = its real
    // bldg:measuredHeight and g = 9.8 — no time compression, no
    // reordering, so the landing order IS the district's real height
    // distribution. At its landing moment a building flashes
    // (flashSec, the EXP-028 front flash values), then settles to a
    // steady warm emissive for the rest of the cycle. cycleSec
    // restarts the drop from a fully dark city. Buildings with no
    // measured height never land. Existing recipes never set this,
    // so their behaviour is unchanged.
    drop?: { g: number; flashSec: number; cycleSec: number };
    // EXP-032 opt-in (viewer.ts / stage.ts). corridor carves a sight
    // line to Tokyo Station: from the recipe camera, the buildings
    // whose real centroid intersects the sight volume to the
    // station's roofline are the blockers, and only they are hidden.
    // targetLng/targetLat are the station feature's real centroid
    // (bldg_ee9399f7-2000-42f7-b2d3-1442504b4374) and targetHeight its
    // real bldg:measuredHeight; the sight test itself is stage.ts's
    // corridorClass, shared with the tests. The phases are pure
    // functions of the loop ratio: occluded until flagFrom, amber
    // flag in camera-distance order until openFrom, hide
    // nearest-first until holdFrom, then hold on the revealed
    // station. stationId is the station feature's gml:id — it alone
    // receives the warm lift once the corridor opens. Existing
    // recipes never set this, so their behaviour is unchanged.
    corridor?: { targetLng: number; targetLat: number; targetHeight: number; halfWidth: number; stationId: string; flagFrom: number; openFrom: number; holdFrom: number; lift?: boolean };
    // EXP-043 opt-in extension of the corridor above (viewer.ts).
    // lift: true makes the STANDING city carry the EXP-029 survivor
    // lift (porcelain 0xbfc9d9 x 0.75) from the first frame — every
    // non-blocker, and every blocker outside its flag/hide moment,
    // renders as a lit porcelain mass instead of the dark base mass.
    // This is EXP-032's recorded prescription for its re-draw: in
    // EXP-032 the standing city carried no emissive lift in any
    // phase, so at night the corridor's walls were invisible and
    // the disappearances were events without objects. The station
    // keeps its own warm lift from the opening phase on, so the
    // corridor still terminates on a distinctly lit building.
    // Recipes without lift (exp032-corridor) are unchanged.
    // EXP-033 opt-in (viewer.ts / stage.ts). record is the record-
    // completeness portrait: a building's presence is decided only
    // by the completeness of its real PLATEAU record (stage.ts's
    // recordClassOf, shared with the tests). The loop is divided
    // into cycles of cycleSec; within a cycle every building starts
    // as the dark base mass, FULL-record buildings ignite at
    // fullFromSec (all at once — the rule admits no ordering inside
    // a class), PARTIAL-record buildings turn translucent ghosts at
    // partialFromSec, and from holdFromSec the completed portrait
    // holds. NONE-record buildings never light. Existing recipes
    // never set this, so their behaviour is unchanged.
    record?: { cycleSec: number; fullFromSec: number; partialFromSec: number; holdFromSec: number };
    // EXP-034 opt-in (viewer.ts / stage.ts). floors reads the city
    // by TWO rulers in alternating cycles of cycleSec: even cycles
    // ignite each building at secPerFloor x its real
    // bldg:storeysAboveGround (stage.ts's storeysTimeSec — counting,
    // a uniform tick per floor), odd cycles re-read the same city by
    // real bldg:measuredHeight via stage.ts's landingTimeSec (the
    // EXP-031 fall, g from the recipe). Encoding is EXP-031's
    // verbatim: flashSec flash (0xdde3ff x 1.8) at the ignition
    // moment, then a steady warm emissive for the rest of the cycle.
    // A building whose value on the cycle's axis is unrecorded never
    // ignites in that cycle. Existing recipes never set this, so
    // their behaviour is unchanged.
    floors?: { secPerFloor: number; flashSec: number; cycleSec: number; g: number };
    // EXP-035 opt-in (viewer.ts / stage.ts). radius is the camera-
    // relative gate: a building is lit only while the HORIZONTAL
    // distance between its real centroid and the stage camera's own
    // ground point is within radiusM (stage.ts's withinRadius,
    // shared with the tests; the centre is derived in stage.ts from
    // the interpolated stage camera). Entering the disc flashes
    // (flashSec, the EXP-028/031 flash values), inside settles to a
    // steady warm emissive, leaving returns to the dark mass at
    // once. Existing recipes never set this, so their behaviour is
    // unchanged.
    radius?: { radiusM: number; flashSec: number };
    // EXP-036 opt-in (viewer.ts / stage.ts). usage is the usage
    // rotation: at any moment exactly ONE real usage category
    // (bldg:usage) is lit — the loop rotates through the recipe's
    // categories in order, phaseSec each (stage.ts's usagePhaseAt,
    // shared with the tests). A category lights with a flashSec
    // flash on phase entry (the EXP-028/031 values), then settles
    // warm; when the phase changes the previous category returns to
    // the dark mass at once — no overlap, no residue. Categories
    // not in the list, the explicit 不明, and buildings with no
    // usage record never light. Existing recipes never set this, so
    // their behaviour is unchanged.
    usage?: { categories: string[]; phaseSec: number; flashSec: number };
    // EXP-042 opt-in (viewer.ts / stage.ts). radiusUsage is the
    // COMBINATION of EXP-035's radius gate and EXP-036's usage
    // rotation: a building is lit only while it is BOTH inside the
    // camera-relative disc (radiusM from the stage camera's ground
    // point, stage.ts's withinRadius) AND of the moment's one
    // active usage category (stage.ts's usagePhaseAt over the
    // recipe's categories, phaseSec each). stage.ts publishes the
    // two proven states side by side (the ground point from the
    // interpolated camera; the phase from the loop clock) and the
    // viewer conjoins them per feature. Becoming lit — by entering
    // the disc, or by the phase turning to the building's usage
    // while it stands inside — flashes (flashSec, the EXP-028/031
    // values), then settles warm; ceasing to be lit for either
    // reason returns to the dark mass at once. Categories not in
    // the list, the explicit 不明, and buildings with no usage
    // record never light. Existing recipes never set this, so
    // their behaviour is unchanged.
    radiusUsage?: { radiusM: number; categories: string[]; phaseSec: number; flashSec: number };
    // EXP-037 opt-in (viewer.ts). voidGround replaces the time
    // preset's groundTint with 0x000000 for this recipe's photo
    // raster layer only: the stage ground is unlit and governed by
    // the tint alone (the EXP-016 finding), so a zero tint
    // extinguishes the photo basemap completely and the ground
    // becomes a uniform black plane — the void the skyline floats
    // in. The terrain mesh stays, so the plane and the horizon
    // remain. Existing recipes never set this, so their ground is
    // unchanged. See EXP-037.md (the spike record).
    voidGround?: boolean;
    // EXP-037 opt-in (viewer.ts / stage.ts). skyline is the
    // descending height threshold: the loop steps through the
    // recipe's thresholds (metres, descending), stepSec each
    // (stage.ts's skylinePhaseAt, shared with the tests); a
    // building lights iff its real bldg:measuredHeight is at or
    // above the current threshold (stage.ts's skylineStateAt,
    // shared with the tests). A building newly admitted at a step
    // flashes for flashSec (the EXP-028/031 flash values), then
    // settles to the EXP-029/033 porcelain lift for the rest of
    // the loop; below-threshold buildings stay the near-black
    // mass (the ghost body — never hidden), and buildings with
    // no measured height never light. Existing recipes never set
    // this, so their behaviour is unchanged.
    skyline?: { thresholds: number[]; stepSec: number; flashSec: number };
    // EXP-038 opt-in (viewer.ts / stage.ts). volume is the
    // two-readings piece: a building's emissive intensity is a
    // continuous function of its real size — cycle 0 reads
    // bigness by VOLUME (roof-edge area x measured height,
    // stage.ts's volumeOf), cycle 1 re-reads the SAME buildings
    // by HEIGHT alone, crossfading over fadeSec at each cycle
    // boundary (stage.ts's volumePhaseAt). Both readings share
    // one mapping grammar (stage.ts's brightnessForLog): intensity
    // linear in log10 of the measure, anchored at the measure's
    // measured log-median (volRefLog / heightRefLog -> the field's
    // middle building at refIntensity), with per-measure slopes
    // (volSlope / heightSlope) from the measured spreads, clamped
    // to [minIntensity, capIntensity]. The population is FIXED
    // across both readings — a building with no computable volume
    // (either record missing) never lights in either cycle, so
    // the cycles differ only in the ranking, never in who exists.
    // Existing recipes never set this, so their behaviour is
    // unchanged.
    volume?: { cycleSec: number; fadeSec: number; volRefLog: number; heightRefLog: number; refIntensity: number; volSlope: number; heightSlope: number; minIntensity: number; capIntensity: number };
    // EXP-041 opt-in (viewer.ts / stage.ts). volumeClasses is
    // EXP-038's re-draw under its own recorded prescription —
    // bigness carried by STRUCTURAL STEPS, not a continuous
    // emissive field (EXP-038's CHECK 2: the ambient floor plus
    // the exposure stack absorb fine differences; displayed
    // ratios of ~x1.1 on single buildings did not read). Each
    // building's brightness is its CLASS under the current
    // reading: volThresholds / heightThresholds are the baked
    // [50 / 90 / 99 / 99.9] percentile values of the measured
    // volume / height distributions over the same FIXED
    // population as EXP-038 (buildings whose volume is
    // computable, stage.ts's volumeOf — a building outside the
    // population has no class and never lights, under either
    // reading). stage.ts's volumeClassOf assigns the class
    // (0 = below the first threshold .. 4 = the top class);
    // intensities / baseColors are the per-class discrete
    // emissive levels (multiplicative spacing) and base colours
    // (the top two classes also lift the albedo — the encoding
    // is three structural channels plus the re-sort flash, see
    // EXP-041.md). The two cycles (cycleSec each) re-sort HARD
    // at the boundary (stage.ts's volumeClassCycleAt — no
    // crossfade; a fade would pass through intensities that
    // belong to no class); at each switch, the buildings whose
    // move is news (stage.ts's volumeClassMoved) flash for
    // flashSec. Existing recipes never set this, so their
    // behaviour is unchanged.
    volumeClasses?: { cycleSec: number; flashSec: number; volThresholds: number[]; heightThresholds: number[]; intensities: number[]; baseColors: number[] };
    // EXP-039 spike opt-in (viewer.ts / spikeMesh.ts). spikeMesh
    // registers a custom MeshDesc and adds ONE hexagonal prism whose
    // height is computed at runtime from a real volume value — the
    // smallest proof of the custom-mesh mechanism class (humo's
    // norm), gated in EXP-039.md. Throwaway: it is a spike, not the
    // piece. Existing recipes never set this, so their behaviour is
    // unchanged.
    spikeMesh?: { volume: number; radius: number };
    // EXP-039 opt-in (viewer.ts / stage.ts / volumeRidgeMesh.ts).
    // volumeRidge is the volume ridge: the buildings themselves
    // are NOT drawn (the viewer adds no 3D Tiles layers for this
    // recipe) — in their place, a custom MeshDesc field of
    // hexagonal prisms stands in the void (with voidGround), one
    // prism per H3 resolution-10 cell of the offline aggregation
    // (src/volumeCells.ts, scripts/aggregate_volume_cells.py),
    // each prism's height decided by the cell's real building-
    // volume sum alone. The loop flips between the flat map and
    // the ridge: flat until riseAtSec, rising over riseSec
    // (stage.ts's ridgeExtrudeAt), holding, sinking over fallSec
    // from fallAtSec. Existing recipes never set this, so their
    // behaviour is unchanged.
    volumeRidge?: { riseAtSec: number; riseSec: number; fallAtSec: number; fallSec: number };
    // EXP-074 opt-in (viewer.ts / stage.ts / breathMesh.ts).
    // breathMesh is the breathing field: the tilesets ARE drawn
    // (the pillars stand in the real PLATEAU fabric — this key
    // is deliberately absent from the viewer's tileset-skip
    // list), and a custom MeshDesc field of 21 square prisms
    // (one per 1km mesh of the MLIT/Agoop human-flow census,
    // src/breathCells.ts) interpolates between the two real
    // states — day band and late-night band staying population,
    // 2021-12 weekdays — on one clock (stage.ts's breathAt,
    // published as breathFactor / breathPhase): day hold, sink,
    // night hold, rise; the four segment lengths sum to
    // cycleSec, which equals the loop total. Each prism's two
    // heights are its mesh's two populations x heightScale;
    // its colour class is its day/night ratio under thresholds,
    // shaded by the displayed-luminance ladder in shades
    // (solved through B1's chain C — scripts/
    // build_breath_cells.py). Existing recipes never set this,
    // so their behaviour is unchanged.
    breathMesh?: { cycleSec: number; dayHoldSec: number; sinkSec: number; nightHoldSec: number; riseSec: number; heightScale: number; thresholds: number[]; shades: number[] };
    // EXP-072 opt-in (viewer.ts / stage.ts / yamanoteLineMesh.ts).
    // yamanoteLine is the running line: the tilesets ARE drawn
    // (the line threads the real PLATEAU fabric — this key is
    // deliberately absent from the viewer's tileset-skip list),
    // and a custom MeshDesc ribbon (src/yamanoteLineMesh.ts)
    // draws the baked centrelines of src/yamanoteLine.ts —
    // the Yamanote loop (OSM relation 1972920, one
    // representative line per the gate's decision) and, when
    // chuo is set, the Chuo segment Tokyo -> Shinjuku (relation
    // 9069258; session 1's continuity check: 4 legs, 0 fails).
    // The ribbon floats at heightM over the anchor's tangent
    // plane (a schematisation — OSM ways carry no elevation;
    // the gate's verbalised placement) with widthM; a comb of
    // pulse heads every spacingM travels both of each line's
    // real directions at speedMps on one clock (stage.ts's
    // linePulseAt, published as linePulsePhase / linePulseHead;
    // ringLengthM is the baked ring's own length, asserted by
    // the build script). base / pulse are the shader's thread
    // and head intensities, sigmaM the head glow's sigma.
    // Session 2 (EXP-072.md): tint is the shader's written
    // colour, solved DISPLAYED-first through B1's chain C —
    // the piece carries the solved tint (its display is the
    // Yamanote green #80c241 family at base 1.0), while the
    // spike recipe explicitly keeps session 1's written tint
    // (0.502, 0.761, 0.255 — the linear of #80c241, which the
    // chain displays as cream #bdc8a4: the CHECK 1 colour
    // failure, retained as the take it was).
    // Existing recipes never set this, so their behaviour is
    // unchanged. See EXP-072.md.
    yamanoteLine?: { heightM: number; widthM: number; speedMps: number; spacingM: number; sigmaM: number; base: number; pulse: number; chuo: boolean; ringLengthM: number; tint?: [number, number, number] };
    // EXP-077 opt-in (viewer.ts / stage.ts / bendRoutesMesh.ts).
    // bendRoutes is the barrier portrait: the tilesets ARE drawn
    // (the routes thread the real fabric — this key is
    // deliberately absent from the viewer's tileset-skip list),
    // and a custom MeshDesc ribbon field (src/bendRoutesMesh.ts)
    // draws the 11 baked hero routes of src/bendRoutes.ts (real
    // Whereabouts walk geometries from the EXP-076 gate), each
    // paired with its straight-line ghost derived from the
    // route's own endpoints. All ribbons float at heightM over
    // the anchor's tangent plane (a schematisation of the
    // EXP-072 kind — a route carries no elevation) with widthM;
    // routeBase / ghostBase are the shader's route and ghost
    // intensities, tint the written colour solved
    // DISPLAYED-first through B1's chain C (written
    // (1.0, 0.227, 0) displays warm gold (236, 179, 125); the
    // ghost at 0.20 displays (173, 103, 46) — session 2 raised
    // it from 0.14 for legibility over bright ground, see
    // EXP-077.md). taperM is the endpoint taper's length
    // (stage.ts's bendTaperAt, session 2): ribbons narrow and
    // fade over their final approach to the shared station
    // endpoint so the convergence stays followable.
    // The staging clock is stage.ts's bendGroupAt on the
    // loop-reduced elapsed (loopSec equals the loop total):
    // groups assemble in the wide, then hold act emphases.
    // routeCount mirrors BEND_META (asserted in the tests).
    // Existing recipes never set this, so their behaviour is
    // unchanged. See EXP-077.md.
    bendRoutes?: { heightM: number; widthM: number; routeBase: number; ghostBase: number; taperM: number; tint: [number, number, number]; loopSec: number; routeCount: number };
    // EXP-085 opt-in (viewer.ts / stage.ts / flightRoutesMesh.ts).
    // flightRoutes is the 300 km/h flight: the tilesets ARE drawn
    // (the routes thread the real fabric — this key is
    // deliberately absent from the viewer's tileset-skip list),
    // and a custom MeshDesc ribbon field (src/flightRoutesMesh.ts)
    // draws the four baked destination routes of
    // src/flightRoutes.ts (real Whereabouts WALK geometries from
    // the EXP-085 gate), each draped on its own height profile
    // (the dataset's hs — per-vertex clearance above the local
    // corridor fabric, not a config value). The viewer owns the
    // selection state: the
    // stage's shots are only the idle menu framing (a slow orbit
    // of Tokyo Station with all four routes at menuBase); a
    // destination button starts a flight, and the viewer's tick
    // overrides the camera with stage.ts's flightCameraAt (true
    // speedMps = 300 km/h — the gate measured every route inside
    // the watchable band at that speed, so NO adjusted speed
    // exists in the piece) and drives the desc through
    // setFlight. camUpM / backM shape the chase camera;
    // drawLeadM is the progressive-draw lead (session 2 — the
    // selected ribbon is drawn only up to headM + drawLeadM,
    // so the line extends along the streets ahead of the
    // flight); blendSec and the arrival* fields shape the arrival
    // framing; menuBase / dimBase / pathBase are the shader's
    // band intensities; tint is EXP-077's displayed-first gold.
    // routeCount mirrors FLIGHT_META (asserted in the tests).
    // Existing recipes never set this, so their behaviour is
    // unchanged. See EXP-085.md.
    flightRoutes?: { speedMps: number; widthM: number; camUpM: number; backM: number; drawLeadM: number; blendSec: number; arrivalDistanceM: number; arrivalPitchDeg: number; arrivalHeadingOffsetDeg: number; menuBase: number; dimBase: number; pathBase: number; tint: [number, number, number]; routeCount: number };
    // EXP-086 opt-in (viewer.ts / stage.ts / raceRoutesMesh.ts).
    // raceRoutes is the distance race: the tilesets ARE drawn
    // (this key is deliberately absent from the viewer's
    // tileset-skip list), and a custom MeshDesc ribbon field
    // (src/raceRoutesMesh.ts) draws the three baked pairs of
    // src/raceRoutes.ts (real Whereabouts geometries from the
    // EXP-086 gate — walk = OpenStreetMap, drive = Overture
    // Maps + OpenStreetMap), each pair on its own plane (the
    // dataset's planeM). The viewer owns the selection state:
    // the stage's shots are only the idle menu framing (a slow
    // wide orbit with all six routes at menuBase); a pair button
    // starts a race, and the viewer's tick overrides the camera
    // with the pair's baked framing and drives the desc through
    // setRace with stage.ts's raceHeadsAt heads — both markers
    // at the SAME ground speed (the walk leg takes raceSec by
    // construction), so the pedestrian arrives first purely
    // because the car's measured route is longer. NO travel-time
    // figure exists in the piece (the gate rejected the time
    // race: the router's car seconds are free-flow). holdSec is
    // the both-arrived hold before the race replays. menuBase /
    // dimBase / pathBase are the shader's band intensities;
    // walkTint is EXP-077's displayed-first gold, carTint a
    // written steel blue at a matched written luminance.
    // pairCount mirrors RACE_META (asserted in the tests).
    // Existing recipes never set this, so their behaviour is
    // unchanged. See EXP-086.md.
    raceRoutes?: { raceSec: number; holdSec: number; widthM: number; menuBase: number; dimBase: number; pathBase: number; walkTint: [number, number, number]; carTint: [number, number, number]; pairCount: number };
    // EXP-091 opt-in (viewer.ts / stage.ts / peelLayersMesh.ts).
    // Peel the real land-use groups in order, leaving 家. The
    // ground map fades continuously; PLATEAU buildings switch
    // by usage when their group's fade completes. The two data
    // sources correspond by theme, never by parcel identity.
    // Other recipes keep their ordinary tileset styling.
    layerPeel?: { introSec: number; stepSec: number; fadeSec: number; finalSec: number; heightM: number; tints: [number, number, number][]; publicUsages: string[]; workUsages: string[]; homeUsages: string[] };
    // EXP-092 opt-in (viewer.ts / stage.ts / priceColumnsMesh.ts).
    // Drive the survey columns and captions with one fractional year.
    priceEvolution?: { introSec: number; toPeakSec: number; peakHoldSec: number; toPresentSec: number; finalSec: number; columnM: number };
    // EXP-088 opt-in (viewer.ts / stage.ts / farRouteMesh.ts).
    // farRoute is the farthest-drive portrait: the tilesets ARE
    // drawn (the departure runs over the real fabric), and a
    // custom MeshDesc (src/farRouteMesh.ts) draws the one baked
    // drive route of src/farRoute.ts (the real Whereabouts
    // DRIVE geometry from the EXP-088 gate) progressively
    // against its straight-line ghost. The viewer's tick
    // overrides the camera with stage.ts's farCameraAt every
    // frame (the piece's camera IS the far law; the recipe's
    // shots are the fallback framing only). The draw clock is
    // staging, not a speed claim: drawToGhostSec draws the
    // ghost's whole length of road, beatSec holds the climax,
    // drawRestSec draws the rest, arriveSec holds the complete
    // route in the wide framing. backM / camUpM shape the
    // departure chase; blendStartFrac / blendEndFrac blend the
    // camera to the final wide on the drawn fraction;
    // finalDistanceM / finalHeadingDeg / finalPitchDeg are
    // that wide framing (its centre is the bake's finalCam).
    farRoute?: { drawToGhostSec: number; beatSec: number; drawRestSec: number; arriveSec: number; backM: number; camUpM: number; blendStartFrac: number; blendEndFrac: number; finalDistanceM: number; finalHeadingDeg: number; finalPitchDeg: number; widthM: number; ghostWidthM: number; ghostBase: number; startDiscM: number; destDiscM: number; tint: [number, number, number]; ghostTint: [number, number, number] };
    // EXP-081 opt-in (viewer.ts / stage.ts / pocketRoutesMesh.ts).
    // pocketRoutes is the severed-catchment portrait: the
    // tilesets ARE drawn (absent from the viewer's tileset-skip
    // list, as with bendRoutes), and a custom MeshDesc ribbon
    // field (src/pocketRoutesMesh.ts) draws the 12 baked hero
    // routes of src/pocketRoutes.ts (real Whereabouts walk
    // geometries from the EXP-080 gate), each running to ITS OWN
    // nearest station and paired with its straight-line ghost
    // derived from the route's own endpoints — the formal
    // difference from EXP-077's single-station fan. All ribbons
    // float at heightM over the anchor's tangent plane (the
    // gate's field centre) with widthM; routeBase / ghostBase
    // and tint are EXP-077's displayed-first values verbatim
    // (written (1.0, 0.227, 0) displays warm gold (236, 179,
    // 125); the ghost at 0.20 displays (173, 103, 46)). taperM
    // is the endpoint taper's length (stage.ts's bendTaperAt,
    // reused): ribbons narrow and fade over their final
    // approach to their own station, so the pairs sharing a
    // station stay followable. stationBase (EXP-081 session 2)
    // is the station endpoint marker's intensity: the desc
    // draws a soft disc at each route's own station endpoint,
    // riding that route's group emphasis, so a shared station
    // brightens while its group is in act and the arriving
    // pairs have a visible destination. The staging clock is
    // stage.ts's pocketGroupAt on the loop-reduced elapsed
    // (loopSec equals the loop total): six groups assemble in
    // the wide, then hold act emphases. routeCount mirrors
    // POCKET_META (asserted in the tests). Existing recipes
    // never set this, so their behaviour is unchanged. See
    // EXP-081.md.
    pocketRoutes?: { heightM: number; widthM: number; routeBase: number; ghostBase: number; taperM: number; stationBase: number; tint: [number, number, number]; loopSec: number; routeCount: number };
    // EXP-073 opt-in (viewer.ts / stage.ts / editSparksMesh.ts).
    // editSparks is the year of edits: the tilesets ARE drawn
    // (the sparks flash over the real PLATEAU fabric — this key
    // is deliberately absent from the viewer's tileset-skip
    // list), and a custom Points desc (src/editSparksMesh.ts)
    // draws the baked human edits of src/editSparks.ts, each
    // igniting at its real timestamp (mapped linearly: the
    // year -> loopSec, which equals the loop total — the shots
    // tile it) and decaying exponentially with tauSec (stage.ts's
    // sparkClockAt, published as sparkTime / sparkDate /
    // sparkDateLabel). The points float at heightM over their
    // real ground positions (a schematisation of the EXP-072
    // kind — an edit carries no height; the height is the
    // display layer), wear sizeM world-metre sprites, and peak
    // scales the tint at birth. tint is the shader's written
    // colour, solved DISPLAYED-first through B1's chain C: the
    // written (1.2, 0.22, 0) at peak 1.5 displays hot pale gold
    // at the core and grades through amber to burnt orange as
    // the decay multiplies it down (one colour; the chain does
    // the grading — see editSparksMesh.ts). Session 2 adds the
    // view law (stage.ts's sparkViewAt): viewNearM / viewFarM
    // are the camera distances between which the sprite size
    // scales with distance (constant screen size) and the peak
    // lerps from closePeak (near) to peak (far); at and beyond
    // viewFarM the authored sizeM / peak hold exactly.
    // Existing recipes never set this, so their behaviour is
    // unchanged. See EXP-073.md.
    editSparks?: { loopSec: number; tauSec: number; heightM: number; sizeM: number; peak: number; tint: [number, number, number]; startISO: string; viewNearM: number; viewFarM: number; closePeak: number };
    // EXP-044 opt-in (viewer.ts / stage.ts / storeysRidgeMesh.ts).
    // storeysRidge is the storeys terrain: the same stage picture
    // as volumeRidge (no buildings drawn, the void, a custom
    // MeshDesc prism field, the same flip clock — stage.ts's
    // ridgeExtrudeAt, published as storeysExtrude / storeysPhase)
    // but the aggregated quantity is the SUM OF RECORDED STOREYS
    // (src/storeysCells.ts, scripts/aggregate_storeys_cells.py —
    // the same 1,173 H3 resolution-10 cells as EXP-039, priced at
    // one standard floor per storey; see EXP-044.md). Existing
    // recipes never set this, so their behaviour is unchanged.
    storeysRidge?: { riseAtSec: number; riseSec: number; fallAtSec: number; fallSec: number };
    // EXP-050 opt-in (viewer.ts / stage.ts / storeysMapMesh.ts).
    // storeysMap is the storeys quantity in the FLAT channel —
    // EXP-044's recorded verdict was that the storeys-sum
    // geography is legible in a flat map's value shading and
    // cannot carry an extrusion terrain, so this piece never
    // extrudes: the same 1,173 H3 cells stand as flat tiles in
    // the void (with voidGround), each tile's colour decided
    // ONLY by the class of its real storeys sum (thresholds =
    // the [50 / 80 / 95 / 99] percentiles of the standing
    // cells' sums; shades = the classes' discrete porcelain
    // steps). The map assembles over the loop: darkness until
    // startSec, then one class per stepSec in descending order,
    // accumulating, each entering class flashing for flashSec
    // (stage.ts's storeysMapAt). Coverage-dark cells stay dark
    // in every phase. Existing recipes never set this, so their
    // behaviour is unchanged.
    // EXP-055 extension: field selects the aggregation the map
    // draws — absent (EXP-050) is the Tokyo Station field
    // (src/storeysCells.ts, StoreysMapDesc); "shinjuku" is the
    // Tocho field (src/shinjukuStoreysCells.ts,
    // ShinjukuStoreysMapDesc — the same desc, the cell source
    // overridden). The clock, shaders and caption are shared;
    // only the cells, the caption's counts and the desc class
    // follow the field. EXP-050's recipe never sets it, so its
    // behaviour is unchanged.
    // EXP-056 extension: "tallest" keeps the Tokyo Station
    // field but changes the QUANTITY — per-cell MAX building
    // height instead of the storeys sum (src/tallestCells.ts,
    // TallestMapDesc — the same desc, the cell source and the
    // classed value overridden). The clock and shaders are
    // shared; the captions follow the max semantics (counts
    // and a named maximum, never a sum). Neither EXP-050's nor
    // EXP-055's recipe sets it, so their behaviour is unchanged.
    // EXP-062 extension: "shinjuku-tallest" applies BOTH
    // extensions at once — EXP-056's quantity on EXP-055's
    // field (src/shinjukuTallestCells.ts,
    // ShinjukuTallestMapDesc — TallestMapDesc with only the
    // cell source overridden). The clock and shaders are
    // shared; the captions follow the max semantics on the
    // Shinjuku aggregation. No earlier recipe sets it, so
    // their behaviour is unchanged.
    storeysMap?: { classCount: number; thresholds: number[]; shades: number[]; startSec: number; stepSec: number; flashSec: number; field?: "shinjuku" | "tallest" | "shinjuku-tallest" };
    // EXP-075 opt-in (viewer.ts / stage.ts / townMapMesh.ts).
    // townMap is the flat class map whose cells are the field's
    // REAL 町丁目 polygons (src/townAreas.ts, baked by
    // scripts/build_town_areas.py from the EXP-075 gate census):
    // each town's class is its building volume per resident
    // (m3/person) under these thresholds (stage.ts's
    // townClassOf; a zero-population town's ratio is unbounded —
    // the top class), its shade the class's step of the ladder
    // solved in displayed terms through B1's chain C (the build
    // script; class 0, the inhabited pole, is the brightest).
    // The assembly clock is the family's (stage.ts's
    // storeysMapAt, published as the townMap* frame fields):
    // classes reveal in descending order and accumulate. Unlike
    // the storeysMap family the tilesets ARE drawn — the towns
    // lie under their own real buildings. Towns with no building
    // census and rim-cut towns carry no class and render
    // coverage-dark in every phase. No earlier recipe sets it,
    // so their behaviour is unchanged.
    townMap?: { classCount: number; thresholds: number[]; shades: number[]; startSec: number; stepSec: number; flashSec: number };
    // EXP-078 opt-in (viewer.ts / stage.ts / townReliefMesh.ts).
    // townRelief is EXP-075's re-draw under its bank-return
    // prescription: the same town polygons, the same class rule
    // and thresholds, the same displayed-luminance ladder on the
    // top faces — plus the class carried on a channel the
    // buildings cannot occlude: each town is a mesa whose top
    // stands at its class's relief height (heights, classes
    // 0..4; the inhabited pole lowest, the hollow core a raised
    // dark plateau; the heights are capped per class against the
    // gate census's own building heights — EXP-078.md). The
    // assembly clock is the same storeysMapAt, published as the
    // townRelief* frame fields. The staging is the prescription's:
    // the assembly AND the completed hold play in the wide
    // top-down shot (the loop's first, long shot); the closes
    // come after the hold. Tilesets ARE drawn (townRelief is
    // absent from the tileset skip list): the buildings keep
    // their true bases and pierce their mesas. Towns with no
    // building census and rim-cut towns carry no class, take no
    // relief, and stay flat coverage-dark in every phase. No
    // earlier recipe sets it, so their behaviour is unchanged.
    townRelief?: { classCount: number; thresholds: number[]; shades: number[]; heights: number[]; startSec: number; stepSec: number; flashSec: number };
    // EXP-051 opt-in (viewer.ts / stage.ts / usageRidgeMesh.ts).
    // usageRidge is the usage ridge: EXP-039's prism field with
    // each cell's volume split by usage category (src/
    // usageCells.ts, scripts/aggregate_usage_cells.py — the same
    // 1,173 H3 resolution-10 cells, the same drawn outlines, the
    // same TOTAL-coverage dark rule). The buildings themselves
    // are NOT drawn (the viewer adds no 3D Tiles layers), the
    // ground is the void (with voidGround). The 24 s loop is
    // usageCount beats of beatSec: each beat shows ONE usage —
    // the flat map shaded by that usage's own values for
    // flatSec, the prisms rising over riseSec to heights decided
    // by that usage's volume alone, a hold, then sinking over
    // sinkSec back to the flat map, where the next usage's
    // values are already inked (stage.ts's usageRidgeAt). The
    // usage switch happens exactly at extrusion 0, so no height
    // of one usage ever blends into another's. Existing recipes
    // never set this, so their behaviour is unchanged.
    usageRidge?: { usageCount: number; beatSec: number; flatSec: number; riseSec: number; sinkSec: number };
    // EXP-052 opt-in (viewer.ts / stage.ts / radiusRidgeMesh.ts).
    // radiusRidge is the radius-gated ridge: EXP-039's prism
    // field itself (the same 1,173 cells, the same real-volume
    // heights, the same coverage dark rule — src/volumeCells.ts
    // unchanged), the buildings NOT drawn, the ground the void
    // (with voidGround) — but there is no flip clock. A prism
    // stands only while its cell's centre lies within radiusM
    // of a travelling ground point (the EXP-035 definition:
    // stage.ts's cameraGroundPoint, published as rrCenter),
    // the gate easing across bandM on either side of the
    // radius (stage.ts's radiusGateFactor — the vertex shader
    // evaluates the same law per cell, from the cell-centre
    // attribute). Session 1 took the centre from the stage
    // camera itself; session 2 decouples it (EXP-052.md):
    // gateRoute, when present, is an independent shot path
    // (start + shots, stage.ts's gateCameraAt) whose camera's
    // ground point the centre follows — the route travels as
    // a virtual viewpoint while the visible camera parks on
    // EXP-039's wide, because a route-following camera slides
    // the flat field out of frame and no widened route camera
    // can contain the field (the ground below an interior
    // camera projects outside the frame at any distance).
    // Without gateRoute the centre is the stage camera's own
    // ground point, session 1's coupling. The ridge's life is
    // the gate's: the disc of standing prisms travels the
    // route — over the Imperial Palace void the disc empties
    // and the ridge collapses, over Marunouchi the Otemachi
    // peak rises. Existing recipes never set this, so their
    // behaviour is unchanged.
    radiusRidge?: {
      radiusM: number;
      bandM: number;
      gateRoute?: {
        start: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number };
        shots: Array<{ camera: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number }; durationSec: number; ease?: "linear" | "inout" | "out" }>;
      };
    };
    // EXP-063 opt-in (viewer.ts / stage.ts). rimBand is the
    // building-form radius family's rim: the real PLATEAU
    // buildings (the tileset, the EXP-035/042 FeatureEvaluator
    // form — no mesh, no voidGround) light ONLY while their
    // real centroid stands in the annulus [innerM, outerM]
    // around a travelling point (stage.ts's withinBand) — the
    // disc's boundary itself becomes a place on screen, where
    // EXP-035/042 leave it to inference. The point travels
    // gateRoute (an independent shot path, stage.ts's
    // gateCameraAt; its camera's ground point is published as
    // rimCenter, EXP-052 session 2's decoupling) while the
    // visible camera parks on EXP-039's wide, because the ring
    // must be watched whole — coupled to the walking point
    // (EXP-042's framing) the ring's near side sits below the
    // camera and the ring is never entire in frame. Entry into
    // the band flashes for flashSec (the EXP-028/031 values),
    // then settles warm; leaving the band returns the building
    // to the family's dark base mass at once. The interior of
    // the disc does NOT light — that is the piece's one rule,
    // and what separates it from EXP-035/042. Existing recipes
    // never set this, so their behaviour is unchanged.
    rimBand?: {
      innerM: number;
      outerM: number;
      flashSec: number;
      gateRoute: {
        start: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number };
        shots: Array<{ camera: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number }; durationSec: number; ease?: "linear" | "inout" | "out" }>;
      };
    };
    // EXP-066 opt-in (viewer.ts / stage.ts / skytreePointsMesh.ts).
    // skytreeBand is the gaze band on the Skytree's real LED
    // skin: a custom point desc (src/skytreePointsMesh.ts) draws
    // the 9,000 points sampled from the tower's real LOD3 mesh
    // (src/skytreePoints.ts) over the Sumida photo ground — no
    // tilesets exist for the field and none are loaded — and a
    // band of light climbs the tower's MEASURED heights
    // (stage.ts's gazeBandAt): only the points whose real
    // surface height lies within bandHalfM (feathering across
    // featherM) of the band's centre light. bottomM / topM
    // are the dataset's own extremes (23.558 / 634.884 —
    // geometry-derived; the feature's bldg:measuredHeight of
    // 355.5 m is false and is used nowhere, EXP-064
    // constraint 1). climbSec is the cycle's total MOVING
    // time: the band moves at one constant rate and PAUSES
    // for dwellSec at each height in decksM (session 2: the
    // two real observation decks, 350 / 450 m); what remains
    // of cycleSec after moving + dwells is the held dark
    // above the top (24 - 19.6 - 2 x 1.2 = 2.0 s). Existing
    // recipes never set this, so their behaviour is unchanged.
    // EXP-070 opt-ins (the re-draw under EXP-066's binding
    // 4-point prescription; EXP-066 sets NONE of them, so its
    // payload stays byte-identical): peak / sizeM / floor are
    // the point desc's exposure parameters (peak intensity,
    // sprite world size, and the whole-tower residue floor —
    // every point keeps at least this fraction of light
    // outside the band, so the lit slice stays connected to a
    // ghost of the body and the held dark keeps the ghost);
    // residueSizeM (EXP-070 session 2) is the sprite size for
    // OUT-OF-BAND points only — the residue wears a larger,
    // softer disc than the band so the ghost reads as a
    // continuous skin; the band's own size stays sizeM;
    // trackCamera replaces the shot cameras with stage.ts's
    // band-tracking law (skytreeTrackCameraAt): a constant
    // horizontal distance horizM from the tower axis, the
    // look-at riding the band centre at pitchDeg looking up
    // (the camera altitude clamped at minCamAltM, which
    // relaxes the pitch across the foot zone), the heading
    // fixed, and the whole-tower context keyframe (context)
    // held only across the dark phase at the loop boundary,
    // blended over blendSec at both seams. The recipe's own
    // shots then only tile the loop for stageFrame (the
    // house 3 x 8 s at the context keyframe); the published
    // camera comes from the law, never from them.
    skytreeBand?: { cycleSec: number; climbSec: number; bandHalfM: number; featherM: number; bottomM: number; topM: number; decksM: number[]; dwellSec: number; peak?: number; sizeM?: number; floor?: number; residueSizeM?: number; trackCamera?: { horizM: number; pitchDeg: number; minCamAltM: number; heading: number; blendSec: number; context: { distance: number; heading: number; pitch: number } } };
    // EXP-040 opt-in (viewer.ts / stage.ts). calendar is the real-
    // calendar clock: the loop plays ONE real month of Tokyo
    // Skytree's lighting calendar — the baked day table in
    // src/lightingCalendar.ts (provenance fixed in its header) —
    // in dayCount equal HARD day cuts (stage.ts's calendarDayAt,
    // shared with the tests; no crossfade — days are discrete).
    // The day's kind decides the portrait (stage.ts's calendarLit):
    // 粋 days light every building, 雅 days light only the real
    // tower stratum at/above towerThresholdM of measured height,
    // and 幟 / special days light nothing — the caption names that
    // day's real lighting instead. The lit colour is always the
    // same porcelain; the calendar's own colours appear only as
    // words in the caption, never as pixels. Existing recipes
    // never set this, so their behaviour is unchanged.
    calendar?: { dayCount: number; towerThresholdM: number };
    // EXP-058 opt-in (viewer.ts / stage.ts / calendarRidgeMesh.ts).
    // calendarRidge is the calendar driving the ridge's
    // SILHOUETTE: the loop plays the SAME baked month as
    // EXP-040 (src/lightingCalendar.ts, October 2026) in
    // dayCount equal day cuts (stage.ts's calendarDayAt, the
    // one pure clock all three calendars share), and the day's
    // kind decides which of EXP-041's volume classes STAND on
    // EXP-039's prism field (stage.ts's
    // calendarRidgeClassStands): 粋 days every class stands,
    // 雅 days the top class alone stands (volThresholds'
    // highest band — the re-cut recorded in EXP-058.md: the
    // upper two classes failed the queue's 2x standing-volume
    // bar at 1.246x; the top class alone passes at 6.51x),
    // 幟 / special days no class stands and the ridge is gone
    // — the flat map remains, shaded, never darkened for the
    // calendar (dark is the coverage rule's alone). At each
    // day boundary the standing set re-composes over
    // transitionSec (stage.ts's calendarRidgeFactorsAt,
    // per-class smoothstep factors in the desc's shader);
    // the date and the caption still cut hard. Existing
    // recipes never set this, so their behaviour is unchanged.
    calendarRidge?: { dayCount: number; transitionSec: number; volThresholds: number[] };
    // EXP-059 opt-in (viewer.ts / stage.ts / lensRidgeMesh.ts).
    // lensRidge is the radius gate's INTERSECTION: EXP-039's
    // prism field itself (the same 1,173 cells, the same
    // real-volume heights, the same coverage dark rule —
    // src/volumeCells.ts unchanged), the buildings NOT drawn,
    // the ground the void (with voidGround) — but a prism
    // stands only while its cell's centre lies within radiusM
    // of BOTH of two travelling ground points (the EXP-052
    // gate doubled: the vertex shader evaluates the MINIMUM
    // of the two gate factors per cell, stage.ts's
    // lensGateFactorAt). Each walker travels its own gate
    // route (gateRoutes[0] / [1], stage.ts's gateCameraAt over
    // each — the EXP-052 session-2 decoupling doubled: the
    // visible camera parks on EXP-039's wide, both routes
    // travel as virtual viewpoints). The pairing is P1b, the
    // route-measurement gate's passing design (EXP-059.md):
    // both walkers phased at C (Marunouchi) — walker 1 runs
    // C -> A -> B -> C, walker 2 the counter-rotation
    // C -> B -> A -> C — so the lens (the overlap of the two
    // 800 m discs) is born at the opening coincidence (83
    // full cells, the Otemachi peak among them), dies for
    // 6.84 s, is reborn at the mid-loop crossing on the
    // Yurakucho side (85 cells, peak 137.8 m), dies again,
    // and returns with the seam. Outside the lens the field
    // does not merely lie flat: the map itself is dimmed to
    // near the dark mass (the lens desc's fragment shader) —
    // the field exists only where the two walkers' worlds
    // overlap. Existing recipes never set this, so their
    // behaviour is unchanged.
    lensRidge?: {
      radiusM: number;
      bandM: number;
      gateRoutes: [
        { start: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number }; shots: Array<{ camera: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number }; durationSec: number; ease?: "linear" | "inout" | "out" }> },
        { start: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number }; shots: Array<{ camera: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number }; durationSec: number; ease?: "linear" | "inout" | "out" }> },
      ];
    };
    // EXP-045 opt-in (viewer.ts / stage.ts). tochoCalendar is
    // the in-field calendar: the loop plays ONE real month of
    // the Tokyo Metropolitan Government Building's special
    // light-up diary — the baked day table in
    // src/tochoCalendar.ts (provenance fixed in its header) —
    // in dayCount equal HARD day cuts (stage.ts's calendarDayAt,
    // the same pure clock as EXP-040). The day's kind decides
    // the portrait (stage.ts's tochoLit): on a special day only
    // the real tower stratum at/above towerThresholdM of
    // measured height lights (the anchor, 都庁第一本庁舎 itself,
    // is in the stratum by its own 226.0 m record); on a
    // no-record day nothing lights and the caption says the
    // diary carries no programme — never that the real building
    // is dark. The lit colour is always the same porcelain; the
    // programmes' real colours appear only as words in the
    // caption. Existing recipes never set this, so their
    // behaviour is unchanged.
    tochoCalendar?: { dayCount: number; towerThresholdM: number };
    // EXP-029 opt-in (viewer.ts / stage.ts). audit is the vanishing
    // audit: over the stage loop, buildings whose PLATEAU record is
    // incomplete are flagged (amber) and then removed, in audit order.
    // steps are ordered; from/hide are ratios of the whole loop —
    // a step's class flashes from `from` and is gone from `hide` on,
    // and stays gone for the rest of the loop. Each step names the
    // viewer.ts class it applies via `cls`: step order and class
    // numbering are decoupled (classes keep the census numbering of
    // EXP-029.md — 1 usage, 2 storeys, 3 height, 4 no detail record —
    // and a class with no step, like the structurally empty class 2,
    // simply never flags or vanishes). Class assignment itself lives
    // in viewer.ts (it needs the feature attributes). Existing
    // recipes never set this, so their behaviour is unchanged.
    audit?: { steps: Array<{ label: string; from: number; hide: number; cls: number }> };
    // EXP-030 opt-in (viewer.ts / stage.ts). looks cycles the MATERIAL
    // interpretation of the same buildings while camera and time stay
    // frozen: stage.ts derives lookIndex / lookBlend / lookLabel as
    // pure functions of elapsed time (each look holds pure, then
    // crossfades into the next over the last third of its phase), and
    // the viewer's material style branch interpolates between the two
    // adjacent MATERIALS entries. cycle names MATERIALS keys in cycle
    // order. Existing recipes never set this, so their behaviour is
    // unchanged.
    // EXP-030 session 2: adapt optionally adapts a cycle material's
    // EXP-003 source values for the stage context (the definitions in
    // MATERIALS themselves are never edited — EXP-003's static recipes
    // keep them verbatim). tShift biases the COLOUR height gradient
    // (positive toward the high colour, negative toward the low);
    // emissive replaces the emissive gradient (graded by the unshifted
    // height parameter); emissiveIntensity replaces the intensity.
    // Every adaptation in use is documented with its computed numbers
    // in docs/experiments/EXP-030.md.
    looks?: {
      cycle?: Array<keyof typeof MATERIALS>;
      adapt?: Partial<Record<keyof typeof MATERIALS, {
        tShift?: number;
        emissive?: [number, number];
        emissiveIntensity?: number;
      }>>;
      // EXP-047 opt-in (viewer.ts / stage.ts): a looks performance
      // may instead cycle STRUCTURAL looks — interpretations defined
      // ONLY by structure (opacity / emissive on-off / lightness /
      // which stratum is present), never by hue (the EXP-030
      // prescription, applied from the start; see EXP-047.md).
      // When structural is present it governs the cycle and cycle /
      // adapt are not used. Each entry is a full per-feature style:
      // base applies to every building; stratum, when present,
      // replaces base for buildings whose real
      // bldg:measuredHeight is at or above thresholdM (a building
      // with no measured height always takes base — the
      // calendarLit discipline). Styles are FLAT (no height
      // gradient): the night standard branches' grammar (EXP-033 /
      // 037 / 040), not the EXP-003 material grammar. label names
      // the interpretation (the probe's `look` segment); line is
      // its one-line structural definition, published in the
      // caption next to the name. Existing recipes never set this,
      // so their behaviour is unchanged.
      structural?: Array<{
        key: string;
        label: string;
        line: string;
        base: { color: number; emissive: number; emissiveIntensity: number; opacity: number };
        stratum?: { thresholdM: number; above: { color: number; emissive: number; emissiveIntensity: number; opacity: number } };
      }>;
    };
  };
  seed: number;
  codeVersion: string;
}

export const CODE_VERSION = "0.1.0";

// EXP-003: Controlled isolates material at sunset; Best Look explores lighting.
// Both sets share the Tokyo base camera.
export const RECIPES: Recipe[] = [
  // EXP-022: buildings always visible in the standard porcelain treatment;
  // the only rule is the rising water level (see performance.water + stage.ts).
  { id: "exp022-sink-core", experiment: "EXP-022", title: "沈む街（試作）/ 水位だけが上がる", place: "tokyo", time: "sunset", mode: "standard", cameraOverride: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, performance: { loop: true, water: { maxHeight: 12 }, shots: [{ camera: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, durationSec: 24, ease: "inout" }, { camera: { lng: 139.7780, lat: 35.6680, distance: 1050, heading: 298, pitch: -40 }, durationSec: 24, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-023 diagnostics: single-variable copies of exp022-sink-core.
  // golden changes only the sun position (time preset); nocloud changes
  // only performance.clouds. exp022-sink-core stays the unchanged control.
  { id: "exp023-diag-golden", experiment: "EXP-023", title: "沈む街（診断 golden）/ 水位だけが上がる", place: "tokyo", time: "golden", mode: "standard", cameraOverride: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, performance: { loop: true, water: { maxHeight: 12 }, shots: [{ camera: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, durationSec: 24, ease: "inout" }, { camera: { lng: 139.7780, lat: 35.6680, distance: 1050, heading: 298, pitch: -40 }, durationSec: 24, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-023 round 3, fix 1 (diagnostic): exp023-diag-golden plus
  // performance.sunFix — the viewer decouples the sun from atmospheric
  // transmittance (applyColor + warm colour + explicit intensity), the
  // round-3 code diagnosis's top-ranked cause of the silhouettes. The
  // only variable vs diag-golden is the sun's strength/colour path.
  { id: "exp023-diag-sunfix", experiment: "EXP-023", title: "沈む街（診断 sunfix）/ 水位だけが上がる", place: "tokyo", time: "golden", mode: "standard", cameraOverride: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, performance: { loop: true, water: { maxHeight: 12 }, sunFix: true, shots: [{ camera: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, durationSec: 24, ease: "inout" }, { camera: { lng: 139.7780, lat: 35.6680, distance: 1050, heading: 298, pitch: -40 }, durationSec: 24, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  { id: "exp023-diag-nocloud", experiment: "EXP-023", title: "沈む街（診断 雲なし）/ 水位だけが上がる", place: "tokyo", time: "sunset", mode: "standard", cameraOverride: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, performance: { loop: true, water: { maxHeight: 12 }, clouds: "off", shots: [{ camera: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, durationSec: 24, ease: "inout" }, { camera: { lng: 139.7780, lat: 35.6680, distance: 1050, heading: 298, pitch: -40 }, durationSec: 24, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-023 round 3, fix 2 (diagnostic): exp022-sink-core plus
  // performance.waterHide — fully-submerged buildings are hidden
  // (show: false) instead of flipped to dark teal 0x2e4d4a. Time stays
  // sunset and clouds stay on: the only variable vs the control is the
  // submerged treatment the round-3 coverage analysis blamed for the
  // max-water frame-mean collapse.
  { id: "exp023-diag-hide", experiment: "EXP-023", title: "沈む街（診断 水没非表示）/ 水位だけが上がる", place: "tokyo", time: "sunset", mode: "standard", cameraOverride: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, performance: { loop: true, water: { maxHeight: 12 }, waterHide: true, shots: [{ camera: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, durationSec: 24, ease: "inout" }, { camera: { lng: 139.7780, lat: 35.6680, distance: 1050, heading: 298, pitch: -40 }, durationSec: 24, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-023 FINAL diagnostic (deliberate bundle — the single-variable
  // rounds are done, see CHECK 3): exp022-sink-core with every confirmed
  // or indicated fix applied at once, so both fixes are judged under
  // conditions where porcelain and water are actually visible:
  // time golden (sun +2.6°) instead of post-sunset, clouds off (H2:
  // black frames), sunFix (round-3 fix 1: sun strength decoupled from
  // atmospheric transmittance), waterHide (round-3 fix 2: submerged
  // buildings hidden, not flipped dark), ambientLift 0.35 (round-3
  // fix 3: stage ambient floor raised from golden's 0.15). Place,
  // cameras, water curve and shots are identical to the control.
  { id: "exp023-diag-fixed", experiment: "EXP-023", title: "沈む街（診断 統合修正）/ 水位だけが上がる", place: "tokyo", time: "golden", mode: "standard", cameraOverride: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, performance: { loop: true, water: { maxHeight: 12 }, clouds: "off", sunFix: true, waterHide: true, ambientLift: 0.35, shots: [{ camera: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, durationSec: 24, ease: "inout" }, { camera: { lng: 139.7780, lat: 35.6680, distance: 1050, heading: 298, pitch: -40 }, durationSec: 24, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-023 second-round discriminators (after the 2026-11-26 CHECK:
  // golden restored only a partial warm face, so the silhouette's main
  // cause is still open). day changes only the time preset to midday —
  // if the standard path shades white here, the style path works and the
  // problem is the low-sun light budget; if it stays silhouetted, the
  // standard style path itself is broken.
  { id: "exp023-diag-day", experiment: "EXP-023", title: "沈む街（診断 day）/ 水位だけが上がる", place: "tokyo", time: "day", mode: "standard", cameraOverride: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, performance: { loop: true, water: { maxHeight: 12 }, shots: [{ camera: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, durationSec: 24, ease: "inout" }, { camera: { lng: 139.7780, lat: 35.6680, distance: 1050, heading: 298, pitch: -40 }, durationSec: 24, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // Material-path control: same Tsukishima scene/camera as sink-core at
  // golden, but rendered through mode "material" (porcelain) instead of
  // the standard water style. It deliberately carries NO performance.water:
  // viewer.ts checks performance.water BEFORE the material branch, so a
  // water performance would silently test the EXP-022 style again instead
  // of the material path. No water plane, no submerge split — the only
  // variables vs exp023-diag-golden are the style path and the layer-level
  // roughness (0.35 material vs 1.0 standard). The 3-shot loop visits
  // sink-core's two framings (wide -> close -> wide) at the generic
  // performance cadence the viewer tests pin (3 shots, 18-30s total).
  { id: "exp023-diag-material", experiment: "EXP-023", title: "沈む街（診断 material）/ マテリアル経路・同画角", place: "tokyo", time: "golden", mode: "material", material: "porcelain", cameraOverride: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, performance: { loop: true, shots: [{ camera: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7780, lat: 35.6680, distance: 1050, heading: 298, pitch: -40 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7780, lat: 35.6680, distance: 1600, heading: 320, pitch: -48 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-026: the operating model's lead proof piece (see EXP-026.md).
  // One rule: the buildings are not drawn — only their real shadows are.
  // The tiles layers become pure shadow casters (performance.shadowOnly),
  // the ground stays lit so it can receive the shadows (viewer skips the
  // EXP-016 unlit-ground grade for this flag), sunFix keeps the sun at
  // full strength as it drops, and the sunSweep drives the atmosphere
  // date 14:45 -> 16:35 across the 24s loop so the shadows crawl east
  // and lengthen. Clouds off: cloud shadows would break the one rule.
  { id: "exp026-shadow-only", experiment: "EXP-026", title: "影だけの街/ 建物は描かない、影だけを描く", place: "tokyo", time: "shadowpm", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 1400, heading: 285, pitch: -50 }, performance: { loop: true, clouds: "off", sunFix: true, shadowOnly: true, sunSweep: { fromIso: "2026-11-05T14:45:00+09:00", toIso: "2026-11-05T16:35:00+09:00" }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 1400, heading: 285, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 800, heading: 262, pitch: -42 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 1100, heading: 300, pitch: -55 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // D1 (EXP-026 appendix): the shadow-blocker diagnostic — NOT a piece.
  // A verbatim clone of exp026-shadow-only (same field, sun, sweep,
  // invisibility) plus shadowDiag: the viewer enables the SDK's shadow
  // map debug viewers so the cascade maps themselves can be
  // screenshotted. Building-shaped depth in the maps => receive-side;
  // empty/flat maps => caster-side (the ModelMesh onBeforeShadow
  // hypothesis). One bounded diagnostic run; see EXP-026.md.
  { id: "exp026-shadow-diag", experiment: "EXP-026", title: "影だけの街（診断用 D1）/ 影マップビューアでキャスター側・受け側を切り分ける", place: "tokyo", time: "shadowpm", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 1400, heading: 285, pitch: -50 }, performance: { loop: true, clouds: "off", sunFix: true, shadowOnly: true, shadowDiag: true, sunSweep: { fromIso: "2026-11-05T14:45:00+09:00", toIso: "2026-11-05T16:35:00+09:00" }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 1400, heading: 285, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 800, heading: 262, pitch: -42 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 1100, heading: 300, pitch: -55 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-027: the cadence line's second piece, theme-bank seed S6 (see
  // EXP-027.md). One rule: light exists only at the viewer's eye height.
  // Night over Tokyo Station / Marunouchi; the stage camera's own height
  // (distance x sin|pitch|) is the band, so as the camera climbs from
  // ~63 m to ~228 m and descends back, the real height strata of the
  // skyline ignite in turn — mid-rise Chuo first, the Marunouchi slab
  // cluster at ~175 m, only the tallest towers at the ~228 m summit.
  // Shot 3 returns to the cameraOverride framing so the 24 s loop wraps
  // seamlessly. Clouds off: cloud glow/shadow would add light that is not
  // at the eye height and break the one rule.
  // CHECK 1 adjustment (see EXP-027.md): the first framing (700-900 m,
  // pitch -4..-19) left the climax occluded behind foreground towers and
  // lit only ~3 blocks, so the shots pull back to 900-950 m with the
  // pitches recomputed to hold the same three band centres
  // (950 x sin 3.8deg = 63 m, 920 x sin 11deg = 175 m, 900 x sin 14.7deg
  // = 228 m) and the band widens to +/-26 m so the ~175 m stratum reads
  // as a group, not singletons.
  { id: "exp027-gaze-band", experiment: "EXP-027", title: "視線の帯（試作）/ 光は視線の高さにしかない", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 950, heading: 292, pitch: -3.8 }, performance: { loop: true, clouds: "off", band: { halfWidth: 26 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 920, heading: 285, pitch: -11 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 900, heading: 296, pitch: -14.7 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 950, heading: 292, pitch: -3.8 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-028: the cadence line's third piece, theme-bank seed S2 (see
  // EXP-028.md), after humo's Day 11 "Flash to Bang". One rule: light
  // is instant, sound lags. A flash at Tokyo Station (the recipe
  // target); every building flashes for 0.45 s at the moment the sound
  // front, expanding at the REAL speed of sound (343 m/s, no time
  // compression), reaches its real centroid. The building field of the
  // Chiyoda + Chuo tilesets ends ~3 km out, so the front leaves it at
  // ~8.7 s; the 12 s cycle gives ~3 s of darkness before the next
  // flash, and the 24 s stage loop holds two cycles. The camera only
  // drifts (the front is the motion); shot 3 returns to the start
  // framing so the loop wraps seamlessly (EXP-027 pattern). Clouds
  // off: cloud glow would be light that is not the flash.
  { id: "exp028-sound-front", experiment: "EXP-028", title: "音の前線（試作）/ 光は一瞬、音は遅れる", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 2100, heading: 314, pitch: -47 }, performance: { loop: true, clouds: "off", front: { speed: 343, flashSec: 0.45, cycleSec: 12, places: [{ at: 0, label: "東京駅" }, { at: 300, label: "丸の内・大手町" }, { at: 650, label: "皇居外苑・京橋" }, { at: 950, label: "日本橋・銀座" }, { at: 1400, label: "神田・日比谷" }, { at: 2000, label: "築地・虎ノ門" }, { at: 2600, label: "秋葉原・月島" }] }, shots: [{ camera: { lng: 139.776, lat: 35.6735, distance: 2800, heading: 130, pitch: -46 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 1650, heading: 322, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.776, lat: 35.6735, distance: 2800, heading: 130, pitch: -46 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-048 SPIKE (throwaway, not the piece): the gate for EXP-028
  // take 2 (second-queue theme M5, see EXP-048.md). A verbatim clone
  // of exp028-sound-front — same field, framing and front clock —
  // plus the frontRing opt-in, so the spike frame shows humo Day
  // 11's ring (a 60 m band floated +15 m, depth test off, additive)
  // expanding WITH the ignition wave it is meant to annotate. The
  // verdict criteria are pre-registered in EXP-048.md; the piece
  // above is untouched.
  { id: "exp048-spike-ring", experiment: "EXP-048", title: "音の前線（スパイク）/ 前線の輪 — 作品ではない", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 2100, heading: 314, pitch: -47 }, performance: { loop: true, clouds: "off", front: { speed: 343, flashSec: 0.45, cycleSec: 12, places: [{ at: 0, label: "東京駅" }, { at: 300, label: "丸の内・大手町" }, { at: 650, label: "皇居外苑・京橋" }, { at: 950, label: "日本橋・銀座" }, { at: 1400, label: "神田・日比谷" }, { at: 2000, label: "築地・虎ノ門" }, { at: 2600, label: "秋葉原・月島" }] }, frontRing: { bandWidth: 60, height: 15 }, shots: [{ camera: { lng: 139.776, lat: 35.6735, distance: 2800, heading: 130, pitch: -46 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 1650, heading: 322, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.776, lat: 35.6735, distance: 2800, heading: 130, pitch: -46 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-048 PIECE 『前線の輪』 (second-queue theme M5, EXP-028
  // take 2): the spike above returned FEASIBLE — the drawn ring
  // was visible and expanding, coincident with the ignition wave,
  // continuous across the palace void and the Sumida River, no
  // artefacts (EXP-048.md). The piece is EXP-028's stage verbatim
  // (field, framing, front clock, encoding — the established piece
  // stays untouched as the ringless take) plus the ring, with ONE
  // refinement from the spike proof's reservation: at 3-3.8 km
  // the fixed 60 m band thinned to a few px against the pale
  // ground. bandScale 0.04 makes the band max(60 m, 4% of the
  // front's radius): identical to the spike inside 1,500 m (the
  // near field, the spike's strongest read), 124 m at the ~3.1 km
  // data edge, 140 m at 3,500 m (2.3x), 165 m at the 4,116 m
  // cycle end (2.7x) — a line at a constant fraction of the
  // front's own scale, still narrower than the 154 m ignition
  // wake everywhere buildings exist. The caption names the ring
  // for what it is: the sound front itself, drawn.
  { id: "exp048-front-ring", experiment: "EXP-048", title: "前線の輪 / 光は一瞬、音は遅れる — 輪は音の前線そのもの", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 2100, heading: 314, pitch: -47 }, performance: { loop: true, clouds: "off", front: { speed: 343, flashSec: 0.45, cycleSec: 12, places: [{ at: 0, label: "東京駅" }, { at: 300, label: "丸の内・大手町" }, { at: 650, label: "皇居外苑・京橋" }, { at: 950, label: "日本橋・銀座" }, { at: 1400, label: "神田・日比谷" }, { at: 2000, label: "築地・虎ノ門" }, { at: 2600, label: "秋葉原・月島" }] }, frontRing: { bandWidth: 60, height: 15, bandScale: 0.04 }, shots: [{ camera: { lng: 139.776, lat: 35.6735, distance: 2800, heading: 130, pitch: -46 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 1650, heading: 322, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.776, lat: 35.6735, distance: 2800, heading: 130, pitch: -46 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-049 PIECE 『二つの前線』 (third-queue theme Q2, see
  // EXP-049.md): EXP-028's law with TWO simultaneous strikes —
  // Tokyo Station and Akihabara, 2,014 m apart. A building flashes
  // when the FIRST front reaches it (arrival = min distance / 343,
  // still no time compression); both rings are drawn (two
  // FrontRingDesc instances, the EXP-048 piece's band treatment on
  // each). The piece's event is the rings' intersections: born at
  // the midpoint (Uchikanda) at 2.94 s, they travel the A–B
  // perpendicular bisector — the ESE intersection crosses Kanda
  // and Nihonbashi and fords the Sumida at 5.15 s, the WNW one
  // crosses the palace's north edge to Fujimi. Strike B was chosen
  // by measurement against the census (crease population 2,254 —
  // 1.7x the runner-up; 39.8% of the city is governed by B's front;
  // the ESE journey is in frame for its whole 3 km in cycle 1):
  // the full candidate table and the rejected strikes are recorded
  // in EXP-049.md. Field, framing, front clock and encoding are
  // EXP-048's verbatim; only the strike set (front.centers) and
  // the radius readout bands are new — the bands now follow the
  // two-front geography (intersection birth at r = 1,007 m, the
  // river crossing at r = 1,765 m; landmark bands are by radius,
  // 目安, as in EXP-028). Clouds off, as in EXP-028.
  { id: "exp049-two-fronts", experiment: "EXP-049", title: "二つの前線 / 落雷は東京駅と秋葉原 — 届いた方の前線で光る", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 2800, heading: 355, pitch: -47 }, performance: { loop: true, clouds: "off", front: { speed: 343, flashSec: 0.45, cycleSec: 12, centers: [{ lng: 139.7671, lat: 35.6812, label: "東京駅" }, { lng: 139.7733, lat: 35.6987, label: "秋葉原" }], places: [{ at: 0, label: "東京駅・秋葉原" }, { at: 650, label: "丸の内・神田" }, { at: 1007, label: "内神田で二つの輪が触れる" }, { at: 1765, label: "交点が隅田川を渡る" }, { at: 2500, label: "交点は両国・富士見へ" }, { at: 3200, label: "前線は街の端へ" }] }, frontRing: { bandWidth: 60, height: 15, bandScale: 0.04 }, shots: [{ camera: { lng: 139.7702, lat: 35.6899, distance: 2800, heading: 10, pitch: -47 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7702, lat: 35.6899, distance: 2800, heading: 25, pitch: -47 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7856, lat: 35.6863, distance: 1700, heading: 105, pitch: -46 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-054: the EXP-049 re-draw under its recorded prescription
  // (queue 4, P1). Same law, same centers, same clock, same rings
  // and markers as exp049 (the retained take); what changes is the
  // framing — designed under the CALIBRATED projector (projCal:
  // the pinhole's fx/fy x 1.25, effective vertical FOV 36.9 deg —
  // EXP-054.md) so the priority window (intersection birth ->
  // Sumida crossing, both cycles) holds all four points at
  // |f_cal| <= 0.724 — the shot boundaries (8 s / 13.2 s), and the
  // passed-state ember (front.ember) that keeps the crossed ground
  // readable. The cameraOverride target stays on strike A: the
  // viewer anchors ring A and the markers at the recipe target.
  { id: "exp054-two-fronts", experiment: "EXP-054", title: "二つの前線、ふたたび / 落雷は東京駅と秋葉原 — 届いた方の前線で光り、前線の過ぎた街は微かに残る", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 3400, heading: 345, pitch: -45 }, performance: { loop: true, clouds: "off", front: { speed: 343, flashSec: 0.45, cycleSec: 12, centers: [{ lng: 139.7671, lat: 35.6812, label: "東京駅" }, { lng: 139.7733, lat: 35.6987, label: "秋葉原" }], places: [{ at: 0, label: "東京駅・秋葉原" }, { at: 650, label: "丸の内・神田" }, { at: 1007, label: "内神田で二つの輪が触れる" }, { at: 1765, label: "交点が隅田川を渡る" }, { at: 2500, label: "交点は両国・富士見へ" }, { at: 3200, label: "前線は街の端へ" }], ember: { hex: 0xffa64d, intensity: 0.22 } }, frontRing: { bandWidth: 60, height: 15, bandScale: 0.04 }, shots: [{ camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 20, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 355, pitch: -45 }, durationSec: 5.2, ease: "inout" }, { camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 50, pitch: -45 }, durationSec: 10.8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-060: the EXP-054 re-draw drawn a third time under ITS
  // recorded prescription (queue 5, W1). Law, centers, clock,
  // rings, markers and the CALIBRATED framing are exp054's
  // verbatim — the priority window still holds at |f_cal| <=
  // 0.724 and the shot boundaries stay at 8 s / 13.2 s. The ONLY
  // substantive change is the ember's form: EXP-054's flat
  // emissive replacement read as paint at both tested intensities
  // (the spike's arithmetic: its displayed per-face CV is 0.022
  // against the base material's 0.332 — no intensity restores
  // variance a uniform addend destroys), so the passed state is
  // now a shading-preserving TINT in the diffuse channel,
  // decaying with time since passage (front.ember tint/decaySec;
  // viewer.ts): the passed city warms just behind the front and
  // cools back to the dark base toward the strike centers — a
  // wake, not a filled disc. exp049 and exp054 stay live as
  // retained takes. See EXP-060.md.
  { id: "exp060-two-fronts-tint", experiment: "EXP-060", title: "二つの前線、みたび / 落雷は東京駅と秋葉原 — 届いた方の前線で光り、前線の過ぎた街は熱を帯びて冷めていく", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 3400, heading: 345, pitch: -45 }, performance: { loop: true, clouds: "off", front: { speed: 343, flashSec: 0.45, cycleSec: 12, centers: [{ lng: 139.7671, lat: 35.6812, label: "東京駅" }, { lng: 139.7733, lat: 35.6987, label: "秋葉原" }], places: [{ at: 0, label: "東京駅・秋葉原" }, { at: 650, label: "丸の内・神田" }, { at: 1007, label: "内神田で二つの輪が触れる" }, { at: 1765, label: "交点が隅田川を渡る" }, { at: 2500, label: "交点は両国・富士見へ" }, { at: 3200, label: "前線は街の端へ" }], ember: { hex: 0xffa64d, tint: 0.12, decaySec: 2.0 } }, frontRing: { bandWidth: 60, height: 15, bandScale: 0.04 }, shots: [{ camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 20, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 355, pitch: -45 }, durationSec: 5.2, ease: "inout" }, { camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 50, pitch: -45 }, durationSec: 10.8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-069: the two-fronts law drawn a fourth time — the third
  // attempt at the PIECE (queue 7, draw 1), under EXP-067's
  // binding prescription. Law, centers, clock, rings, markers
  // and the CALIBRATED framing are exp054/exp060's verbatim
  // (priority window |f_cal| <= 0.724, shot boundaries 8 s /
  // 13.2 s). The ONLY substantive change is the ember's DISPLAY
  // design: EXP-067 proved the colour-write path alive and
  // measured the chain's attenuation (written pure amber
  // #ffa64d at beta = 1.0 displays as dull ochre, about
  // #8f6b3d-#9a7444), so the tint is now designed backwards from
  // a TARGET DISPLAYED colour. Target: the passed city just
  // behind the front displays as a clear warm ember, about
  // (186, 132, 66) #ba8442, displayed relative luminance 0.273.
  // Inverting the lab's display chain (effective light gain
  // g = 0.143 calibrated on EXP-067's measured point; exposure
  // 2.125 -> AgX -> sRGB) gives the required written linear
  // colour (1.902, 0.643, 0.001); decomposed on the blend line
  // from the base 0x141c2c, that is ember hex 0xff9e21 at
  // tint beta = 1.9 (least-squares beta 1.909, residual
  // <= 0.005 per channel). Decay stays EXP-060's T = 2.0 s —
  // the displayed cooling now spans about 4-6 s of visible
  // warmth and the centre is back at base well before the next
  // strike. The blend base stays 0x141c2c by the prescription's
  // second form: the base is the city's body colour in every
  // state of this style, so what is verified in displayed terms
  // is the whole base->ember PATH (EXP-069.md's table), not the
  // base alone. stepRead arms the ?tintstep= ladder that
  // measures the practical beta floor. exp049 / exp054 /
  // exp060 stay live as retained takes. See EXP-069.md.
  { id: "exp069-two-fronts-display", experiment: "EXP-069", title: "二つの前線、よたび / 落雷は東京駅と秋葉原 — 届いた方の前線で光り、前線の過ぎた街は熱を帯びて冷めていく", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 3400, heading: 345, pitch: -45 }, performance: { loop: true, clouds: "off", front: { speed: 343, flashSec: 0.45, cycleSec: 12, centers: [{ lng: 139.7671, lat: 35.6812, label: "東京駅" }, { lng: 139.7733, lat: 35.6987, label: "秋葉原" }], places: [{ at: 0, label: "東京駅・秋葉原" }, { at: 650, label: "丸の内・神田" }, { at: 1007, label: "内神田で二つの輪が触れる" }, { at: 1765, label: "交点が隅田川を渡る" }, { at: 2500, label: "交点は両国・富士見へ" }, { at: 3200, label: "前線は街の端へ" }], ember: { hex: 0xff9e21, tint: 1.9, decaySec: 2.0, stepRead: true } }, frontRing: { bandWidth: 60, height: 15, bandScale: 0.04 }, shots: [{ camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 20, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 355, pitch: -45 }, durationSec: 5.2, ease: "inout" }, { camera: { lng: 139.7702, lat: 35.6899, distance: 4000, heading: 50, pitch: -45 }, durationSec: 10.8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-029: the cadence line's fourth piece, theme-bank T4 (see
  // EXP-029.md). One rule: only buildings whose record is missing
  // disappear. Night over Chuo (Ginza -> Tsukiji), where the attribute
  // census (2026-12-01, actual viewer tilesets) found the block-missing
  // cluster — buildings with no BuildingDetail record at all.
  // Session-2 adjustment (see EXP-029.md): the audit walks THREE steps
  // (ratios of the 24 s loop), rebuilt to the true class distribution
  // measured in the diagnosis round — usage unknown/unrecorded
  // (cls 1, flash 0.08-0.18), height unrecorded (cls 3, 0.24-0.34),
  // no detail record at all (cls 4, 0.42-0.62; ~85% of all vanishing,
  // so its amber flag runs 4.8 s, twice the other steps'). The storeys
  // step was removed: storeys missingness is perfectly nested inside
  // the no-detail class (0 of 6,399 sampled buildings), so the step
  // was structurally empty. From 0.62 the recorded city holds alone
  // and the survivors get a porcelain emissive lift (viewer.ts) so the
  // vanished holes read as dark gaps in a lit city. Each step's class
  // flashes amber, then hides via the proven per-feature show:false
  // path (EXP-021 growth / EXP-023 waterHide) and stays gone. Framing
  // widened and shifted ~360 m SE so both the Tsukiji side and the
  // Chiyoda edge (the denser no-detail field, 25.4%) stay in frame at
  // every shot (footprint-verified under a conservative 45° vertical
  // FOV; see EXP-029.md). Clouds off: no light that is not the audit's.
  { id: "exp029-vanishing", experiment: "EXP-029", title: "消える棟（試作）/ データが欠けたものだけが消える", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7728, lat: 35.6718, distance: 1900, heading: 315, pitch: -48 }, performance: { loop: true, clouds: "off", audit: { steps: [{ label: "用途が不明・記録なし", cls: 1, from: 0.08, hide: 0.18 }, { label: "高さが記録なし", cls: 3, from: 0.24, hide: 0.34 }, { label: "詳細記録が丸ごとない", cls: 4, from: 0.42, hide: 0.62 }] }, shots: [{ camera: { lng: 139.7738, lat: 35.6708, distance: 1700, heading: 306, pitch: -46 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7718, lat: 35.6730, distance: 2100, heading: 324, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7728, lat: 35.6718, distance: 1900, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-030: the cadence line's fifth piece, theme-bank T6 (see
  // EXP-030.md). One rule: the camera and the instant are fixed; only
  // the interpretation (look) changes. The framing is the shared Tokyo
  // Station base camera, carried IDENTICALLY by the cameraOverride and
  // all three shots, so the stage interpolation delta is exactly zero
  // and the frame is frozen by construction. Time is the golden preset
  // (sun at +2.6°) for the whole piece — the atmosphere date is set
  // once at init and nothing writes it, so shadows never move. The
  // looks cycle the EXP-003 MATERIALS in order (porcelain -> gold ->
  // ice -> crystal), 6 s each over the 24 s loop, crossfading over the
  // last third of each phase (stage.ts / viewer.ts performance.looks).
  // Ice, not glass, is the third look: glass is near-white like
  // porcelain with no emissive of its own, so at district scale it
  // would read as fading rather than as a material; ice carries its
  // own blue hue and emissive. Clouds off: the volumetric clouds are
  // the one scene element with uncontrolled motion of its own (and
  // EXP-023 showed they can black out frames at low sun) — a frozen
  // instant cannot carry them.
  // Session 2 (CHECK 1 adjustment): porcelain / gold / crystal carry
  // documented `adapt` entries — the EXP-003 values verbatim did not
  // separate under the stage's golden grade (porcelain and gold both
  // read as warm browns; crystal read as opaque lilac). Ice passed
  // CHECK 1 and is deliberately unadapted. Numbers in EXP-030.md.
  { id: "exp030-looks", experiment: "EXP-030", title: "同じ瞬間、別の解釈（試作）/ カメラと時刻は固定、変わるのは解釈だけ", place: "tokyo", time: "golden", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 520, heading: 55, pitch: -48 }, performance: { loop: true, clouds: "off", looks: { cycle: ["porcelain", "gold", "ice", "crystal"], adapt: { porcelain: { tShift: 0.35, emissive: [0x2e2a24, 0x4a443c], emissiveIntensity: 0.55 }, gold: { tShift: 0.25, emissiveIntensity: 0.8 }, crystal: { tShift: -0.3, emissiveIntensity: 2.2 } } }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 520, heading: 55, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 520, heading: 55, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 520, heading: 55, pitch: -48 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-031: the cadence line's sixth piece, theme-bank T5 (see
  // EXP-031.md). One rule: a building lights at the moment an object
  // dropped from its roof would land — t = sqrt(2h/g) on its real
  // bldg:measuredHeight, g = 9.8, NO time compression and no
  // reordering, so the landing order is this district's real height
  // distribution read as time. Measured on the actual tilesets
  // (2026-12-02): within 1,200 m of the station, heights run 3.0 m
  // (lands 0.78 s) to 235.2 m (lands 6.93 s, the last event, ~0.4 s
  // after the runner-up tower); 92.7% of measured buildings land by
  // 3 s, then the towers land one by one. At its landing moment a
  // building flashes 0.45 s (the EXP-028 front flash), then settles
  // to a steady warm emissive for the rest of the cycle; buildings
  // with no measured height (~4-5%) never land and stay dark. The
  // 24 s loop holds two 12 s drop cycles (landings 0-6.93 s + a
  // settled hold), each starting from a fully dark city: cycle A in
  // the near framing (Tokyo Station / Marunouchi, EXP-028's verified
  // 1650 m keyframe), cycle B in the wide framing. Session-2
  // adjustment (see EXP-031.md): cycle B originally used EXP-029's
  // target (139.7728, 35.6718) at 2100 m / 315 deg, but CHECK 1's
  // wide end state failed — the footprint extends south over
  // Shimbashi / Shiodome (Minato ward; the viewer loads NO Minato
  // tileset anywhere, so that foreground was bare photo ground).
  // Cycle B now targets Tokyo Station at 2000 m / 315 deg:
  // footprint-verified 0% Minato and ~97% inside the Chiyoda + Chuo
  // tilesets this place loads (residual no-data confined to the far
  // top strip and a ~100 m ward-border sliver at the left edge).
  // EXP-028's far framing was measured too and clips Minato at its
  // near-left corner, so it was not adopted. The loop seam cuts
  // wide -> near exactly at the next cycle's first flashes
  // (EXP-028's flash-synced seam). Clouds off: no light that is not
  // a landing.
  { id: "exp031-seconds", experiment: "EXP-031", title: "秒で読む街（試作）/ 建物は屋根からの落下時刻に光る", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 1650, heading: 322, pitch: -48 }, performance: { loop: true, clouds: "off", drop: { g: 9.8, flashSec: 0.45, cycleSec: 12 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 1450, heading: 316, pitch: -47 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-032: the cadence line's seventh piece, theme-bank seed S5
  // (see EXP-032.md) — the bank rule said "視線を遮る建物だけが低く
  // なる"; the evaluator cannot lower a building, so the honest form
  // is hiding, via the proven show:false path. One rule: only the
  // buildings that block the view of Tokyo Station disappear, and
  // the disappearance CREATES the view (the explicit answer to
  // EXP-021/029, where disappearance only left photo-ground holes).
  // Feasibility was measured on the actual tilesets first (full
  // census in EXP-032.md): the station feature (gml:name 東京駅) has
  // centroid (139.7672512, 35.6813235) and real measured height
  // 18.6 m. The Marunouchi (west) axis the bank entry imagined is
  // nearly empty — at half-width 30 m only 4 buildings intersect the
  // sight volume at any pitch, because the due-east axis threads the
  // plaza/street gaps south of the tower row — so the camera stands
  // EAST of the station in Yaesu and looks west (heading 270) through
  // the Nihonbashi mid-rise field: at distance 1200 m / pitch -2 deg
  // (camera height 41.9 m, derived in EXP-032.md), half-width 30 m,
  // exactly 23 real buildings block the sight line to the station's
  // roofline (heights 28.1-202.3 m, median 42.3 m; the axis itself
  // carries 日本橋髙島屋三井ビルディング 172.9 m midway and, as the
  // final gate ~160 m before the station, グラントウキョウ
  // ノースタワー 202.3 m). The camera is FROZEN (cameraOverride and
  // all three shots identical, the EXP-030 precedent): the corridor
  // is defined from this one camera, so the frame must not move.
  // Night: the amber flag and the station's warm lift are emissive
  // encodings, and night is the proven stage floor. Clouds off: no
  // light that is not the corridor's.
  { id: "exp032-corridor", experiment: "EXP-032", title: "見える分だけ（試作）/ 東京駅を遮る建物だけが消える", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7672512, lat: 35.6813235, distance: 1200, heading: 270, pitch: -3 }, performance: { loop: true, clouds: "off", corridor: { targetLng: 139.7672512, targetLat: 35.6813235, targetHeight: 18.6, halfWidth: 30, stationId: "bldg_ee9399f7-2000-42f7-b2d3-1442504b4374", flagFrom: 0.25, openFrom: 0.46, holdFrom: 0.79 }, shots: [{ camera: { lng: 139.7672512, lat: 35.6813235, distance: 1200, heading: 270, pitch: -3 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7672512, lat: 35.6813235, distance: 1200, heading: 270, pitch: -3 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7672512, lat: 35.6813235, distance: 1200, heading: 270, pitch: -3 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-043: 『見える分だけ』 re-drawn under EXP-032's recorded
  // prescription (see EXP-043.md). The rule is unchanged — only the
  // buildings that block the view of Tokyo Station disappear — and
  // the sight test is the same shipped corridorClass. Two recorded
  // fixes: (1) corridor.lift — the standing city carries the
  // EXP-029 survivor lift (porcelain 0xbfc9d9 x 0.75) from frame 0,
  // so the corridor's walls are lit masses the disappearances can
  // be seen against; (2) the geometry was re-searched BEFORE the
  // phases were committed (EXP-043.md's scan): heading 270 /
  // distance 900 / pitch -4 deg / half-width 60 m. Camera height
  // 900 x sin(4 deg) = 62.78 m — the regime EXP-027's shipped piece
  // and EXP-032's session-2 choice both rest on — with presence
  // materially above EXP-032's -3 deg / 1200 m framing on every
  // measured metric (soft-union area 0.499 vs 0.445, effective rows
  // 75 vs 66, median wall angular height 4.8% vs 4.3% of frame
  // height, streaming wedge ~3,434 vs ~5,076 in-frame buildings).
  // Exactly 12 real buildings block (heights 36.1-202.3 m, median
  // 54.5 m): the sequence opens on two named towers (東京日本橋
  // タワー 181.6 m, then 日本橋髙島屋三井ビルディング 172.9 m dead
  // on the axis) and the final gate is again グラントウキョウ
  // ノースタワー (202.3 m), ~160 m before the station. The camera
  // is FROZEN, phases and phase boundaries are EXP-032's verbatim,
  // night, clouds off. exp032-corridor stays live, untouched, as
  // the retained take.
  { id: "exp043-corridor-lift", experiment: "EXP-043", title: "見える分だけ（再抽選）/ 東京駅を遮る建物だけが消える", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7672512, lat: 35.6813235, distance: 900, heading: 270, pitch: -4 }, performance: { loop: true, clouds: "off", corridor: { targetLng: 139.7672512, targetLat: 35.6813235, targetHeight: 18.6, halfWidth: 60, stationId: "bldg_ee9399f7-2000-42f7-b2d3-1442504b4374", flagFrom: 0.25, openFrom: 0.46, holdFrom: 0.79, lift: true }, shots: [{ camera: { lng: 139.7672512, lat: 35.6813235, distance: 900, heading: 270, pitch: -4 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7672512, lat: 35.6813235, distance: 900, heading: 270, pitch: -4 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7672512, lat: 35.6813235, distance: 900, heading: 270, pitch: -4 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-033: the cadence line's eighth piece, theme-bank N1 (see
  // EXP-033.md). One rule: a building's presence on screen is decided
  // ONLY by the completeness of its real record. The census on the
  // actual tilesets (2026-12-02, EXP-033.md) measured the field the
  // piece draws: wide (tile centres within 3,000 m of Tokyo Station)
  // FULL 24,591 (87.3%) / PARTIAL 605 (2.1%) / NONE 2,978 (10.6%),
  // and the NONE mass is not where the planning memo guessed
  // (Tsukiji) — it bites at the centre-west: 35.0% of the 0-600 m
  // ring around the station has no detail record, thick FULL fields
  // to the east. The portrait is therefore a lit city with a coherent
  // dark bite west/southwest of the station. Classes are separated
  // BY STRUCTURE ONLY (the EXP-030 lesson): FULL = lit porcelain
  // (the EXP-029 survivor lift, emissive 0xbfc9d9 x 0.75, opaque),
  // PARTIAL = translucent ghost (per-feature opacity 0.4, emissive
  // off), NONE = the dark base mass (0x141c2c, opaque, emissive off)
  // — no hue separation. Presentation is staged lighting, not a
  // static portrait (the measured 87/11/2 split would complete in
  // one glance): per 12 s cycle, 0-2 s all dark, 2-5 s FULL ignites
  // (simultaneous within the class — the rule admits no second
  // ordering attribute), 5-8 s PARTIAL ghosts in, 8-12 s the
  // portrait holds. Because the sequence REVEALS rather than
  // removes, the EXP-021/029 basemap paradox cannot occur. The
  // piece's signature: the district's tallest tower (235.2 m, the
  // last building to land in EXP-031) is NONE class — here it never
  // lights. Framings are EXP-031's two verified framings VERBATIM
  // (near 1650->1450 m / 322 deg, wide 2000 m / 315 deg, 97.1%
  // inside the loaded tilesets), so both cycles hold the bite and
  // the eastern FULL field in frame. Night: the classes are
  // emissive/opacity encodings and night is the proven stage floor.
  // Clouds off: no light that is not the record's.
  { id: "exp033-record-density", experiment: "EXP-033", title: "記録の濃さ（試作）/ 建物の実在感は記録の完全さだけで決まる", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 1650, heading: 322, pitch: -48 }, performance: { loop: true, clouds: "off", record: { cycleSec: 12, fullFromSec: 2, partialFromSec: 5, holdFromSec: 8 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 1450, heading: 316, pitch: -47 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-034: the cadence line's ninth piece, theme-bank N2 (see
  // EXP-034.md). One rule: buildings light in the order of their
  // real recorded storeys — and the second cycle re-reads the same
  // city by real measured height. Measured on the actual tilesets
  // first (2026-12-02, the EXP-033 census field): storeys coverage
  // 89.4% (25,196 of 28,174), median 5, near-field max 42 floors
  // (Gran Tokyo South Tower, 209.5 m, ~284 m from the station),
  // wide max 54. The storeys clock is a uniform tick — 0.2 s per
  // floor (counting, not falling): the near max lands at 8.4 s,
  // isolated 0.8 s after the 37-38-floor group; k = 0.25 was
  // rejected because the wide max would land at 13.5 s, past the
  // 12 s cycle (the law would silently truncate). The height cycle
  // reuses EXP-031's landing law verbatim (a linear height clock
  // was computed and rejected — it spends 95% of the city in ~3 s).
  // The two rulers DISAGREE on real buildings, and the disagreement
  // is the piece: Gran Tokyo North Tower (202.3 m) records ONE
  // floor, so it ignites at 0.2 s by floors and falls at 6.43 s by
  // height; a 25.5 m building records 38 floors (7.6 s by floors,
  // 2.28 s by height); the 235.2 m tower records NO floors, so it
  // stays dark through the whole storeys cycle and falls last in
  // the height cycle. The record is read as recorded — the quirks
  // are data, not bugs to fix. Encoding is EXP-031's verbatim
  // (dark base, 0.45 s flash 0xdde3ff x 1.8, settled warm 0xffa64d
  // x 0.7), so the only difference between the cycles — and from
  // EXP-031 — is the ordering attribute. Framings are EXP-031's
  // two verified framings VERBATIM. Night, clouds off: no light
  // that is not an ignition.
  { id: "exp034-storeys", experiment: "EXP-034", title: "階の順番（試作）/ 建物は実測の階数の順に光る", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 1650, heading: 322, pitch: -48 }, performance: { loop: true, clouds: "off", floors: { secPerFloor: 0.2, flashSec: 0.45, cycleSec: 12, g: 9.8 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 1450, heading: 316, pitch: -47 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-035: the cadence line's tenth piece, theme-bank N3 (see
  // EXP-035.md). One rule: light reaches only within a fixed radius
  // of the camera — a building is lit only while the horizontal
  // distance between its real centroid and the stage camera's own
  // ground point is within 800 m. The gate's centre is NOT world-
  // fixed (EXP-027's band rode the camera's height, EXP-028's front
  // was fixed on the station): it travels with the camera, so the
  // lit disc is a pool of light at the viewer's feet that sweeps
  // the district as the stage camera flies. Distance definition was
  // decided by arithmetic (EXP-035.md): at these framings the
  // camera flies 1,072-1,149 m up, so a 3D gate under any candidate
  // radius would light nothing, and a larger 3D radius would
  // project to an altitude-varying ground radius — not a fixed
  // radius on the city. Radius 800 m was chosen by measurement on
  // the actual tilesets: R=400 puts the rim at the frame's near
  // edge (at most 37 lit buildings ever visible), R=600 thins to
  // ~35 visible on the palace leg, R=800 keeps 132-1,287 buildings
  // visibly lit (4-22% of the frame, always a minority) with
  // 1,658-4,739 inside the disc along the path. The camera path is
  // a CLOSED loop (shot 3 returns exactly to the cameraOverride
  // framing — no seam cut): Ginza -> Tokyo Station -> the palace's
  // east edge -> back. The DISC's track (camera ground points,
  // derived in stage.ts) runs Tsukiji/Ginza-east -> Ginza ->
  // Marunouchi-north -> Yurakucho/Ginza: its east rim crosses the
  // Sumida river at the start (~21% of the disc is river), it
  // passes over Tokyo Station itself mid-loop (the station is
  // outside at the B keyframe, 965 m, enters the light at ~10 s,
  // closest 211 m at 14 s, leaves at ~20 s), and its west rim cuts
  // ~165 m into the palace grounds at the end (~6.9% void).
  // Footprint-verified (EXP-031 method): 98.2% inside the Chiyoda
  // + Chuo tilesets this place loads, 0.0% Minato. Encoding is
  // binary (no annulus — the boundary reads as the wave of entry
  // flashes itself): entry flash 0xdde3ff x 1.8 for 0.45 s (the
  // EXP-028/031 values), settled warm 0xffa64d x 0.7 inside, the
  // dark base mass outside. Night, clouds off: no light that is
  // not within the radius.
  { id: "exp035-radius", experiment: "EXP-035", title: "灯りの半径（試作）/ 灯りはカメラから一定の距離までしか届かない", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 }, performance: { loop: true, clouds: "off", radius: { radiusM: 800, flashSec: 0.45 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 1500, heading: 318, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7585, lat: 35.6878, distance: 1400, heading: 295, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-036: usage rotation. One rule — at any moment exactly one
  // real usage category is lit; the city rotates through its
  // functions. The shown set and order are measured (EXP-036.md,
  // Chiyoda + Chuo census, <=3000 m of the station): offices
  // (9,860, the default city), houses (3,006, the lowest form on
  // the same eastern ground), apartment towers (3,301, the far-bank
  // wall), commerce (1,673, Ginza south + Marunouchi west),
  // shop-houses (4,798, the low carpet), transport/warehouses
  // (356 — Tokyo Station itself is this usage, so the station
  // lights in the final phase). Six phases x 4 s = the 24 s loop.
  // Omitted honestly (named in the final phase's caption):
  // 文教厚生 857, 作業所併用住宅 302, 官公庁 293, 宿泊 286,
  // 供給処理 69, 工場 65. No-usage-record buildings (null 3,232,
  // and 不明 wherever it occurs) never light in any phase. The
  // framing is EXP-031's wide framing (2000 m / 315 deg / -48 deg,
  // 97.1% tileset coverage) FROZEN across all shots — an anatomy
  // piece: the geography comparison is the content, so the camera
  // does not move. Night, clouds off.
  { id: "exp036-usage", experiment: "EXP-036", title: "用途だけ（試作）/ 一度に一つの用途だけが光る", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, performance: { loop: true, clouds: "off", usage: { categories: ["業務施設", "住宅", "共同住宅", "商業施設", "店舗等併用住宅", "運輸倉庫施設"], phaseSec: 4, flashSec: 0.45 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-037: the skyline in a void. voidGround zeroes the photo
  // basemap (spike verdict in EXP-037.md: the stage ground is unlit
  // and governed by the raster tint alone, so tint 0 extinguishes
  // the photo completely); the height threshold then descends
  // 200 -> 150 -> 100 -> 75 -> 60 -> 50 m in 4 s steps (census
  // counts 10 / 52 / 156 / 245 / 406 / 698 in the <=3000 m field —
  // the descent stops at 50 m because >=40 m would add 1,142
  // buildings at once and dissolve the ridge). Framing is
  // EXP-031's verbatim (near dolly, then the wide hold).
  { id: "exp037-skyline", experiment: "EXP-037", title: "稜線だけ（試作）/ 閾値を超えた建物だけが虚空に灯る", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 1650, heading: 322, pitch: -48 }, performance: { loop: true, clouds: "off", voidGround: true, skyline: { thresholds: [200, 150, 100, 75, 60, 50], stepSec: 4, flashSec: 0.45 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 1450, heading: 316, pitch: -47 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-038: brightness is volume. The loop reads the same city
  // twice — 12 s by real volume (roof-edge area x measured
  // height), 12 s by height alone, crossfading 1.5 s at each
  // boundary — and the same buildings swap ranks between the
  // readings: the wide low giants of Marunouchi/Nihonbashi lead
  // the volume reading and fall back in the height reading, the
  // thin towers the reverse (measured anchors in EXP-038.md).
  // The mapping is one grammar for both readings (log-linear,
  // anchored at each measure's measured log-median: log10 volume
  // 3.19 / log10 height 1.25 -> 0.40; slopes 0.55 / 1.50 per dex
  // from the measured spreads; floor 0.12, cap 2.0). Ground is
  // the PHOTO (no voidGround): judging bigness needs the place
  // context, and the void was EXP-037's stage picture. Framing
  // is EXP-031's verbatim (near dolly -> wide hold), the
  // EXP-037 pattern. Night, clouds off.
  { id: "exp038-volume", experiment: "EXP-038", title: "体積の明るさ（試作）/ 明るさは体積である", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 1650, heading: 322, pitch: -48 }, performance: { loop: true, clouds: "off", volume: { cycleSec: 12, fadeSec: 1.5, volRefLog: 3.19, heightRefLog: 1.25, refIntensity: 0.32, volSlope: 0.226, heightSlope: 0.634, minIntensity: 0.1, capIntensity: 1 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 1450, heading: 316, pitch: -47 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-041: brightness is volume's CLASS. EXP-038's re-draw
  // under its own recorded prescription (second-queue R1):
  // bigness is carried by structural steps, not a continuous
  // emissive field — the loop still reads the same city twice
  // (12 s by real volume, 12 s by height alone, the SAME fixed
  // population of 24,795 buildings whose volume is computable),
  // but a building's brightness is now only its percentile
  // class under the reading in force. The thresholds are the
  // measured [50 / 90 / 99 / 99.9] percentile landmarks of each
  // distribution (volume: 1,535.46 / 15,785.67 / 159,963.93 /
  // 937,121.72 m3; height: 17.7 / 37.7 / 73.1 / 176.0 m — class
  // counts and anchors in EXP-041.md): the wide low giant by
  // Nihonbashi is TOP class by volume and drops two classes by
  // height; the thin 209.5 m tower beside the station rises
  // into the top class by height. The re-sort is HARD (no
  // crossfade — a fade would pass through intensities that
  // belong to no class), and at each switch the buildings
  // whose move is news flash 0.45 s (150 of 24,795 measured).
  // Encoding is three structural channels: discrete emissive
  // levels at multiplicative spacing (0.12 / 0.30 / 0.65 /
  // 1.15 / 1.80), the bloom threshold crossed only from the
  // fourth class up, and an albedo step for the top two
  // classes (baseColors). One warm hue (0xffa64d, EXP-038's).
  // Ground is the PHOTO and framing is EXP-031/038's verbatim
  // — a re-draw is compared under identical conditions. Night,
  // clouds off.
  { id: "exp041-volume-classes", experiment: "EXP-041", title: "体積のクラス / 明るさは体積の級だけが決める", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 1650, heading: 322, pitch: -48 }, performance: { loop: true, clouds: "off", volumeClasses: { cycleSec: 12, flashSec: 0.45, volThresholds: [1535.46, 15785.67, 159963.93, 937121.72], heightThresholds: [17.7, 37.7, 73.1, 176], intensities: [0.12, 0.3, 0.65, 1.15, 1.8], baseColors: [0x141c2c, 0x141c2c, 0x141c2c, 0x232f42, 0x35455c] }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 1450, heading: 316, pitch: -47 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-039 SPIKE (throwaway, NOT the piece): one custom-mesh
  // prism at Tokyo Station whose height is computed at runtime
  // from a real volume (the EXP-038 census #1: 2,542,545 m3 at
  // radius 60 m -> height ~225 m). Proves the MeshDesc mechanism
  // class in this viewer; verdict and limits in EXP-039.md.
  // Static camera (EXP-036 pattern): the prism is the subject.
  { id: "exp039-spike-prism", experiment: "EXP-039", title: "体積の稜線（スパイク）/ カスタムメッシュ最小実証 — 作品ではない", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, performance: { loop: true, clouds: "off", spikeMesh: { volume: 2542545, radius: 60 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-039: the volume ridge. One rule — a place's height is
  // decided by its real building volume alone. 27,445 buildings
  // within 2,800 m of Tokyo Station are aggregated offline into
  // 1,173 H3 resolution-10 cells (src/volumeCells.ts); each cell
  // is one porcelain hexagonal prism in the void (night +
  // voidGround, the EXP-037 stage picture) whose height is the
  // cell's volume sum divided by the drawn hexagon's base area
  // — true proportion, no log, no cap (measured: median cell
  // 13.9 m, tallest 219.6 m at Otemachi, the scale of the
  // district's real tallest tower). Cells whose volume coverage
  // is under 0.5 lie flat and dark: where the record is thin,
  // the ridge does not grow (150 cells). The buildings
  // themselves are not drawn. The loop flips: flat map 0-5 s,
  // rise 5-6.5 s, hold to 19 s, sink 19-20.5 s (stage.ts's
  // ridgeExtrudeAt, one global factor). Framing (session-2
  // adjustment after CHECK 1 — the original EXP-031 framing
  // cropped the field: at 2,000 m only ~37% of the field's
  // geometry was in frame, so the palace void and the Otemachi
  // peak were never visible; projection-verified offline in
  // EXP-039.md): the wide shot (7,600 m / 315 / -45, Tokyo
  // Station target) holds the whole +/-2,800 m field in frame
  // (all 9,213 sampled geometry points inside, worst margin
  // |fy| = 0.90 at the conservative FOV); the medium shot
  // (1,700 m / 315 / -48, target midway between the station
  // and the Otemachi peak cell) carries the cluster's texture
  // with the 219.6 m peak in frame. Grammar is wide -> medium
  // -> wide, and cameraOverride IS the wide shot so the loop
  // seam is static. The spike recipe above stays as the
  // retained spike take. Design, measurement and CHECK
  // criteria: EXP-039.md.
  { id: "exp039-volume-ridge", experiment: "EXP-039", title: "体積の稜線 / 高さは体積だけが決める", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, performance: { loop: true, clouds: "off", voidGround: true, volumeRidge: { riseAtSec: 5, riseSec: 1.5, fallAtSec: 19, fallSec: 1.5 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.76742, lat: 35.68416, distance: 1700, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-040: two colours only (theme-bank T1, see EXP-040.md).
  // One rule — the city's colours are only the porcelain light
  // and the dark mass; WHICH portrait the city takes each day,
  // and on which days it goes dark, is decided by Tokyo Skytree's
  // REAL lighting calendar. The baked month is October 2026
  // (src/lightingCalendar.ts; provenance + method in its header):
  // 粋 10 days / 雅 8 days / other 13 days （幟 9 + specials 4 =
  // 12.9% special) — the nearest month satisfying the design's
  // pre-registered selection rule (Dec / Nov / Sep 2026 were
  // evaluated and fail it; the table is in EXP-040.md). The 24 s
  // loop plays the month in hard day cuts (24/31 = 0.77 s per
  // day, stage.ts's calendarDayAt — no crossfade: days are
  // discrete). 粋 days: every building lit porcelain (the
  // EXP-029 survivor lift, 0xbfc9d9 x 0.75) and the Imperial
  // Palace void reads as a dark hole in the lit sea. 雅 days:
  // only the real >=100 m tower stratum lights (same porcelain —
  // structural separation, zero hue difference; the stratum is
  // 157 buildings in the <=3000 m census field, 112 within
  // 2000 m). 幟 and special days: the city is fully dark and the
  // caption names that day's REAL lighting (ピンクリボン on
  // Oct 1, ソラカラちゃん on Oct 28, the two Halloween designs
  // on Oct 29/31, 幟 on the nine Nobori days) — nothing is faked
  // or recoloured, and the calendar's colours appear only as
  // words. Buildings ARE drawn (unlike EXP-039): this piece
  // lights the real buildings; non-lit buildings are the dark
  // mass 0x141c2c (the EXP-031 value). The framing is EXP-036's
  // frozen wide VERBATIM (2000 m / 315 deg / -48 deg in the
  // cameraOverride AND all three shots — the state comparison is
  // the content, so the camera never moves, the EXP-030/036
  // freeze contract). The ground stays the photo (no voidGround):
  // on dark days the photo ground's after-image is what the
  // "extinguished city" reading stands or falls on — CHECK
  // criterion (iii) in EXP-040.md judges exactly that. Night,
  // clouds off.
  { id: "exp040-two-colours", experiment: "EXP-040", title: "二色だけ（試作）/ 色は磁器と闇の2色だけ、切替は実在のライトアップ暦", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, performance: { loop: true, clouds: "off", calendar: { dayCount: 31, towerThresholdM: 100 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-045: the Tocho calendar (second-queue theme M3, see
  // EXP-045.md). One rule — 新宿の街は、都庁が色づく日にだけ
  // 塔の層が灯る. EXP-040's inverse: the driving calendar's
  // building stands INSIDE the field — 東京都庁第一本庁舎 is a
  // gml:name'd feature of the Shinjuku tileset (recorded height
  // 226.0 m, the field's tallest, at the framing's target) and
  // lights as part of the stratum its own diary drives, with no
  // special case in the code. The baked month is October 2025
  // (src/tochoCalendar.ts; provenance + method + the DATA
  // PARTIAL adaptation in its header): special 16 days / none
  // 15 days / 6 programmes — the month the design's
  // pre-registered selection rule adopts (2025-03, 2025-09,
  // 2026-09 and 2026-11 fail it; the table is in EXP-045.md).
  // The 24 s loop plays the month in hard day cuts (24/31 =
  // 0.77 s per day, stage.ts's calendarDayAt — no crossfade:
  // days are discrete). Special days: only the real >=100 m
  // tower stratum lights, in the one porcelain (the EXP-029
  // survivor lift, 0xbfc9d9 x 0.75) — the stratum is 36
  // buildings within 1000 m of Tocho in the EXP-045 census of
  // the actual tileset, and the 100 m threshold sits in the
  // field's real empty band (highest below: 96.6 m; lowest
  // above: 101.5 m). No-record days: nothing lights, and the
  // caption says 特別ライトアップの記録がない日 — a statement
  // about the diary, never about the real building (which
  // carries projection mapping, and a standing Ukraine-colours
  // light-up, on ordinary nights — EXP-045.md). The
  // programmes' real colours （グリーン / シルバーとグリーン /
  // ピンク＆ブルー / さくら色 / 緑色 / 青色） appear only as
  // words in the caption, never as pixels. Non-lit buildings
  // are the dark mass 0x141c2c (the EXP-031 value). Framing:
  // PLACES tocho's target / heading 40 / pitch -46 verbatim,
  // distance widened to 1600 m on the census measurement (the
  // >=100 m stratum's 90% radius around Tocho is 765 m, so the
  // 560 m place default would crop the stratum the piece is
  // about; all three shots frozen on the same keyframe — the
  // state comparison is the content, the EXP-030/036/040
  // freeze contract). The ground stays the photo (no
  // voidGround): on no-record days the photo ground is what
  // the dark city stands against. Night, clouds off.
  { id: "exp045-tocho-calendar", experiment: "EXP-045", title: "都庁の暦（試作）/ 新宿の街は、都庁が色づく日にだけ塔の層が灯る", place: "tocho", time: "night", mode: "standard", cameraOverride: { lng: 139.6917, lat: 35.6896, distance: 1600, heading: 40, pitch: -46 }, performance: { loop: true, clouds: "off", tochoCalendar: { dayCount: 31, towerThresholdM: 100 }, shots: [{ camera: { lng: 139.6917, lat: 35.6896, distance: 1600, heading: 40, pitch: -46 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.6917, lat: 35.6896, distance: 1600, heading: 40, pitch: -46 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.6917, lat: 35.6896, distance: 1600, heading: 40, pitch: -46 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-047: EXP-030's form under its own recorded prescription.
  // Camera and instant frozen (the EXP-036 frozen wide verbatim:
  // cameraOverride and all three shots are the identical keyframe),
  // only the interpretation changes — but the interpretations are
  // STRUCTURAL looks (performance.looks.structural), separated by
  // opacity / emissive on-off / lightness / stratum presence, never
  // by hue, and the preset is NIGHT (EXP-030: a glow identity needs
  // a dark preset; golden daylight killed it). Every style value is
  // a proven night value of the lab: the porcelain lift is
  // EXP-029's survivor lift (0xbfc9d9 x 0.75, EXP-033 FULL /
  // EXP-037 settled / EXP-040-045 lit), the ghost began as EXP-033's
  // PARTIAL (0x8b98ab, opacity 0.4, emissive off) but was deepened
  // in session 2 (0x5f7189, opacity 0.7, emissive still off) after
  // CHECK 1 showed the whole-field ghost vanishing into the bright
  // photo ground (see EXP-047.md), the dark mass is
  // the EXP-031 base (0x141c2c). The tower stratum threshold is
  // 100 m, the EXP-040/045 stratum. Clouds off: the frozen instant
  // admits no self-moving element (EXP-030). See EXP-047.md.
  { id: "exp047-structural-looks", experiment: "EXP-047", title: "凍った街、構造だけの解釈（試作）/ カメラと時刻は固定、変わるのは解釈（構造）だけ", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, performance: { loop: true, clouds: "off", looks: { structural: [
    { key: "porcelain", label: "磁器リフト Porcelain lift", line: "全棟が不透明に発光する", base: { color: 0x141c2c, emissive: 0xbfc9d9, emissiveIntensity: 0.75, opacity: 1 } },
    { key: "ghost", label: "ゴースト Ghost", line: "全棟が半透明で発光しない", base: { color: 0x5f7189, emissive: 0x000000, emissiveIntensity: 0, opacity: 0.7 } },
    { key: "mass", label: "暗い塊 Dark mass", line: "全棟が不透明な塊で発光しない", base: { color: 0x141c2c, emissive: 0x000000, emissiveIntensity: 0, opacity: 1 } },
    { key: "towers", label: "塔の灯り Tower light", line: "100m以上の塔だけが発光し、他は暗い塊", base: { color: 0x141c2c, emissive: 0x000000, emissiveIntensity: 0, opacity: 1 }, stratum: { thresholdM: 100, above: { color: 0x141c2c, emissive: 0xbfc9d9, emissiveIntensity: 0.75, opacity: 1 } } },
  ] }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2000, heading: 315, pitch: -48 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-042: the combination. One rule — inside the camera's
  // radius of 800 m, only the usage of the moment is lit
  // (EXP-035's travelling disc x EXP-036's rotation, both proven;
  // see EXP-042.md). The path/framing is EXP-035's verbatim (the
  // closed loop Ginza-east -> station -> palace edge). The
  // category ORDER is not EXP-036's: it was re-derived from the
  // measured disc x usage matrix on this path (EXP-042.md) so
  // every phase has substance in its own window and the transport
  // phase [12,16) holds Tokyo Station itself — the disc passes
  // over the station t=10..20 s, closest ~211 m at t=14 s, while
  // EXP-036's order would have run the transport phase at
  // [20,24), after the station had left the disc. Shown set is
  // EXP-036's six; the six omitted categories and buildings with
  // no usage record never light (the final caption names the
  // omission, EXP-036's pattern). Night, clouds off.
  { id: "exp042-radius-usage", experiment: "EXP-042", title: "半径の中の用途（試作）/ 半径800mの中で、その時刻の用途だけが灯る", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 }, performance: { loop: true, clouds: "off", radiusUsage: { radiusM: 800, categories: ["店舗等併用住宅", "業務施設", "共同住宅", "運輸倉庫施設", "商業施設", "住宅"], phaseSec: 4, flashSec: 0.45 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 1500, heading: 318, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7585, lat: 35.6878, distance: 1400, heading: 295, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  { id: "exp021-breath-core", experiment: "EXP-021", title: "BREATHING CITY（試作）/ 街は自分の時間で呼吸する", place: "tokyo", time: "sunset", mode: "growth", growthOrder: "center-out", cameraOverride: { lng: 139.7585, lat: 35.6858, distance: 2100, heading: 320, pitch: -52 }, performance: { loop: true, progressCurve: "tide", shots: [{ camera: { lng: 139.7585, lat: 35.6858, distance: 2100, heading: 320, pitch: -52 }, durationSec: 24, ease: "inout" }, { camera: { lng: 139.7585, lat: 35.6858, distance: 1300, heading: 285, pitch: -38 }, durationSec: 24, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  { id: "exp021-breath-nocloud", experiment: "EXP-021", title: "BREATHING CITY（雲なし診断）/ 街は自分の時間で呼吸する", place: "tokyo", time: "sunset", mode: "growth", growthOrder: "center-out", cameraOverride: { lng: 139.7585, lat: 35.6858, distance: 2100, heading: 320, pitch: -52 }, performance: { loop: true, progressCurve: "tide", clouds: "off", shots: [{ camera: { lng: 139.7585, lat: 35.6858, distance: 2100, heading: 320, pitch: -52 }, durationSec: 24, ease: "inout" }, { camera: { lng: 139.7585, lat: 35.6858, distance: 1300, heading: 285, pitch: -38 }, durationSec: 24, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  { id: "exp003-porcelain", experiment: "EXP-003", title: "MATERIAL TOKYO / 陶器", place: "tokyo", time: "sunset", mode: "material", group: "controlled", material: "porcelain", seed: 1, codeVersion: CODE_VERSION },
  { id: "exp003-gold", experiment: "EXP-003", title: "MATERIAL TOKYO / 黄金", place: "tokyo", time: "sunset", mode: "material", group: "controlled", material: "gold", performance: { shots: [{ camera: { distance: 360, pitch: -22, heading: 30 }, durationSec: 8, ease: "inout" }, { camera: { distance: 500, pitch: -32, heading: 55 }, durationSec: 8, ease: "inout" }, { camera: { distance: 660, pitch: -45, heading: 78 }, durationSec: 8, ease: "inout" }], loop: true }, seed: 1, codeVersion: CODE_VERSION },
  { id: "exp003-chrome", experiment: "EXP-003", title: "MATERIAL TOKYO / クローム", place: "tokyo", time: "sunset", mode: "material", group: "controlled", material: "chrome", seed: 1, codeVersion: CODE_VERSION },
  { id: "exp003-ice", experiment: "EXP-003", title: "MATERIAL TOKYO / 氷", place: "tokyo", time: "sunset", mode: "material", group: "controlled", material: "ice", seed: 1, codeVersion: CODE_VERSION },
  { id: "exp003-glass", experiment: "EXP-003", title: "MATERIAL TOKYO / ガラス", place: "tokyo", time: "sunset", mode: "material", group: "controlled", material: "glass", seed: 1, codeVersion: CODE_VERSION },
  { id: "exp003-crystal", experiment: "EXP-003", title: "MATERIAL TOKYO / 発光クリスタル", place: "tokyo", time: "sunset", mode: "material", group: "controlled", material: "crystal", seed: 1, codeVersion: CODE_VERSION },
  // EXP-003: Best Look lighting by material.
  { id: "exp003-best-porcelain", experiment: "EXP-003", title: "MATERIAL TOKYO [Best] / 陶器", place: "tokyo", time: "sunset", mode: "material", group: "best", material: "porcelain", seed: 1, codeVersion: CODE_VERSION },
  { id: "exp003-best-gold", experiment: "EXP-003", title: "MATERIAL TOKYO [Best] / 黄金", place: "tokyo", time: "sunset", mode: "material", group: "best", material: "gold", seed: 1, codeVersion: CODE_VERSION },
  { id: "exp003-best-chrome", experiment: "EXP-003", title: "MATERIAL TOKYO [Best] / クローム", place: "tokyo", time: "day", mode: "material", group: "best", material: "chrome", seed: 1, codeVersion: CODE_VERSION },
  { id: "exp003-best-ice", experiment: "EXP-003", title: "MATERIAL TOKYO [Best] / 氷", place: "tokyo", time: "day", mode: "material", group: "best", material: "ice", seed: 1, codeVersion: CODE_VERSION },
  { id: "exp003-best-glass", experiment: "EXP-003", title: "MATERIAL TOKYO [Best] / ガラス", place: "tokyo", time: "day", mode: "material", group: "best", material: "glass", seed: 1, codeVersion: CODE_VERSION },
  { id: "exp003-best-crystal", experiment: "EXP-003", title: "MATERIAL TOKYO [Best] / 発光クリスタル", place: "tokyo", time: "night", mode: "material", group: "best", material: "crystal", seed: 1, codeVersion: CODE_VERSION },
  // EXP-002: growth orders. Duration is fixed in the viewer (12s) so orders compare fairly.
  { id: "exp002-center-out", experiment: "EXP-002", title: "CITY GROWTH / 中心→外側", place: "tokyo", time: "sunset", mode: "growth", growthOrder: "center-out", performance: { shots: [{ camera: { distance: 400, pitch: -30, heading: 30 }, durationSec: 8, ease: "inout" }, { camera: { distance: 540, pitch: -42, heading: 55 }, durationSec: 8, ease: "inout" }, { camera: { distance: 680, pitch: -50, heading: 78 }, durationSec: 8, ease: "inout" }], loop: true }, seed: 42, codeVersion: CODE_VERSION },
  { id: "exp002-low-to-high", experiment: "EXP-002", title: "CITY GROWTH / 低→高", place: "tokyo", time: "sunset", mode: "growth", growthOrder: "low-to-high", seed: 42, codeVersion: CODE_VERSION },
  { id: "exp002-random", experiment: "EXP-002", title: "CITY GROWTH / ランダム", place: "tokyo", time: "sunset", mode: "growth", growthOrder: "random", seed: 42, codeVersion: CODE_VERSION },
  { id: "exp002-giants-last", experiment: "EXP-002", title: "CITY GROWTH / 巨大ビル最後", place: "tokyo", time: "sunset", mode: "growth", growthOrder: "giants-last", seed: 42, codeVersion: CODE_VERSION },
  // EXP-004: change only the camera with gold at sunset.
  { id: "exp004-standard", experiment: "EXP-004", title: "CAMERA / 標準", place: "tokyo", time: "sunset", mode: "material", material: "gold", group: "controlled", seed: 1, codeVersion: CODE_VERSION },
  { id: "exp004-low-angle", experiment: "EXP-004", title: "CAMERA / ローアングル", place: "tokyo", time: "sunset", mode: "material", material: "gold", group: "controlled", cameraOverride: { distance: 380, pitch: -18 }, seed: 1, codeVersion: CODE_VERSION },
  { id: "exp004-top-down", experiment: "EXP-004", title: "CAMERA / 真俯瞰", place: "tokyo", time: "sunset", mode: "material", material: "gold", group: "controlled", cameraOverride: { distance: 700, pitch: -85 }, seed: 1, codeVersion: CODE_VERSION },
  { id: "exp004-diorama", experiment: "EXP-004", title: "CAMERA / ジオラマ俯瞰", place: "tokyo", time: "sunset", mode: "material", material: "gold", group: "controlled", cameraOverride: { distance: 900, pitch: -55 }, seed: 1, codeVersion: CODE_VERSION },
  // EXP-001: LIFT-LITE. True geometric cutting is out of Navara's reach;
  // this isolates the building cluster in a dark void (no terrain/photo)
  // to test the floating-diorama composition. Recorded as LITE, not LIFT.
  { id: "exp001-lift-tokyo", experiment: "EXP-001", title: "CITY LIFT-LITE / 東京駅・浮遊ジオラマ", place: "tokyo", time: "night", mode: "lift", performance: { shots: [{ camera: { distance: 520, pitch: -38, heading: 30 }, durationSec: 8, ease: "inout" }, { camera: { distance: 620, pitch: -44, heading: 55 }, durationSec: 8, ease: "inout" }, { camera: { distance: 720, pitch: -48, heading: 78 }, durationSec: 8, ease: "inout" }], loop: true }, seed: 7, codeVersion: CODE_VERSION },
  { id: "exp001-lift-tocho", experiment: "EXP-001", title: "CITY LIFT-LITE / 都庁・浮遊ジオラマ", place: "tocho", time: "night", mode: "lift", seed: 7, codeVersion: CODE_VERSION },
  // EXP-044: the storeys terrain — the custom-mesh mechanism's
  // second quantity (planning-queue-20261202-2 M1; EXP-039's
  // sibling piece). One rule — a place's height is decided by
  // the sum of its real recorded storeys alone. The SAME 27,445
  // buildings in the SAME 1,173 H3 resolution-10 cells as
  // EXP-039 (src/storeysCells.ts); each prism's height is the
  // cell's storeys sum priced at ONE STANDARD FLOOR per storey
  // (the field's own median floor plate 85.2 m2 x median floor
  // height 3.578 m = 304.7 m3, measured from the census)
  // divided by the drawn hexagon's base area — the prism's
  // solid volume equals the cell's total standard-floor volume
  // (EXP-039's invariant, second quantity). Every floor counts
  // the same: priced at each building's own plate the sum
  // would be volume again. The measured geography is NOT
  // EXP-039's portrait (EXP-044.md): Spearman rho 0.53 over the
  // shared cells, top-20 cells disjoint, peaks 1,642 m apart —
  // volume spikes at Otemachi (219.6 m) where the storeys
  // terrain lies almost flat (2.1 m), and the storeys plateau
  // stands over the dense mid-rise districts (peak: Ginza
  // 1-chome, 411 storeys over 81 buildings). The storeys
  // terrain is a low-relief PLATEAU — median 3.1 m, max
  // 10.7 m, a 3.5x range (sums over ~23 buildings per cell
  // concentrate; recorded honestly — proportional, no log, no
  // cap, no exaggeration). Cells whose storeys coverage is
  // under 0.5 lie flat and dark (125 cells); 2,812 buildings
  // have no storeys record and are never counted; the field's
  // recorded total is 141,344 storeys. The buildings
  // themselves are not drawn. The loop flips on EXP-039's
  // clock (flat 0-5 s, rise 5-6.5 s, hold to 19 s, sink
  // 19-20.5 s; stage.ts's ridgeExtrudeAt). Framing: the wide
  // shot is EXP-039's adjusted wide VERBATIM (7,600 m / 315 /
  // -45, Tokyo Station target — all 14,076 field points
  // projection-verified in frame at the conservative FOV; its
  // role is geography: palace void west, plateau east/south,
  // Otemachi flat). The medium shot is recomputed for THIS
  // peak: close and low over the Ginza peak cell (500 m / 315
  // / -30, target = the peak cell itself — the peak prism
  // ~2.3% of screen height, ~117 standing cells in frame, the
  // station in frame for orientation). EXP-039's
  // station<->peak midpoint framing was rejected by projection
  // for this piece: the peak is south-east of the station, on
  // the camera's own side of the diagonal, and lands squashed
  // in the foreground (EXP-044.md). Grammar is wide -> medium
  // -> wide, and cameraOverride IS the wide shot so the loop
  // seam is static. Design, measurement and CHECK criteria:
  // EXP-044.md.
  { id: "exp044-storeys-terrain", experiment: "EXP-044", title: "階数合計の地形 / 高さは階数の合計だけが決める", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, performance: { loop: true, clouds: "off", voidGround: true, storeysRidge: { riseAtSec: 5, riseSec: 1.5, fallAtSec: 19, fallSec: 1.5 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.77082, lat: 35.67146, distance: 250, heading: 270, pitch: -12 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-050 『階の地図』: EXP-044's quantity in the channel
  // its verdict assigned it to — the FLAT map. No prism ever
  // rises (the mesh's extrusion stays pinned at 0); the same
  // 1,173 H3 cells of src/storeysCells.ts stand as tiles in
  // the void, and a tile's colour is decided only by the
  // class of its real storeys sum: thresholds are the
  // standing cells' [50 / 80 / 95 / 99] percentiles
  // (119 / 228 / 319 / 363 storeys; class counts
  // 524 / 314 / 157 / 42 / 11), shades the classes' discrete
  // porcelain steps (one hue family, value only). The loop
  // assembles the map from the densest floor-mass: darkness
  // for 2 s, then the classes reveal descending, one per
  // 3.6 s, accumulating, each entering class flashing
  // 0.45 s (stage.ts's storeysMapAt); the complete map holds
  // to the wrap. The inversion is the claim: the Ginza peak
  // cell (411 storeys) is the top class, while EXP-039's
  // volume peak (Otemachi, 81 storeys, 39th percentile)
  // sits in the BOTTOM class. Coverage-dark cells (125)
  // stay dark in every phase. Framing: the wide shot is
  // EXP-039's adjusted wide VERBATIM (geography: the whole
  // field, palace void west); the medium shot is centred on
  // the class>=3 cells' measured centroid (Kanda-Nihonbashi,
  // 139.7757 / 35.68504) at 1,800 m / 315 / -50 — 325
  // standing cells in frame at the conservative projection,
  // every class present, 25 of the 53 top-two-class cells.
  // Grammar is wide -> medium -> wide, and cameraOverride
  // IS the wide shot so the loop seam is static. Design,
  // measurement and CHECK criteria: EXP-050.md.
  { id: "exp050-storeys-map", experiment: "EXP-050", title: "階の地図 / 色は階数の合計のクラスだけが決める", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, performance: { loop: true, clouds: "off", voidGround: true, storeysMap: { classCount: 5, thresholds: [119, 228, 319, 363], shades: [0.282, 0.435, 0.598, 0.773, 0.959], startSec: 2, stepSec: 3.6, flashSec: 0.45 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7757, lat: 35.68504, distance: 1800, heading: 315, pitch: -50 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-055 『新宿の階の地図』 (queue-4 P2): EXP-050's flat
  // class map transferred to the Shinjuku field — the same
  // rule (a tile's colour is decided only by the class of its
  // real storeys sum; no prism ever rises), the same clock,
  // a different city. The porcelain shade ladder is this
  // field's own since session 2 (EXP-055.md): designed in
  // DISPLAYED relative luminance under the B1 chain (night
  // exposure 2.125 + ACES), because EXP-050's ladder, read
  // through that chain, compresses to steps of 0.03-0.12 at
  // the bright end and read as ~3 states in CHECK 1. The
  // transfer
  // was gated on measured difference (queue-4 P2, all bars
  // passed): storeys coverage 0.9031, Spearman rho(storeys,
  // volume) = 0.392, top-20 overlap 0. The field is the 399
  // H3 resolution-10 cells within 2,000 m of the Tocho anchor
  // (src/shinjukuStoreysCells.ts; 13,417 buildings, 48,991
  // recorded storeys, 380 standing / 19 coverage-dark cells).
  // Thresholds are THIS field's own [50 / 80 / 95 / 99]
  // percentiles (124 / 204 / 271 / 319; class counts
  // 188 / 114 / 59 / 15 / 4). The inversion is the claim,
  // mirrored: the storeys peak (Hyakunincho 2-chome, 345
  // storeys) is the top class in the north-east, while the
  // volume peak (Nishi-Shinjuku 2-chome, 220.9 m of volume
  // height, only 105 storeys) sits in the BOTTOM class beside
  // the anchor — of the 19 top-two-class cells, 18 are east
  // of the anchor meridian. Framing is north-up (heading 0)
  // so the east-west inversion reads directly: the wide
  // (anchor target, 5,150 m / 0 / -45 since session 2 —
  // tightened from 5,600 m to the calibrated discipline's
  // edge; cameraOverride = the
  // wide so the seam is static) holds the whole field at
  // worst |f_cal| = 0.788 under the calibrated projector
  // (projCal, K = 1.25 — EXP-054); the medium is centred on
  // the class>=3 cells' measured centroid (139.70204 /
  // 35.69529) at 2,000 m / 0 / -50 — 16 of the 19 top-two-
  // class cells in frame, all four top-class cells, the peak
  // at (-0.22, +0.68) with its ring inside 0.74. Grammar is
  // wide -> medium -> wide. Design, gate and CHECK criteria:
  // EXP-055.md.
  { id: "exp055-shinjuku-storeys", experiment: "EXP-055", title: "新宿の階の地図 / 色は階数の合計のクラスだけが決める", place: "tocho", time: "night", mode: "standard", cameraOverride: { lng: 139.6917, lat: 35.6896, distance: 5150, heading: 0, pitch: -45 }, performance: { loop: true, clouds: "off", voidGround: true, storeysMap: { classCount: 5, thresholds: [124, 204, 271, 319], shades: [0.075, 0.151, 0.253, 0.439, 0.941], startSec: 2, stepSec: 3.6, flashSec: 0.45, field: "shinjuku" }, shots: [{ camera: { lng: 139.6917, lat: 35.6896, distance: 5150, heading: 0, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.70204, lat: 35.69529, distance: 2000, heading: 0, pitch: -50 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.6917, lat: 35.6896, distance: 5150, heading: 0, pitch: -45 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-056 『一番高い棟の地図』 (queue-4 P4): EXP-050's flat
  // class map with the quantity changed — a tile's colour is
  // decided only by the class of the SINGLE TALLEST BUILDING
  // standing in its cell (per-cell MAX of the recorded
  // measuredHeight; NOT a sum). Same field, same cells
  // (src/tallestCells.ts — geometry verbatim from
  // src/storeysCells.ts), same clock, same shaders; the
  // transfer was gated on measured difference (queue-4 P4,
  // all bars passed): 45 cells at >=150 m with a contiguous
  // 19-cell Marunouchi-Otemachi district, top-20 overlap 9
  // against the volume portrait and 0 against the storeys
  // portrait. Thresholds are the defined-max population's
  // [50 / 80 / 95 / 99] percentiles (45.4 / 67.9 / 141.3 /
  // 199.4 m; class counts 576 / 346 / 173 / 46 / 12 over the
  // 1,153 cells with a defined max; the 20 cells where no
  // building carries a height at all stay dark in every
  // phase). The emblem is the claim: the field's tallest
  // building (235.2 m, just south of Tokyo Station) stands
  // in a cell ranked 773rd by volume and 1,008th by storeys
  // — invisible in both accumulation portraits; its own
  // storeys sum is 9. The shade ladder is the form's
  // displayed-luminance ladder (EXP-055 session 2's design,
  // adopted unchanged — same shader, same night preset:
  // displayed 0.20 / 0.42 / 0.60 / 0.76 / 0.90, steps
  // 0.22 / 0.18 / 0.16 / 0.14 under the B1 chain). Framing:
  // EXP-050's grammar (wide -> medium -> wide, target /
  // heading / pitch verbatim), but the wide is pulled back
  // to 10,000 m — EXP-050's verbatim 7,600 m wide breaks the
  // calibrated discipline for the full cell set under
  // projCal (worst |f_cal| = 1.126, the south-east rim);
  // 10,000 m holds every centre + ring vertex at worst
  // 0.786 <= 0.8, with the 235.2 m peak cell at frame centre
  // (-0.02, -0.06). The medium is centred on the class>=3
  // cells' measured centroid (139.76717 / 35.68049 — the
  // station district itself) at EXP-050's 1,800 m / 315 /
  // -50: 200 standing cells in frame, every class present,
  // 36 of the 58 top-two-class cells. Design, gate and
  // CHECK criteria: EXP-056.md.
  { id: "exp056-tallest-map", experiment: "EXP-056", title: "一番高い棟の地図 / 色はそのセルでいちばん高い棟1棟の高さのクラスだけが決める", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 10000, heading: 315, pitch: -45 }, performance: { loop: true, clouds: "off", voidGround: true, storeysMap: { classCount: 5, thresholds: [45.4, 67.9, 141.3, 199.4], shades: [0.075, 0.151, 0.253, 0.439, 0.941], startSec: 2, stepSec: 3.6, flashSec: 0.45, field: "tallest" }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 10000, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.76717, lat: 35.68049, distance: 1800, heading: 315, pitch: -50 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 10000, heading: 315, pitch: -45 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-062 『新宿の一番高い棟の地図』 (queue-5 W3): EXP-056's
  // flat class map — a tile's colour decided only by the class
  // of the SINGLE TALLEST BUILDING in its cell (per-cell MAX of
  // the recorded measuredHeight; NOT a sum) — transferred to
  // EXP-055's Shinjuku field (src/shinjukuTallestCells.ts —
  // geometry verbatim from src/shinjukuStoreysCells.ts, the
  // same 399 cells). Same clock, same shaders, the form's
  // displayed-luminance ladder unchanged. The transfer was
  // gated on measured difference (queue-5 W3, all bars
  // passed): height coverage 0.9173, 17 cells at >=150 m with
  // a largest contiguous cluster of 6, top-20 overlap 0
  // against EXP-055's storeys portrait. Thresholds are this
  // field-and-quantity's own [50 / 80 / 95 / 99] percentiles
  // (38.2 / 51.6 / 142.3 / 193.8 m; class counts 199 / 119 /
  // 61 / 16 / 4 over all 399 cells — EXP-056's dark rule, "no
  // height record at all", never fires here: every cell has a
  // defined max, so there are no dark cells). The emblem is
  // the claim, verified by name in the gate: the field's
  // tallest building is the Tokyo Metropolitan Government
  // Building No. 1 itself, in the cell at the anchor's feet —
  // census-measured 226 m, and the captions use the measured
  // value, never the nominal 243 m. The portrait inverts
  // EXP-055's on the same field: the storeys peak cell
  // (Hyakunincho, 345 storeys) carries a tallest building of
  // only 37.5 m and sits in the BOTTOM class here, while the
  // top class (4 cells) is all Nishi-Shinjuku. The recorded
  // risk is concentration: 15 of the 17 >=150 m cells are in
  // Nishi-Shinjuku — the deciding CHECK item is whether the
  // east still reads in its lower classes (its body is
  // classes 1-2, its one class-3 spire is Kabukicho at
  // 189.8 m) or the map shrinks to one lit district.
  // Framing: EXP-055's grammar (wide -> medium -> wide,
  // north-up) with its wide verbatim (anchor target, 5,150 m /
  // 0 / -45, worst |f_cal| = 0.788 over centres + ring
  // vertices under projCal, K = 1.25; cameraOverride = the
  // wide so the seam is static) — the Tocho cell sits at
  // (-0.01, +0.02), frame centre. The medium is centred on
  // the class>=3 cells' measured centroid (139.69227 /
  // 35.69238 — the spire district itself) at 2,200 m / 0 /
  // -50: 267 cells in frame, every class present, all 20
  // top-two-class cells, the Tocho cell at (-0.07, -0.30).
  // Design, gate and CHECK criteria: EXP-062.md.
  { id: "exp062-shinjuku-tallest", experiment: "EXP-062", title: "新宿の一番高い棟の地図 / 色はそのセルでいちばん高い棟1棟の高さのクラスだけが決める", place: "tocho", time: "night", mode: "standard", cameraOverride: { lng: 139.6917, lat: 35.6896, distance: 5150, heading: 0, pitch: -45 }, performance: { loop: true, clouds: "off", voidGround: true, storeysMap: { classCount: 5, thresholds: [38.2, 51.6, 142.3, 193.8], shades: [0.075, 0.151, 0.253, 0.439, 0.941], startSec: 2, stepSec: 3.6, flashSec: 0.45, field: "shinjuku-tallest" }, shots: [{ camera: { lng: 139.6917, lat: 35.6896, distance: 5150, heading: 0, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.69227, lat: 35.69238, distance: 2200, heading: 0, pitch: -50 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.6917, lat: 35.6896, distance: 5150, heading: 0, pitch: -45 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-051 『用途の稜線』: EXP-036 x EXP-039 — the hexagonal
  // ridge morphs through usages. Same ground, different cities:
  // each 6 s beat, every cell's prism height is that cell's
  // total real volume OF ONE USAGE ONLY (業務施設 -> 共同住宅
  // -> 商業施設 -> 運輸倉庫施設； src/usageCells.ts, the same
  // 1,173 cells and the same TOTAL-coverage dark rule as
  // EXP-039). Beat form is the flip clock's shape per beat:
  // flat map shaded by the incoming usage's values (1.5 s) ->
  // rise (1.2 s) -> hold (2.5 s) -> sink (0.8 s); the usage
  // index switches exactly when the extrusion returns to 0,
  // so transitions are residue-free by construction (no
  // height crossfade — EXP-030's looks precedent is for
  // materials, and a blended height would be a volume no
  // usage ever measured). Drawn peaks: offices 219.6 m at
  // Otemachi, apartments 108.1 m at Kachidoki, commercial
  // 190.1 m at Yurakucho, transport 48.2 m on the Tokyo
  // Station block (the usage's raw 84.8 m peak cell is
  // coverage-dark — EXP-051.md). Framing: the wide shot is
  // EXP-039's adjusted wide VERBATIM and holds all four drawn
  // peaks (calibrated pinhole, vertical FOV 45 / aspect 1.6:
  // office top +0.10/+0.14, apartment top -0.40/-0.60,
  // commercial top -0.23/+0.02, transport top -0.00/+0.00);
  // the medium is centred on the measured midpoint of the
  // two tallest peaks (Otemachi <-> Yurakucho, 139.76330 /
  // 35.68020) at 2,400 m / 315 / -48 and holds three of the
  // four (office top +0.52/+0.34, commercial top -0.60/-0.07,
  // transport top +0.22/-0.13 — every margin <= 0.60, the
  // EXP-049 lesson); the Kachidoki apartment peak reads in
  // the wide only. Grammar is wide -> medium -> wide, and
  // cameraOverride IS the wide shot so the loop seam is
  // static. Design, gate measurement and CHECK criteria:
  // EXP-051.md.
  { id: "exp051-usage-ridge", experiment: "EXP-051", title: "用途の稜線 / 高さは用途ごとの体積だけが決める", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.76742, lat: 35.68416, distance: 1700, heading: 315, pitch: -48 }, performance: { loop: true, clouds: "off", voidGround: true, usageRidge: { usageCount: 4, beatSec: 6, flatSec: 1.5, riseSec: 1.2, sinkSec: 0.8 }, shots: [{ camera: { lng: 139.76742, lat: 35.68416, distance: 1700, heading: 315, pitch: -48 }, durationSec: 1.5, ease: "inout" }, { camera: { lng: 139.76742, lat: 35.68416, distance: 1700, heading: 315, pitch: -48 }, durationSec: 4.5, ease: "out" }, { camera: { lng: 139.7708, lat: 35.6586, distance: 1200, heading: 315, pitch: -48 }, durationSec: 1.5, ease: "inout" }, { camera: { lng: 139.7708, lat: 35.6586, distance: 1200, heading: 315, pitch: -48 }, durationSec: 4.5, ease: "out" }, { camera: { lng: 139.7605, lat: 35.6748, distance: 1700, heading: 315, pitch: -48 }, durationSec: 1.5, ease: "inout" }, { camera: { lng: 139.7605, lat: 35.6748, distance: 1700, heading: 315, pitch: -48 }, durationSec: 4.5, ease: "out" }, { camera: { lng: 139.7681, lat: 35.68194, distance: 800, heading: 315, pitch: -48 }, durationSec: 1.5, ease: "inout" }, { camera: { lng: 139.7681, lat: 35.68194, distance: 800, heading: 315, pitch: -48 }, durationSec: 4.5, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-052: the radius-gated ridge. Session 2 framing
  // (EXP-052.md): the VISIBLE camera is parked on EXP-039's
  // adjusted wide VERBATIM (Tokyo Station target, 7,600 m /
  // 315 / -45 — cameraOverride and all three shots the same
  // keyframe, so the picture never moves and the loop seam is
  // static; the whole 1,173-cell field is in frame at the
  // conservative FOV, max |fx| 0.50 / |fy| 0.90). The GATE
  // ROUTE travels independently (radiusRidge.gateRoute,
  // stage.ts's gateCameraAt): a closed loop of three 8 s
  // shots (the EXP-035 form), designed from the ground point
  // up — start is the A keyframe, EXP-035's A verbatim
  // (ground point over the dense Tsukiji / Ginza-east small
  // plots); shot 1 travels to the B keyframe whose ground
  // point (139.7527, 35.6837) is the measured emptiest disc
  // centre over the Imperial Palace (4 full-height cells,
  // height sum 1 m — the ridge collapses); shot 2 travels
  // to the C keyframe whose ground point (139.7724, 35.6833)
  // sits 600 m south-east of the Otemachi peak cell, so the
  // peak stands at gate factor 1.0 as the disc arrives over
  // Marunouchi (in the wide it reads at fx +0.10 / fy +0.14,
  // just right-up of centre); shot 3 returns to A. Session 1
  // coupled the gate to a route-following visible camera —
  // CHECK 1 showed the field sliding to a thin strip at the
  // frame's edge in segments B/C, and the widened-camera
  // alternative fails by measurement (EXP-052.md), so the
  // disc now migrates across one stable map. The viewer
  // places the mesh at the place target (the aggregation
  // anchor) explicitly, as for every ridge recipe.
  { id: "exp052-radius-ridge", experiment: "EXP-052", title: "半径の稜線 / 稜線は歩く点の周り800mの中だけ立つ", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, performance: { loop: true, clouds: "off", voidGround: true, radiusRidge: { radiusM: 800, bandM: 100, gateRoute: { start: { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 }, shots: [{ camera: { lng: 139.74518, lat: 35.68986, distance: 1500, heading: 315, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.76489, lat: 35.68945, distance: 1500, heading: 315, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 }, durationSec: 8, ease: "inout" }] } }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-058: the calendar ridge (queue-4 P6, see EXP-058.md).
  // One rule: その日のスカイツリーのライティングが、立つ
  // 体積クラスを決める — the SAME verified October 2026
  // Skytree calendar EXP-040 baked (src/lightingCalendar.ts,
  // 粋 10 / 雅 8 / 幟 9 / 特別 4) drives EXP-039's prism
  // field by EXP-041's volume classes: on a 粋 day all five
  // classes stand (1,023 cells, 217,870,794 m3), on a 雅 day
  // the top class alone stands (25 cells, 33,484,662 m3 —
  // the director's re-cut: EXP-041's upper band of classes
  // 4+5 would still stand 522 cells carrying 80.3% of the
  // volume, a ratio of only 1.246x against the queue's
  // pre-registered 2x bar; the top class alone passes at
  // 6.51x), and on 幟 / special days nothing stands — the
  // ridge is gone and the shaded flat map remains. The day
  // clock is EXP-040's own (calendarDayAt, 31 hard day cuts
  // over the 24 s loop); at each boundary the standing set
  // re-composes over the day's first 0.35 s (per-class
  // factors, stage.ts's calendarRidgeFactorsAt). Classes are
  // computed from the cells' real volume sums by the
  // volumeClassOf rule on volThresholds (EXP-041's landmarks,
  // verbatim); heights stay each cell's real prism height.
  // Coverage-dark cells never stand on any day. Framing is
  // the ridge form's grammar (wide -> medium -> wide): the
  // medium is EXP-039's verbatim (the Otemachi midpoint,
  // 1,700 m / 315 / -48); the wide keeps EXP-039's target /
  // heading / pitch but is pulled back to 10,000 m — the
  // verbatim 7,600 m breaks the calibrated discipline
  // (projCal, K = 1.25) for the full cell set on this field
  // (worst 1.126, EXP-056's registered measurement), and at
  // 10,000 m the worst is 0.786 <= 0.8 (EXP-058.md).
  // cameraOverride IS the wide, so the loop seam is static.
  { id: "exp058-calendar-ridge", experiment: "EXP-058", title: "暦の稜線 / 立つクラスはその日のスカイツリーのライティングが決める", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 8600, heading: 315, pitch: -33 }, performance: { loop: true, clouds: "off", voidGround: true, calendarRidge: { dayCount: 31, transitionSec: 0.35, volThresholds: [1535.46, 15785.67, 159963.93, 937121.72] }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 8600, heading: 315, pitch: -33 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.76742, lat: 35.68416, distance: 1700, heading: 315, pitch: -48 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 8600, heading: 315, pitch: -33 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-059 『重なる円盤』 (queue 4 P5): the radius gate's
  // intersection. EXP-039's prism field stands only inside
  // the overlap (the lens) of two 800 m discs carried by two
  // walkers on the EXP-052 route system. The pairing is P1b,
  // the route-measurement gate's passing design (EXP-059.md):
  // both walkers phased at C (Marunouchi) — walker 1 runs
  // C -> A -> B -> C, walker 2 the counter-rotation
  // C -> B -> A -> C (each route: start = the C keyframe,
  // three 8 s inout shots over the EXP-052 keyframes A/B/C
  // verbatim) — so the walkers coincide at C at the seam,
  // separate, cross once mid-loop on the A-B leg (the
  // Yurakucho side), and re-converge on C. The gate measured
  // the lens's life on this pairing: 83 full cells at the
  // opening coincidence including the field's 219.6 m peak at
  // factor 1.0, a maximum of 85 full cells at t ~= 11.98 s
  // (tallest lens cell 137.8 m), and two empty stretches of
  // 6.84 s (13.68 s of the 24 s loop) — the lens is born and
  // dies twice per loop. The A-phased pairing (P1) failed
  // bar (1) on a technicality (its count-maximum moment holds
  // no >= 100 m cell; the tall lens exists only in a joint
  // window) — the phase is load-bearing, EXP-059.md. The
  // gate factor is the MINIMUM of the two walkers' factors
  // (stage.ts's lensGateFactorAt; the desc's vertex shader
  // evaluates the same law per cell from two centre
  // uniforms). Outside the lens the map itself is dimmed to
  // near the dark mass: the field exists only where the two
  // walkers' worlds overlap (EXP-052's outside = flat map
  // shading does NOT carry over — the death must read as a
  // death, EXP-059.md). The visible camera is EXP-052
  // session 2's parked wide VERBATIM (EXP-039's wide:
  // cameraOverride and all three shots the same keyframe),
  // the established watch position for this route system.
  { id: "exp059-lens", experiment: "EXP-059", title: "重なる円盤 / 柱は2つの歩く点の周り800mが重なる所だけ立つ", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, performance: { loop: true, clouds: "off", voidGround: true, lensRidge: { radiusM: 800, bandM: 100, gateRoutes: [{ start: { lng: 139.76489, lat: 35.68945, distance: 1500, heading: 315, pitch: -50 }, shots: [{ camera: { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.74518, lat: 35.68986, distance: 1500, heading: 315, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.76489, lat: 35.68945, distance: 1500, heading: 315, pitch: -50 }, durationSec: 8, ease: "inout" }] }, { start: { lng: 139.76489, lat: 35.68945, distance: 1500, heading: 315, pitch: -50 }, shots: [{ camera: { lng: 139.74518, lat: 35.68986, distance: 1500, heading: 315, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.76489, lat: 35.68945, distance: 1500, heading: 315, pitch: -50 }, durationSec: 8, ease: "inout" }] }] }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-063 『円盤の縁』 (queue 5 W5): the rim of the
  // travelling disc, in the BUILDING form. EXP-052 answered
  // the disc's outline in the mesh form (the standing prisms
  // ARE the disc's mark); in the building-form radius pieces
  // (EXP-035 『灯りの半径』 / EXP-042 『半径の中の用途』) the
  // boundary exists only as a rule to infer — the radius is
  // never a place on screen. Here ONLY the buildings standing
  // in the 700-900 m annulus around the walking point light
  // (stage.ts's withinBand): the rim itself, drawn by whatever
  // real buildings happen to stand on it. The point travels
  // EXP-052's gate route VERBATIM (rimCenter equals exp052's
  // rrCenter at every t), watched from EXP-052 session 2's
  // parked wide VERBATIM (EXP-039's wide: cameraOverride and
  // all three shots the same keyframe) — the framing that
  // keeps the whole ring in frame; EXP-042's own framing
  // (the camera riding the point at 1,500 m) cannot contain
  // a ring centred on the camera's own ground point. The
  // band-measurement gate passed both bars by wide margins
  // (EXP-063.md): band buildings at the anchors A 1,998 /
  // B 145 / C 1,889 (bar 30), the band never empty anywhere
  // on the route (minimum 133 buildings, t = 7.05). At C the
  // rim is a near-complete ring (97% azimuth coverage); at A
  // one connected arc (83%); at B the rim crosses the
  // Imperial Palace void and BREAKS — 145 buildings on the
  // city side only, the largest connected run 8 of 37 band
  // cells — and the captions say so: the break is the
  // terrain's own record, not hidden. Registered under
  // projCal (K = 1.25): centres A (-0.05, -0.56) /
  // B (-0.16, +0.28) / C (+0.13, -0.05); the ring's geometric
  // extremes at B and C sit inside |f| <= 0.48 / 0.36, while
  // at A the ring's south-eastern extreme over the bay (no
  // buildings stand there) reaches fy -0.96 and the southern
  // arc's real buildings reach fy -0.93 — inside the frame,
  // along its bottom edge (EXP-063.md registers both).
  { id: "exp063-rim", experiment: "EXP-063", title: "円盤の縁 / 縁の帯に入った棟だけが、縁として灯る", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, performance: { loop: true, clouds: "off", rimBand: { innerM: 700, outerM: 900, flashSec: 0.45, gateRoute: { start: { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 }, shots: [{ camera: { lng: 139.74518, lat: 35.68986, distance: 1500, heading: 315, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.76489, lat: 35.68945, distance: 1500, heading: 315, pitch: -50 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7725, lat: 35.6762, distance: 1500, heading: 322, pitch: -50 }, durationSec: 8, ease: "inout" }] } }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 7600, heading: 315, pitch: -45 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-066 『視線の帯』 (queue 6 draw 2, theme R3): the gaze
  // band on the Skytree's real LED skin — the first piece on a
  // field with no viewer tileset, and the first point desc.
  // 9,000 points sampled area-uniformly from the tower's real
  // LOD3 mesh (src/skytreePoints.ts — EXP-064's filter spec:
  // the foot complex is excluded, so no point ever lights
  // Solamachi; heights are geometry only, the attribute's
  // 355.5 m is false and unused) stand over the Sumida photo
  // ground, and a band of light climbs the measured heights
  // (stage.ts's gazeBandAt): only the points inside the band
  // (110 m thick, 25 m feather) light, so the lit slice is
  // the tower's true cross-section at that height, rising
  // from the triangular lattice foot (first points at
  // 23.6 m) through both deck rings to the 634.9 m top.
  // Session 2 (CHECK 1's prescription — session 1's 2,600-
  // 3,400 m wides left the lit band a ~20 px white pillar):
  // the band now moves for 19.6 s of the 24 s loop, PAUSES
  // 1.2 s at each observation deck (350 / 450 m), and the
  // held dark is the remaining 2.0 s; and the framing came
  // in close under projCal (K = 1.25), the tower's priority
  // points (base centre, top) targeted at the top fy
  // 0.75-0.85: principal 2,450 m / pitch -6 (top fy +0.80,
  // eye at 256 m), west 2,350 m / -4 (top fy +0.83, eye
  // 164 m), north-east 2,550 m / -8 (top fy +0.77, eye
  // 355 m) — the eyes sit BELOW the decks looking up the
  // shaft (session 1's eyes were at 800-1,160 m, above the
  // antenna, looking down). The target is the tower in
  // every shot, so the tower stays at fx = 0 across the
  // cuts. EXP-066.md registers the table; the tests resample
  // the shipped stageFrame over the whole loop.
  { id: "exp066-skytree-band", experiment: "EXP-066", title: "視線の帯 / 光の帯は実測の高さを登り、帯の中の点だけが灯る", place: "sumida", time: "night", mode: "standard", cameraOverride: { lng: 139.810709, lat: 35.7100375, distance: 2450, heading: 335, pitch: -6 }, performance: { loop: true, clouds: "off", skytreeBand: { cycleSec: 24, climbSec: 19.6, bandHalfM: 55, featherM: 25, bottomM: 23.558, topM: 634.884, decksM: [350, 450], dwellSec: 1.2 }, shots: [{ camera: { lng: 139.810709, lat: 35.7100375, distance: 2450, heading: 335, pitch: -6 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.810709, lat: 35.7100375, distance: 2350, heading: 275, pitch: -4 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.810709, lat: 35.7100375, distance: 2550, heading: 30, pitch: -8 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  { id: "exp070-skytree-band-track", experiment: "EXP-070", title: "視線の帯・追従 / 光の帯は実測の高さを登り、カメラは帯と共に登る", place: "sumida", time: "night", mode: "standard", cameraOverride: { lng: 139.810709, lat: 35.7100375, distance: 2450, heading: 335, pitch: -6 }, performance: { loop: true, clouds: "off", skytreeBand: { cycleSec: 34, climbSec: 29.6, bandHalfM: 55, featherM: 25, bottomM: 23.558, topM: 634.884, decksM: [350, 450], dwellSec: 1.2, peak: 0.7, sizeM: 2.6, floor: 0.12, residueSizeM: 5.0, trackCamera: { horizM: 230, pitchDeg: 12, minCamAltM: 10, heading: 335, blendSec: 1.2, context: { distance: 2450, heading: 335, pitch: -6 } } }, shots: [{ camera: { lng: 139.810709, lat: 35.7100375, distance: 2450, heading: 335, pitch: -6 }, durationSec: 17, ease: "inout" }, { camera: { lng: 139.810709, lat: 35.7100375, distance: 2450, heading: 335, pitch: -6 }, durationSec: 17, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  { id: "exp074-breath-gradient", experiment: "EXP-074", title: "呼吸する街・勾配 / 高さは滞在人口だけが決める — 色は昼夜比の級", place: "tokyo", time: "shadowpm", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 10000, heading: 0, pitch: -22 }, performance: { loop: true, clouds: "off", breathMesh: { cycleSec: 24, dayHoldSec: 6, sinkSec: 6, nightHoldSec: 6, riseSec: 6, heightScale: 0.002, thresholds: [2, 3, 4], shades: [0.779, 0.347, 0.19, 0.115] }, shots: [{ camera: { lng: 139.76875, lat: 35.68333, distance: 10000, heading: 0, pitch: -22 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.775, lat: 35.6792, distance: 5600, heading: 0, pitch: -22 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.76875, lat: 35.68333, distance: 10000, heading: 0, pitch: -22 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  { id: "exp072-spike-line", experiment: "EXP-072", title: "走る線（スパイク）/ 線だけが光る — 提示の判定用、作品ではない", place: "loop", time: "night", mode: "standard", cameraOverride: { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38 }, performance: { loop: true, clouds: "off", yamanoteLine: { heightM: 60, widthM: 45, speedMps: 500, spacingM: 4307, sigmaM: 260, base: 0.62, pulse: 1.5, chuo: false, ringLengthM: 34457, tint: [0.502, 0.761, 0.255] }, shots: [{ camera: { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  { id: "exp072-running-line", experiment: "EXP-072", title: "走る線 / 線だけが光る — パルスは実路線を実方向に走る", place: "loop", time: "night", mode: "standard", cameraOverride: { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38 }, performance: { loop: true, clouds: "off", yamanoteLine: { heightM: 45, widthM: 45, speedMps: 500, spacingM: 4307, sigmaM: 260, base: 1, pulse: 1.4, chuo: true, ringLengthM: 34457, tint: [0.023, 0.354, 0] }, shots: [{ camera: { lng: 139.7357017, lat: 35.6835967, distance: 17500, heading: 315, pitch: -38 }, durationSec: 10, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 5200, heading: 305, pitch: -42 }, durationSec: 10, ease: "inout" }, { camera: { lng: 139.7005, lat: 35.6938, distance: 5600, heading: 125, pitch: -40 }, durationSec: 10, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  { id: "exp073-edit-sparks", experiment: "EXP-073", title: "編集の火花 / 光るのは、地図が書き換えられた場所だけ", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 9500, heading: 315, pitch: -45 }, performance: { loop: true, clouds: "off", editSparks: { loopSec: 30, tauSec: 0.6, heightM: 60, sizeM: 45, peak: 1.5, tint: [1.2, 0.22, 0], startISO: "2025-12-01", viewNearM: 3400, viewFarM: 9500, closePeak: 1.25 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 9500, heading: 315, pitch: -45 }, durationSec: 10, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 3400, heading: 315, pitch: -48 }, durationSec: 10, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 9500, heading: 315, pitch: -45 }, durationSec: 10, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-075 『器と住人』: the flat class map on the field's REAL
  // 町丁目 polygons (src/townAreas.ts — the gate census: 262
  // towns, 173 ranked), the tilesets drawn so every town lies
  // under its own buildings. Class = building volume per
  // resident under [400, 2000, 10000, 50000] m3/person (a
  // zero-population town's ratio is unbounded — the top class);
  // shades solved in displayed terms through B1's chain C for
  // shadowpm at pitch -40 (targets x0.70 from 0.600; class 0,
  // the inhabited pole, is the brightest — the colour is
  // decided by how many people live there). Assembly is the
  // family's clock (start 2 s, 3.6 s per class, descending):
  // the hollow core arrives first, the inhabited ring last, on
  // the island close shot it describes. Framing under projCal
  // (K = 1.25): wide 10,500 m / -40 holds every ranked town
  // (worst |f_cal| = 0.634; the full drawn set, rim polygons
  // included, 0.785); the core close (2,400 m on 丸の内1丁目)
  // holds the 丸の内1丁目+大手町1丁目 pair at 0.650; the island
  // close (2,800 m on 佃2丁目) holds 佃2丁目+月島3丁目 at
  // 0.747. EXP-075.md registers the design; the tests recompute
  // the margins from the baked polygons.
  { id: "exp075-vessel-residents", experiment: "EXP-075", title: "器と住人 / 色は1人あたりの建物量の級だけが決める", place: "tokyo", time: "shadowpm", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 10500, heading: 0, pitch: -40 }, performance: { loop: true, clouds: "off", townMap: { classCount: 5, thresholds: [400, 2000, 10000, 50000], shades: [0.779, 0.296, 0.148, 0.084, 0.052], startSec: 2, stepSec: 3.6, flashSec: 0.45 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 10500, heading: 0, pitch: -40 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.76696, lat: 35.68148, distance: 2400, heading: 0, pitch: -40 }, durationSec: 8, ease: "out" }, { camera: { lng: 139.78575, lat: 35.66779, distance: 2800, heading: 0, pitch: -40 }, durationSec: 8, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-077 『濠と線路』: the EXP-076 gate's re-specified seed —
  // a portrait of the two barriers (the palace moats, Tokyo
  // Station's rail mass) as 11 real walk routes (Whereabouts,
  // the gate's cache) drawn as luminous ribbons at 75 m over
  // the night fabric, each with its straight-line ghost at the
  // same height. The height clears the corridor the bake
  // measured (exp032 census: max building within 25 m of any
  // hero polyline = 67 m, beside the Kyobashi route; 8 m of
  // margin). Staging (stage.ts's bendGroupAt, 30 s loop):
  // groups assemble in the wide (palace -> north -> south),
  // then the palace act, then the station act. Framing under
  // projCal (K = 1.25), computed over the raw geometries:
  // wide 5,800 m / -52 holds ALL routes (worst 0.391, 0.760);
  // the palace close (4,600 m) holds group 0 incl. its station
  // tails (0.461, 0.681); the station close (3,400 m) holds
  // groups 1+2 (0.234, 0.619). EXP-077.md registers the design;
  // the tests recompute the margins from the baked routes.
  { id: "exp077-bend-routes", experiment: "EXP-077", title: "濠と線路 / 曲がるのは直線のほう — 実経路とその幽霊", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.7570, lat: 35.6824, distance: 5800, heading: 320, pitch: -52 }, performance: { loop: true, clouds: "off", bendRoutes: { heightM: 75, widthM: 25, routeBase: 1, ghostBase: 0.2, taperM: 300, tint: [1.0, 0.227, 0], loopSec: 30, routeCount: 11 }, shots: [{ camera: { lng: 139.7570, lat: 35.6824, distance: 5800, heading: 320, pitch: -52 }, durationSec: 10, ease: "inout" }, { camera: { lng: 139.7545, lat: 35.6852, distance: 4600, heading: 300, pitch: -46 }, durationSec: 10, ease: "inout" }, { camera: { lng: 139.7662, lat: 35.6802, distance: 3400, heading: 325, pitch: -44 }, durationSec: 10, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-078: the EXP-075 re-draw. Staging per the prescription:
  // the wide top-down shot (10,500 m, pitch -40 — EXP-075's own
  // wide) runs 24 s of the 30 s loop, so the assembly (2 s +
  // 3.6 s x 5, hold from 20 s) AND the completed hold play in
  // the wide; the two closes (EXP-075's core / island framings)
  // follow the hold at 3 s each. Framing under projCal K = 1.25
  // with mesa tops at their class heights: the wide holds the
  // ranked field's tops (worst ~0.64) and the full drawn set
  // (~0.79); EXP-078.md registers the design and the tests
  // recompute the margins from the baked towns.
  { id: "exp078-vessel-residents-relief", experiment: "EXP-078", title: "器と住人・再抽選 / 台地の高さは1人あたりの建物量の級だけが決める", place: "tokyo", time: "shadowpm", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 10500, heading: 0, pitch: -40 }, performance: { loop: true, clouds: "off", townRelief: { classCount: 5, thresholds: [400, 2000, 10000, 50000], shades: [0.779, 0.296, 0.148, 0.084, 0.052], heights: [2, 6, 10, 16, 24], startSec: 2, stepSec: 3.6, flashSec: 0.45 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 10500, heading: 0, pitch: -40 }, durationSec: 24, ease: "inout" }, { camera: { lng: 139.76696, lat: 35.68148, distance: 2400, heading: 0, pitch: -40 }, durationSec: 3, ease: "out" }, { camera: { lng: 139.78575, lat: 35.66779, distance: 2800, heading: 0, pitch: -40 }, durationSec: 3, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-081: the EXP-080 gate's re-specified seed — the pocket
  // portrait. 12 hero routes (src/pocketRoutes.ts, baked by
  // scripts/build_pocket_routes.py from the gate's cache), each
  // running to ITS OWN nearest station, in six pocket groups;
  // every route is paired with its straight-line ghost derived
  // from its own endpoints (the EXP-077 grammar, the endpoints
  // plural). One 60 m plane: the corridor census (exp032,
  // 25 m band) tops at 42 m where it covers — the routes thread
  // gardens, moat edges and canal banks — clearing it with
  // 18 m; the Koto / Ryogoku-east / Ueno routes run outside
  // the census AND outside the stage's tileset wards (photo
  // basemap only there), recorded in EXP-081.md. 30 m ribbons
  // (the field is ~2.7x EXP-077's span; the wide is 11.5 km).
  // Staging (stage.ts's pocketGroupAt, 30 s loop, five shots —
  // a scoped exception to the house three-shot form, pinned in
  // the tests): the wide assembles the six groups in a
  // geographic sweep, then three act closes (east water /
  // south-west walls / the two extremes), and — session 2 —
  // a fifth shot, the Ueno micro close: CHECK 1 showed the
  // 89 m Ueno pocket stayed a ~90 px glyph in the north close
  // (its route spans 4.7% x 4.2% of that frame), so the
  // extremes act's last 3 s push into a framing computed on
  // the Ueno route's OWN extent (worst (0.504, 0.702), the
  // route spanning ~48% x 62% of the frame) while the staging
  // settles to the Ueno group alone. Session 2 also adds the
  // station endpoint markers (stationBase, in the desc).
  // Framing under projCal (K = 1.25) at the 60 m plane: wide
  // worst (0.564, 0.733), east (0.407, 0.708), south-west
  // (0.337, 0.769), north (0.593, 0.468), Ueno micro
  // (0.504, 0.702) — all <= 0.8; EXP-081.md registers the
  // design, the tests recompute.
  { id: "exp081-pocket-routes", experiment: "EXP-081", title: "見えるのに、届かない / 駅は見えるのに、歩くと遠い — 実経路とその幽霊", place: "tokyo", time: "night", mode: "standard", cameraOverride: { lng: 139.781, lat: 35.684, distance: 11500, heading: 35, pitch: -50 }, performance: { loop: true, clouds: "off", pocketRoutes: { heightM: 60, widthM: 30, routeBase: 1, ghostBase: 0.2, taperM: 200, stationBase: 1.3, tint: [1.0, 0.227, 0], loopSec: 30, routeCount: 12 }, shots: [{ camera: { lng: 139.781, lat: 35.684, distance: 11500, heading: 35, pitch: -50 }, durationSec: 9, ease: "inout" }, { camera: { lng: 139.800, lat: 35.677, distance: 8500, heading: 35, pitch: -47 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.758, lat: 35.6755, distance: 5800, heading: 0, pitch: -46 }, durationSec: 7, ease: "inout" }, { camera: { lng: 139.786, lat: 35.7045, distance: 3600, heading: 20, pitch: -46 }, durationSec: 3, ease: "inout" }, { camera: { lng: 139.7763, lat: 35.7134, distance: 400, heading: 20, pitch: -55 }, durationSec: 3, ease: "out" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-085: the owner's own proposal — from Tokyo Station, pick
  // a destination and fly its shortest route at a true 300 km/h.
  // Place "loop" (all three tileset wards: every route starts in
  // Chiyoda fabric; the Tocho route ends inside the Shinjuku
  // tileset). The shots are ONLY the idle menu framing (a slow
  // orbit of the station, all four routes faint); the flight
  // itself is viewer state (see the flightRoutes type note).
  // speedMps 83.3333 = 300 km/h exactly (300000/3600); the four
  // baked routes take 44 / 49 / 71 / 98 s at that speed — the
  // gate's measured durations, unadjusted.
  { id: "exp085-flight-routes", experiment: "EXP-085", title: "時速300km / 東京駅から最短経路を飛ぶ", place: "loop", time: "night", mode: "standard", cameraOverride: { lng: 139.7671, lat: 35.6812, distance: 2600, heading: 300, pitch: -42 }, performance: { loop: true, clouds: "off", flightRoutes: { speedMps: 83.3333, widthM: 30, camUpM: 60, backM: 240, drawLeadM: 600, blendSec: 2.5, arrivalDistanceM: 900, arrivalPitchDeg: 34, arrivalHeadingOffsetDeg: 155, menuBase: 0.3, dimBase: 0.05, pathBase: 0.3, tint: [1.0, 0.227, 0], routeCount: 4 }, shots: [{ camera: { lng: 139.7671, lat: 35.6812, distance: 2600, heading: 300, pitch: -42 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 3400, heading: 345, pitch: -48 }, durationSec: 8, ease: "inout" }, { camera: { lng: 139.7671, lat: 35.6812, distance: 2100, heading: 262, pitch: -38 }, durationSec: 8, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  // EXP-086: the gate's re-specified form — a DISTANCE race
  // (the time race was rejected on the gate's measurements; the
  // owner approved the reframe 2026-12-06). Place "loop" (all
  // three tileset wards loaded; of the pairs, only Shinjuku sits
  // inside a tileset ward — Shinagawa and Ikebukuro run over
  // the photo basemap, recorded in EXP-086.md). The shots are
  // ONLY the idle menu framing (a slow wide orbit of the six
  // routes' field, all faint); the race itself is viewer state
  // (see the raceRoutes type note). raceSec 24: every pair's
  // walk leg takes 24 s at the shared speed by construction;
  // the car legs take 24 x the pair's ratio (about 50 / 38 /
  // 34 s) plus the 6 s hold.
  { id: "exp086-distance-race", experiment: "EXP-086", title: "車は2倍走らされる / 同じ速さの競走 — 品川・池袋・新宿", place: "loop", time: "night", mode: "standard", cameraOverride: { lng: 139.72159, lat: 35.676176, distance: 12500, heading: 300, pitch: -50 }, performance: { loop: true, clouds: "off", raceRoutes: { raceSec: 24, holdSec: 6, widthM: 26, menuBase: 0.3, dimBase: 0.05, pathBase: 0.3, walkTint: [1.0, 0.227, 0], carTint: [0.19, 0.42, 0.76], pairCount: 3 }, shots: [{ camera: { lng: 139.72159, lat: 35.676176, distance: 12500, heading: 300, pitch: -50 }, durationSec: 10, ease: "inout" }, { camera: { lng: 139.72159, lat: 35.676176, distance: 14200, heading: 345, pitch: -54 }, durationSec: 10, ease: "inout" }, { camera: { lng: 139.72159, lat: 35.676176, distance: 11200, heading: 262, pitch: -46 }, durationSec: 10, ease: "inout" }] }, seed: 42, codeVersion: CODE_VERSION },
  {id: "exp091-layer-peel", experiment: "EXP-091", title: "レイヤー剥離 / 残ったのは家、9%", place: "loop", time: "day", mode: "standard", cameraOverride: {lng: 139.7671, lat: 35.6812, distance: 5600, heading: 300, pitch: -50}, performance: {loop: true, clouds: "off", layerPeel: {introSec: 6, stepSec: 8, fadeSec: 2, finalSec: 12, heightM: 2, tints: [[0.13, 0.48, 0.18], [0.08, 0.32, 0.75], [0.42, 0.28, 0.66], [0.52, 0.52, 0.52], [0.75, 0.55, 0.13], [0.3, 0.42, 0.62], [0.66, 0.64, 0.6], [1.0, 0.227, 0]], publicUsages: ["官公庁施設", "文教厚生施設", "供給処理施設"], workUsages: ["業務施設", "商業施設", "宿泊施設", "運輸倉庫施設", "店舗等併用住宅", "作業所併用住宅", "工場"], homeUsages: ["住宅", "共同住宅"]}, shots: [{camera: {lng: 139.7671, lat: 35.6812, distance: 5600, heading: 300, pitch: -50}, durationSec: 10, ease: "inout"}, {camera: {lng: 139.7671, lat: 35.6812, distance: 6100, heading: 330, pitch: -54}, durationSec: 10, ease: "inout"}, {camera: {lng: 139.7671, lat: 35.6812, distance: 5100, heading: 268, pitch: -46}, durationSec: 10, ease: "inout"}]}, seed: 42, codeVersion: CODE_VERSION},
  {id: "exp092-price-evolution", experiment: "EXP-092", title: "日本一だった土地 / 地価の時間進化", place: "loop", time: "day", mode: "standard", cameraOverride: {lng: 139.7293, lat: 35.687, distance: 9800, heading: 305, pitch: -52}, performance: {loop: true, clouds: "off", priceEvolution: {introSec: 6, toPeakSec: 14, peakHoldSec: 5, toPresentSec: 40, finalSec: 10, columnM: 40}, shots: [{camera: {lng: 139.7293, lat: 35.687, distance: 9800, heading: 305, pitch: -52}, durationSec: 10, ease: "inout"}, {camera: {lng: 139.7293, lat: 35.687, distance: 9800, heading: 305, pitch: -52}, durationSec: 10, ease: "inout"}, {camera: {lng: 139.7293, lat: 35.687, distance: 9800, heading: 305, pitch: -52}, durationSec: 10, ease: "inout"}]}, seed: 42, codeVersion: CODE_VERSION},
  // EXP-088: the farthest-drive portrait (session 1 — the
  // flagship route only; the Goi and sea-distance portraits
  // are the design's companions, not in this recipe). The
  // cameraOverride is the departure framing over Tokyo
  // Station; farCameraAt overrides it every tick (chase ->
  // the bake's final wide). The shots repeat the departure
  // framing as the fallback the shot system would hold if
  // the far law were absent. The draw clock totals 100 s:
  // 40 s to draw the ghost's whole length of road, a 3 s
  // climax hold, 45 s through the mountains, a 12 s arrival
  // hold. finalDistanceM 190000 is the session-1 provisional
  // wide (the bake's spans are 119.5 km E / 74.3 km N —
  // FAR_META; the portrait-phone fit is the owner's CHECK
  // question, not a settled figure — EXP-088.md session 1).
  // startDiscM 900: the start marker must clear the route
  // ribbon's own 350 m half-width to read as a disc at all
  // (independent review, session 1).
  {id: "exp088-farthest-drive", experiment: "EXP-088", title: "遠さの極地 / 東京駅から車で一番遠い場所", place: "loop", time: "day", mode: "standard", cameraOverride: {lng: 139.7671, lat: 35.6812, distance: 2600, heading: 300, pitch: -42}, performance: {loop: true, clouds: "off", farRoute: {drawToGhostSec: 40, beatSec: 3, drawRestSec: 45, arriveSec: 12, backM: 1800, camUpM: 700, blendStartFrac: 0.15, blendEndFrac: 0.6, finalDistanceM: 190000, finalHeadingDeg: 300, finalPitchDeg: 50, widthM: 700, ghostWidthM: 350, ghostBase: 0.16, startDiscM: 900, destDiscM: 2200, tint: [1.0, 0.227, 0], ghostTint: [0.45, 0.58, 0.85]}, shots: [{camera: {lng: 139.7671, lat: 35.6812, distance: 2600, heading: 300, pitch: -42}, durationSec: 10, ease: "inout"}, {camera: {lng: 139.7671, lat: 35.6812, distance: 2600, heading: 300, pitch: -42}, durationSec: 10, ease: "inout"}, {camera: {lng: 139.7671, lat: 35.6812, distance: 2600, heading: 300, pitch: -42}, durationSec: 10, ease: "inout"}]}, seed: 42, codeVersion: CODE_VERSION},
];

export function effectiveCamera(recipe: Recipe): PlaceDef["camera"] {
  return { ...PLACES[recipe.place].camera, ...recipe.cameraOverride };
}

export function getRecipe(id: string | null): Recipe {
  return RECIPES.find((r) => r.id === id) ?? RECIPES[0];
}

// Strict lookup for the stage path: an explicitly requested id that is
// not in RECIPES returns null instead of silently falling back to
// RECIPES[0]. A stale bundle (previous deploy, lacking a newly added
// recipe) must surface "unknown stage" rather than play the wrong
// piece. getRecipe keeps its fallback for non-stage callers.
export function getRecipeOrNull(id: string | null): Recipe | null {
  if (id === null) return null;
  return RECIPES.find((r) => r.id === id) ?? null;
}

// Deterministic hash for the "random" growth order: same seed + same
// building centroid must always give the same rank (reproducibility).
export function seededRank(seed: number, x: number, y: number): number {
  let h = seed * 374761393 + Math.round(x * 1e6) * 668265263 + Math.round(y * 1e6) * 974634211;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
