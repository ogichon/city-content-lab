import { PLACES, MATERIALS, type Recipe, type PlaceDef } from "./recipes";

const smoothstep = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

// EXP-022: the water level is the performance's only moving part besides the
// camera. Over the total duration it rises 0 -> maxHeight during 0-45%
// (smoothstep), holds 45-65%, then falls back to 0 during 65-100%.
// Pure and deterministic: same elapsed time always yields the same level.
export function waterLevelAt(water: { maxHeight: number }, ratio: number): number {
  if (ratio < 0.45) return water.maxHeight * smoothstep(ratio / 0.45);
  if (ratio < 0.65) return water.maxHeight;
  return water.maxHeight * (1 - smoothstep((ratio - 0.65) / 0.35));
}

// EXP-031: the free-fall clock. An object dropped from rest at height
// h reaches the ground at t = sqrt(2h/g). Pure and exact — the piece
// applies no time compression and no reordering, so this function is
// the whole law: the viewer ignites each building at landingTimeSec
// of its real bldg:measuredHeight.
export function landingTimeSec(height: number, g = 9.8): number {
  return Math.sqrt((2 * height) / g);
}

// EXP-034: the counting clock. A building ignites secPerFloor
// seconds per recorded floor — t = secPerFloor x storeysAboveGround.
// Floors have no physical clock (nothing falls), so the honest
// clock for the storeys axis is a uniform tick per floor: counting,
// not falling. Pure, shared between viewer.ts and the tests, the
// landingTimeSec pattern. The recipe's secPerFloor (0.2) was chosen
// from the measured distribution (EXP-034.md): the near field's
// maximum (42 floors) ignites at 8.4 s, isolated 0.8 s after the
// 37-38-floor tower group, and the wide field's maximum (54
// floors) at 10.8 s — inside the 12 s cycle, with the tail
// non-empty in every second.
export function storeysTimeSec(storeys: number, secPerFloor: number): number {
  return storeys * secPerFloor;
}

// EXP-049: the front distance of a building — the distance to the
// NEAREST strike center. Pure and shared between viewer.ts (the
// front style) and the tests, the landingTimeSec pattern — no
// double implementation. The per-center distance is the front's
// own equirectangular formula verbatim (111320 x cos(center lat),
// 110540), the same one the EXP-028 style computed against the
// single recipe target; with one center this returns exactly that
// distance. A building flashes when the published frontRadius
// reaches this distance, so with several centers the flash follows
// the FIRST front's arrival (min distance / speed). Non-finite
// centroids have no distance: Infinity, so they never flash.
export function frontDistanceAt(
  centers: Array<{ lng: number; lat: number }>,
  x: unknown, y: unknown,
): number {
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return Number.POSITIVE_INFINITY;
  let best = Number.POSITIVE_INFINITY;
  for (const c of centers) {
    const d = Math.hypot((x - c.lng) * 111320 * Math.cos(c.lat * Math.PI / 180), (y - c.lat) * 110540);
    if (d < best) best = d;
  }
  return best;
}

// EXP-049 session 2: the two rings' intersection points — the
// piece's travelling event, as a pure function. Two EQUAL circles
// (both fronts share the one published radius) around the first
// two centers meet on the centers' perpendicular bisector: born at
// the midpoint when radiusM reaches D/2, then separating along the
// bisector at h = sqrt(radiusM^2 - (D/2)^2) from it. The geometry
// runs in the front's own equirectangular frame (metres relative
// to centers[0], frontDistanceAt's constants at centers[0]'s
// latitude), so the points are the same points the style's
// min-distance field implies — a building on the bisector flashes
// exactly when an intersection passes it. Returns [east, west]
// (the east point first; the west point is its mirror), a single
// point (the midpoint) at the birth radius, and [] while the
// circles have not met (radiusM < D/2) or the inputs are unusable.
// The birth is an epsilon, stated plainly: while the two points
// would sit within 1 m of each other (h <= 0.5 m) they are
// returned as the single midpoint — at this piece's scale (a 75 m
// marker, a 2,014 m strike separation) a sub-metre separation is
// one point, and the epsilon also absorbs the floating-point
// noise of the touch itself.
// There is NO outer cutoff: mathematically the intersections exist
// for every radiusM >= D/2 and separate without bound, and the
// markers follow them wherever they go — late in the cycle they
// leave the data field exactly as the rings themselves do. Any
// in-frame visibility is a framing matter, not a faked condition.
export function frontIntersectionPoints(
  centers: Array<{ lng: number; lat: number }>,
  radiusM: number,
): Array<{ lng: number; lat: number }> {
  if (centers.length < 2 || !Number.isFinite(radiusM) || radiusM < 0) return [];
  const a = centers[0];
  const b = centers[1];
  if (!Number.isFinite(a.lng) || !Number.isFinite(a.lat) || !Number.isFinite(b.lng) || !Number.isFinite(b.lat)) return [];
  const kx = 111320 * Math.cos(a.lat * Math.PI / 180);
  const dE = (b.lng - a.lng) * kx;
  const dN = (b.lat - a.lat) * 110540;
  const D = Math.hypot(dE, dN);
  if (D === 0) return [];
  const h2 = radiusM * radiusM - (D / 2) * (D / 2);
  if (h2 < -0.25) return [];
  const mid = { lng: (a.lng + b.lng) / 2, lat: (a.lat + b.lat) / 2 };
  const h = Math.sqrt(Math.max(0, h2));
  if (h <= 0.5) return [mid];
  // The bisector's unit direction, east point first: (dN, -dE)/D
  // is a perpendicular of the A->B axis; flip it so its east
  // component is positive (if the axis runs due east-west the
  // perpendicular is due north-south — take the north one).
  let pe = dN / D;
  let pn = -dE / D;
  if (pe < 0 || (pe === 0 && pn < 0)) { pe = -pe; pn = -pn; }
  const mE = dE / 2;
  const mN = dN / 2;
  const toLngLat = (e: number, n: number) => ({ lng: a.lng + e / kx, lat: a.lat + n / 110540 });
  return [
    toLngLat(mE + h * pe, mN + h * pn),
    toLngLat(mE - h * pe, mN - h * pn),
  ];
}

// EXP-032: the sight corridor to Tokyo Station. The geometry is pure
// and shared between viewer.ts (per-feature evaluation) and the
// tests, the landingTimeSec pattern — no double implementation.
// Coordinates are local metres relative to the corridor target (the
// station feature's real centroid), using the viewer's own
// equirectangular constants (111320 x cos(lat), 110540 — the same
// formula threshold() and the EXP-028 front use). The camera
// derivation follows the conventions stage.ts already uses for the
// EXP-027 band: the camera height above the target plane is
// distance x sin|pitch|, its ground point sits one horizontal
// distance (distance x cos|pitch|) behind the target along the
// heading's view direction (heading = the azimuth the camera LOOKS
// toward, (sin H, cos H) in (east, north) — the convention EXP-029's
// footprint table verified numerically).
export interface SightLine {
  camE: number; camN: number; viewE: number; viewN: number; axisLen: number; camH: number;
}
export function sightLineFromCamera(
  camera: { lng: number; lat: number; distance: number; heading: number; pitch: number },
  targetLng: number, targetLat: number,
): SightLine {
  const kx = 111320 * Math.cos(targetLat * Math.PI / 180);
  const h = camera.heading * Math.PI / 180;
  const viewE = Math.sin(h), viewN = Math.cos(h);
  const camH = camera.distance * Math.sin(Math.abs(camera.pitch) * Math.PI / 180);
  const horiz = camera.distance * Math.cos(Math.abs(camera.pitch) * Math.PI / 180);
  const tgtE = (camera.lng - targetLng) * kx, tgtN = (camera.lat - targetLat) * 110540;
  const camE = tgtE - viewE * horiz, camN = tgtN - viewN * horiz;
  return { camE, camN, viewE, viewN, axisLen: Math.hypot(tgtE - camE, tgtN - camN), camH };
}

// One feature against the sight volume: along = distance from the
// camera along the axis, perp = signed perpendicular distance from
// the axis, lineH = the sight line's height at that along (linear
// from the camera height to the target height — the station's real
// roofline). A building BLOCKS iff it lies strictly between camera
// and target, its centroid falls within halfWidth of the axis, and
// its real measured height rises above the sight line there. A
// building with no measured height can never block (it cannot be
// shown to rise above the line); a feature with no centroid returns
// null (never blocks, never counted).
export function corridorClass(
  sight: SightLine, targetLng: number, targetLat: number, targetHeight: number, halfWidth: number,
  x: unknown, y: unknown, height: unknown,
): { along: number; perp: number; lineH: number; blocks: boolean } | null {
  if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y)) return null;
  const kx = 111320 * Math.cos(targetLat * Math.PI / 180);
  const relE = (x - targetLng) * kx - sight.camE;
  const relN = (y - targetLat) * 110540 - sight.camN;
  const along = relE * sight.viewE + relN * sight.viewN;
  const perp = relE * sight.viewN - relN * sight.viewE;
  const lineH = sight.camH + (targetHeight - sight.camH) * (along / sight.axisLen);
  const blocks = along > 0 && along < sight.axisLen && Math.abs(perp) <= halfWidth
    && typeof height === "number" && Number.isFinite(height) && height > lineH;
  return { along, perp, lineH, blocks };
}

// EXP-035: the camera-relative gate. The lit region is a disc of
// radius R on the ground plane centred on the camera's own ground
// point (the point on the ground directly below the camera). The
// derivation is the sightLineFromCamera one above, with the target
// set to the camera's own target: camera height above the target
// plane is distance x sin|pitch|, and the ground point sits one
// horizontal distance (distance x cos|pitch|) behind the target
// along the heading's view direction (heading = the azimuth the
// camera LOOKS toward, (sin H, cos H) in (east, north)). Pure and
// shared between stage.ts's stageFrame (which derives the centre
// from the INTERPOLATED stage camera — the viewer never duplicates
// the interpolation), viewer.ts and the tests.
export function cameraGroundPoint(
  camera: { lng: number; lat: number; distance: number; heading: number; pitch: number },
): { lng: number; lat: number; height: number; horiz: number } {
  const kx = 111320 * Math.cos(camera.lat * Math.PI / 180);
  const h = camera.heading * Math.PI / 180;
  const viewE = Math.sin(h), viewN = Math.cos(h);
  const height = camera.distance * Math.sin(Math.abs(camera.pitch) * Math.PI / 180);
  const horiz = camera.distance * Math.cos(Math.abs(camera.pitch) * Math.PI / 180);
  return { lng: camera.lng - (viewE * horiz) / kx, lat: camera.lat - (viewN * horiz) / 110540, height, horiz };
}

// One feature against the disc: the HORIZONTAL (ground-projected)
// distance between the camera ground point and the feature's real
// centroid, with the viewer's own equirectangular constants (the
// threshold() / EXP-028 front formula). Horizontal, not 3D: at the
// stage framings the camera flies 1,072-1,149 m up, so a 3D gate
// with any radius below the altitude would light nothing at all,
// and a larger 3D radius would project to a ground radius that
// varies with altitude — not a fixed radius on the city (the
// arithmetic is in EXP-035.md). A feature with no centroid is
// never inside.
export function withinRadius(centerLng: number, centerLat: number, x: unknown, y: unknown, radiusM: number): boolean {
  if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y)) return false;
  const dx = (x - centerLng) * 111320 * Math.cos(centerLat * Math.PI / 180);
  const dy = (y - centerLat) * 110540;
  return dx * dx + dy * dy <= radiusM * radiusM;
}

// EXP-063: the annulus — withinRadius's band sibling. One rule:
// a feature is in the band while the HORIZONTAL distance between
// its real centroid and the centre lies in [innerM, outerM] —
// the rim of the travelling disc, not its interior. The distance
// is withinRadius's own (the same equirectangular constants, the
// same horizontal-not-3D reasoning, the same honesty: a feature
// with no centroid is never in the band). The band is CLOSED at
// both edges (a centroid at exactly innerM or outerM is in),
// where EXP-052's gate factor is a soft easing across the same
// 700-900 m span; the building form takes the hard band because
// its states are binary (lit / dark mass) — the rim reads as the
// wave of entry flashes across the band, the EXP-035 grammar.
// Pure, shared between viewer.ts (per-feature evaluation) and
// the tests.
export function withinBand(centerLng: number, centerLat: number, x: unknown, y: unknown, innerM: number, outerM: number): boolean {
  if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y)) return false;
  const dx = (x - centerLng) * 111320 * Math.cos(centerLat * Math.PI / 180);
  const dy = (y - centerLat) * 110540;
  const d2 = dx * dx + dy * dy;
  return d2 >= innerM * innerM && d2 <= outerM * outerM;
}

// EXP-052: the per-cell radius gate factor. One rule — a cell's
// prism stands at full height while its centre is within
// radiusM - bandM of the camera's ground point, lies flat at
// radiusM + bandM and beyond, and eases between the two across
// the band (smoothstepped, the house easing): the gate is a
// soft disc, so a cell crossing the rim rises or sinks over the
// band's width instead of popping. This function is the law in
// JS; the ridge's vertex shader (src/radiusRidgeMesh.ts)
// evaluates the identical expression per cell (GLSL smoothstep
// is the same cubic), and the tests pin the two to the same
// values. The DISTANCE the factor is applied to is the
// horizontal distance to the camera's ground-projected
// position — EXP-035's definition, unchanged (cameraGroundPoint
// above derives the centre). A non-finite distance is never
// inside (factor 0), the withinRadius honesty.
export function radiusGateFactor(distanceM: number, radiusM: number, bandM: number): number {
  if (!Number.isFinite(distanceM)) return 0;
  if (distanceM <= radiusM - bandM) return 1;
  if (distanceM >= radiusM + bandM) return 0;
  return 1 - smoothstep((distanceM - (radiusM - bandM)) / (2 * bandM));
}

// EXP-033: record completeness classes. One rule — a building's
// presence on screen is decided only by the completeness of its real
// PLATEAU record. The classification is a pure function of the five
// flat-addressable census attributes (EXP-029 census; the viewer
// reads them under exactly these names), shared between viewer.ts
// (per-feature evaluation) and the tests, the corridorClass pattern.
// Returns 0 = FULL (usage present and not the explicit 不明 category,
// storeys, measured height, address and roof-edge area all present),
// 2 = NONE (no BuildingDetail record at all: usage, storeys, address
// AND roof-edge area all null together — the EXP-029 class-4
// signature, carved out FIRST because it also satisfies the raw
// "usage null" condition; measured height is NOT part of the
// signature — most NONE buildings carry a height, including the
// district's tallest tower at 235.2 m), 1 = PARTIAL (everything
// else: in the measured field only three missing patterns exist —
// height only, usage only, usage + height).
export function recordClassOf(usage: unknown, storeys: unknown, height: unknown, address: unknown, roofEdge: unknown): number {
  const isNull = (v: unknown) => v === null || v === undefined || v === "";
  if (isNull(usage) && isNull(storeys) && isNull(address) && isNull(roofEdge)) return 2;
  if (!isNull(usage) && usage !== "不明" && !isNull(storeys)
    && typeof height === "number" && Number.isFinite(height)
    && !isNull(address) && !isNull(roofEdge)) return 0;
  return 1;
}

// EXP-036: the usage rotation clock. One rule — at any moment
// exactly ONE real usage category (bldg:usage) is lit; the city
// rotates through its functions. The phase is a pure function of
// the loop elapsed: phases of phaseSec each, in the recipe's
// category order, wrapping with the loop. Returns the phase index
// and the seconds since this phase began (the viewer flashes a
// category for flashSec after its phase begins, then settles it).
// Shared between viewer.ts and the tests. A usage value that is
// not in the recipe's list — an omitted category, the explicit
// 不明, or no record at all (null) — is never the active category,
// so it can never light: the missingness stays visible as dark.
export function usagePhaseAt(elapsedSec: number, phaseCount: number, phaseSec: number): { index: number; phaseElapsed: number } {
  const total = phaseCount * phaseSec;
  const t = ((elapsedSec % total) + total) % total;
  return { index: Math.floor(t / phaseSec), phaseElapsed: t % phaseSec };
}

// EXP-037: the descending-threshold clock. One rule — only
// buildings above the height threshold glow in the void, and the
// threshold descends in steps over the loop (the tallest towers
// first, the ridge thickening as it sinks). The phase is a pure
// function of the loop elapsed: steps of stepSec each, in the
// recipe's threshold order, wrapping with the loop — the
// usagePhaseAt pattern. Returns the step index and the seconds
// since this step began. Shared between viewer.ts and the tests.
export function skylinePhaseAt(elapsedSec: number, stepCount: number, stepSec: number): { index: number; stepElapsed: number } {
  const total = stepCount * stepSec;
  const t = ((elapsedSec % total) + total) % total;
  return { index: Math.floor(t / stepSec), stepElapsed: t % stepSec };
}

// EXP-037: one feature against the current threshold step. A
// building is lit iff its real measured height is at or above the
// step's threshold; a building ADMITTED at this step (at/above
// this threshold but below the previous step's — at step 0 every
// admitted building is new) flashes for flashSec after the step
// begins, then settles; a building admitted at an earlier step
// stays settled and never re-flashes. Below the current
// threshold — and any building with no measured height at all —
// is dark at every step, including below the final threshold:
// the descent stops where the census said the ridge would
// dissolve, and what never lights is part of the rule. Pure and
// stateless (no per-feature entry map needed — admission is a
// pure function of height and step), shared between viewer.ts
// and the tests.
export function skylineStateAt(height: unknown, thresholds: number[], stepIndex: number, stepElapsed: number, flashSec: number): "flash" | "lit" | "dark" {
  if (typeof height !== "number" || !Number.isFinite(height)) return "dark";
  const threshold = thresholds[stepIndex];
  if (threshold === undefined || height < threshold) return "dark";
  const admittedNow = stepIndex === 0 || height < thresholds[stepIndex - 1];
  return admittedNow && stepElapsed >= 0 && stepElapsed <= flashSec ? "flash" : "lit";
}

// EXP-038: the volume of one building — its real roof-edge area
// (uro:BuildingDetailAttribute_uro:buildingRoofEdgeArea, m2) times
// its real measured height (bldg:measuredHeight, m). The product
// is defined ONLY when both records exist and are positive: a
// building missing either value has no volume this piece will
// claim, so it returns null and the building never lights — the
// honest missingness is the rule, not an error path (in the
// measured field the missing set is exactly EXP-029/033's
// no-detail class, and it includes the district's tallest tower:
// 235.2 m of height with no roof record, dark under BOTH readings
// of this piece). Pure, shared between viewer.ts and the tests.
export function volumeOf(roofEdge: unknown, height: unknown): number | null {
  if (typeof roofEdge !== "number" || !Number.isFinite(roofEdge) || roofEdge <= 0) return null;
  if (typeof height !== "number" || !Number.isFinite(height) || height <= 0) return null;
  return roofEdge * height;
}

// EXP-038: the brightness map. Intensity is LINEAR in the log10 of
// the measure: intensity = refIntensity + (log10(x) - refLog) x
// slope, clamped to [min, cap]. One grammar for both readings of
// the piece — the recipe anchors each measure at its measured
// log-median (refLog -> refIntensity, the field's middle building
// at mid brightness) and chooses the slope from the measured
// spread, so the ONLY thing that changes between the two cycles
// is the measure itself, never the mapping (the design argument
// is in EXP-038.md: the linear-in-metres height map was measured
// and rejected — it collapses, 59% of the field faint and 1%
// bright, where the log map spreads 43/38/19). Pure, shared
// between viewer.ts and the tests.
export function brightnessForLog(logValue: number, refLog: number, refIntensity: number, slope: number, min: number, cap: number): number {
  return Math.min(cap, Math.max(min, refIntensity + (logValue - refLog) * slope));
}

// EXP-038: the two-readings clock. The loop is two cycles of
// cycleSec (cycle 0 reads bigness by volume, cycle 1 by height);
// each cycle holds its pure reading, then crossfades into the
// next over the final fadeSec (smoothstepped — the EXP-030 looks
// pattern, a shorter fade). blend is the progress toward the
// NEXT cycle's reading: 0 through the hold, 0 -> 1 across the
// fade. Pure, shared between viewer.ts (via stageFrame) and the
// tests.
export function volumePhaseAt(elapsedSec: number, cycleSec: number, fadeSec: number): { cycle: number; blend: number } {
  const total = cycleSec * 2;
  const t = ((elapsedSec % total) + total) % total;
  const cycle = Math.floor(t / cycleSec);
  const inCycle = t - cycle * cycleSec;
  const blend = inCycle <= cycleSec - fadeSec ? 0 : smoothstep((inCycle - (cycleSec - fadeSec)) / fadeSec);
  return { cycle, blend };
}

// EXP-041: the class of one value against ascending thresholds —
// the count of thresholds the value reaches or passes (0 =
// below the first threshold, thresholds.length = at or above
// the last). The thresholds are the recipe's baked percentile
// landmarks of the measured field (EXP-041.md: the [50 / 90 /
// 99 / 99.9] percentile values of the volume and of the height
// distributions over the FIXED population — the buildings whose
// volume is computable, stage.ts's volumeOf). A value that is
// not a positive finite number has no class (-1): no volume, no
// class, never lit — the same honesty as volumeOf itself. Pure,
// shared between viewer.ts and the tests.
export function volumeClassOf(value: unknown, thresholds: number[]): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return -1;
  let c = 0;
  for (const t of thresholds) if (value >= t) c++;
  return c;
}

// EXP-041: the two-readings clock, HARD edition. The loop is
// two cycles of cycleSec (cycle 0 reads bigness by volume
// class, cycle 1 by height class) with an instant re-sort at
// each boundary — NO crossfade: fading between class levels
// would pass through intensities that belong to no class,
// re-creating the continuous field EXP-038's prescription
// forbids (the hard phase cut is the EXP-036 / EXP-040 grammar
// in this viewer). inCycle is the seconds since the current
// cycle began — the flash clock for the re-sort instant. Pure,
// shared between viewer.ts (via stageFrame) and the tests.
export function volumeClassCycleAt(elapsedSec: number, cycleSec: number): { cycle: number; inCycle: number } {
  const total = cycleSec * 2;
  const t = ((elapsedSec % total) + total) % total;
  const cycle = Math.floor(t / cycleSec);
  return { cycle, inCycle: t - cycle * cycleSec };
}

// EXP-041: is this building's re-sort NEWS? At each switch the
// buildings that moved a lot flash (the lab's standard flash):
// a jump of two or more classes, or any move across the top
// class's boundary (entering or leaving the crown). The rule
// is symmetric in the two classes, so the same measured set
// (150 of 24,795 in the census — EXP-041.md) flashes at both
// switches. Flashing EVERY mover was measured and rejected:
// 4,722 buildings (19.0% of the population) blinking at once
// reads as a global pulse, not as information, and the anchor
// events drown in it. A one-class move that does not cross the
// crown is read from the class steps themselves — the flash
// marks the headlines, not the full re-ranking. Pure, shared
// between viewer.ts and the tests.
export function volumeClassMoved(vClass: number, hClass: number, topClass: number): boolean {
  if (vClass < 0 || hClass < 0) return false;
  return Math.abs(vClass - hClass) >= 2 || (vClass === topClass) !== (hClass === topClass);
}

// EXP-039: the flip clock. One rule for the ridge's time grammar:
// the loop starts as a flat map (extrude 0 — H3 tiles shaded by
// value), the prisms rise to their full real-volume heights over
// riseSec from riseAtSec (smoothstepped), the ridge holds, then it
// sinks back over fallSec from fallAtSec and the map rests flat
// until the wrap. The factor is GLOBAL — every cell extrudes by
// the same amount, so the field rises as one body and the seam is
// exact (extrude is 0 on both sides of it). phase names the
// segment for the caption. Pure, shared between viewer.ts (via
// stageFrame) and the tests.
export function ridgeExtrudeAt(elapsedSec: number, totalSec: number, riseAtSec: number, riseSec: number, fallAtSec: number, fallSec: number): { extrude: number; phase: "flat" | "rise" | "hold" | "fall" } {
  const t = ((elapsedSec % totalSec) + totalSec) % totalSec;
  if (t < riseAtSec) return { extrude: 0, phase: "flat" };
  if (t < riseAtSec + riseSec) return { extrude: smoothstep((t - riseAtSec) / riseSec), phase: "rise" };
  if (t < fallAtSec) return { extrude: 1, phase: "hold" };
  if (t < fallAtSec + fallSec) return { extrude: 1 - smoothstep((t - fallAtSec) / fallSec), phase: "fall" };
  return { extrude: 0, phase: "flat" };
}

// EXP-074: the breath clock. One cycle between the two REAL
// states of the MLIT/Agoop census (the day band and the
// late-night band of 2021-12 weekdays): the field holds the day
// state for dayHoldSec, sinks over sinkSec (smoothstepped) to
// the night state, holds it for nightHoldSec, and rises back
// over riseSec to the day state, so the wrap is exact (breath
// is 0 on both sides of the seam). breath is the single global
// interpolation factor the viewer hands to the breath mesh's
// shader (0 = every pillar at its day height, 1 = every pillar
// at its night height — the interpolation is per-pillar in the
// vertex shader, between the pillar's own two real heights, so
// no pillar ever stands at a height no state measured). phase
// names the segment for the caption, phaseElapsed the seconds
// since it began. The four segment lengths sum to cycleSec
// (the recipe's, pinned in the tests). Pure, shared between
// stageFrame and the tests.
export function breathAt(elapsedSec: number, cfg: { cycleSec: number; dayHoldSec: number; sinkSec: number; nightHoldSec: number; riseSec: number }): { breath: number; phase: "day" | "sink" | "night" | "rise"; phaseElapsed: number } {
  const t = ((elapsedSec % cfg.cycleSec) + cfg.cycleSec) % cfg.cycleSec;
  const sinkStart = cfg.dayHoldSec;
  const nightStart = sinkStart + cfg.sinkSec;
  const riseStart = nightStart + cfg.nightHoldSec;
  // Segment boundaries belong to the NEW segment (the
  // usageRidgeAt discipline, 1e-9 epsilons): the factor is
  // continuous across every boundary (smoothstep endpoints
  // 0 and 1), so the shift is invisible.
  if (t + 1e-9 < sinkStart) return { breath: 0, phase: "day", phaseElapsed: t };
  if (t + 1e-9 < nightStart) return { breath: smoothstep((t - sinkStart) / cfg.sinkSec), phase: "sink", phaseElapsed: t - sinkStart };
  if (t + 1e-9 < riseStart) return { breath: 1, phase: "night", phaseElapsed: t - nightStart };
  return { breath: 1 - smoothstep((t - riseStart) / cfg.riseSec), phase: "rise", phaseElapsed: t - riseStart };
}

// EXP-072: the pulse clock. The pulses are a comb of gaussian
// heads, spacingM apart, travelling the baked centrelines at
// speedMps in BOTH of each line's real directions. Because the
// comb is uniform, the drawn pattern is a pure function of one
// number — phaseM, the comb's travel modulo the spacing — which
// is what the viewer hands to the line desc's shader. headM is
// the arc position of direction A's head #0 (the head that sat
// at arc 0 at elapsed 0), published for the caption's station
// readout: the last real station that head has passed. The
// speed is schematic (500 m/s — a head circuits the 34.46 km
// ring in ~69 s), NOT a timetable: the pulses are a flow, and
// the caption says so. Pure, shared between stageFrame and the
// tests.
//
// Session 2 (EXP-072.md): the clock is CONTINUOUS — it runs on
// stageFrame's raw elapsedSec, never on the loop-reduced
// elapsed the camera uses. The pulse lap (68.914 s) and the
// camera loop (30 s) are independent cycles; session 1 fed the
// clock the loop-reduced time, so head #0 teleported back to
// arc 0 at every camera-loop wrap (its arc never passed
// 15,000 m — the readout could never name a station beyond
// Mejiro, and the comb visibly jumped every 30 s). CHECK 1's
// non-monotonic readout was exactly this: wraps plus sparse
// sampling over the short early-station windows.
export function linePulseAt(elapsedSec: number, cfg: { speedMps: number; spacingM: number; ringLengthM: number }): { phaseM: number; headM: number } {
  const travelled = Math.max(0, elapsedSec) * cfg.speedMps;
  return {
    phaseM: travelled % cfg.spacingM,
    headM: travelled % cfg.ringLengthM,
  };
}

// EXP-072: the station readout law — the last station head #0
// has passed at arc headM, over a station table in ascending
// arc order (the baked YAMANOTE_STATIONS; stage.ts stays
// table-free, the calendarRidgeFactorsAt pattern). One
// designated head, one direction: as headM advances the named
// station advances monotonically around the table, wrapping
// once per lap. Pure; the viewer and the tests share it.
export function lineStationAt(headM: number, stations: ReadonlyArray<{ name: string; arcM: number }>): string {
  let name = stations[0].name;
  for (const s of stations) if (s.arcM <= headM) name = s.name;
  return name;
}

// EXP-077: the bend staging law. The piece is a portrait of two
// barriers in three route groups (0 = palace moats, 1 =
// station-north rail throat, 2 = station-south viaduct); the
// loop assembles the groups one by one in the wide shot, then
// holds an emphasis per camera act: the palace act keeps the
// palace group at full strength and the station groups at the
// floor, the station act the reverse. bendGroupAt maps the
// loop-reduced elapsed (the shots tile the loop, so the staging
// and the camera share one timeline — the breath discipline) to
// the phase name the caption narrates and the per-group emphasis
// the desc's shader multiplies in. Emphasis is CONTINUOUS
// everywhere (smoothstep ramps; no jumps at phase boundaries —
// the settle ramps at the act changes are part of the law).
// Pure; the viewer and the tests share it.
export function bendGroupAt(elapsedSec: number, cfg: { loopSec: number }): { phase: string; emphasis: [number, number, number] } {
  const loop = cfg.loopSec;
  const t = ((elapsedSec % loop) + loop) % loop;
  const u = t / loop;
  const ramp = (a: number, b: number) => {
    const x = Math.min(1, Math.max(0, (u - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
  // A group's life: arrive (ramp up in its assemble window),
  // then act levels — its own act at full strength, the other
  // act at the 0.22 floor — with smooth settle ramps at the act
  // changes ([0.36, 0.44] into the palace act, [0.70, 0.78] into
  // the station act).
  const actLevel = (ownAct: "palace" | "station"): number => {
    const FLOOR = 0.22;
    if (u < 1 / 3) return 1; // still assembling: arrived groups hold full
    if (ownAct === "palace") return u < 0.70 ? 1 : FLOOR + (1 - FLOOR) * (1 - ramp(0.70, 0.78));
    return u < 0.44 ? FLOOR + (1 - FLOOR) * (1 - ramp(0.36, 0.44)) : u < 0.70 ? FLOOR : FLOOR + (1 - FLOOR) * ramp(0.70, 0.78);
  };
  const life = (arriveA: number, arriveB: number, ownAct: "palace" | "station"): number =>
    ramp(arriveA, arriveB) * actLevel(ownAct);
  const emphasis: [number, number, number] = [
    life(0.015, 0.095, "palace"),
    life(0.126, 0.207, "station"),
    life(0.237, 0.318, "station"),
  ];
  // The loop-out fade: the portrait dissolves in the last 3%
  // and re-assembles from black, so the wrap itself is
  // continuous (no emphasis jump at the loop point).
  const fade = 1 - ramp(0.97, 1.0);
  for (let g = 0; g < 3; g++) emphasis[g] *= fade;
  const phase = u < 1 / 9 ? "assemble-palace" : u < 2 / 9 ? "assemble-north" : u < 1 / 3 ? "assemble-south" : u < 2 / 3 ? "palace" : "station";
  return { phase, emphasis };
}

// EXP-077 session 2: the endpoint taper law. All 11 routes and
// their ghosts share ONE endpoint (the station anchor), and in
// the station close shot the full-width, full-strength ribbons
// braided there into a bright knot where individual routes
// could not be followed (CHECK 1, D2). The information is in
// the bends, not the last stretch — so each ribbon tapers over
// its final approach: measured BACKWARD from the strip's end
// (the station), distFromEndM metres along the polyline, both
// its width and its intensity ease from the FLOOR at the
// endpoint itself to full at taperM metres out (the recipe's
// taperM = 300 m — the scale of the station mass itself:
// building + throat, inside which the geometry is the
// station's own, not the portrait's subject). The floors are
// 0.30, not zero: the threads still ARRIVE at the station (the
// wide shot's fan keeps converging to its point — its
// character is registered unchanged for CHECK 2), but the
// additive pile-up where 22 ribbons overlap shrinks by the
// width x intensity product (~0.09 at the point), and each
// thread stays separable through the throat. One curve, both
// channels (the smoothstep the staging law uses). Pure; the
// desc (bendRoutesMesh.ts) bakes it into the geometry and the
// tests pin it.
export function bendTaperAt(distFromEndM: number, cfg: { taperM: number }): { fade: number; width: number } {
  const s = smoothstep(distFromEndM / cfg.taperM);
  return { fade: 0.3 + 0.7 * s, width: 0.3 + 0.7 * s };
}

// EXP-085: the flight laws. The piece flies ONE baked walk
// route (src/flightRoutes.ts) from Tokyo Station at a constant
// TRUE 300 km/h — the gate measured every candidate's walk
// route at 44–98 s at 83.33 m/s, inside the registered
// watchable band, so the piece adopts no speed adjustment:
// the caption's seconds are the route's real metres divided
// by the real speed (see EXP-085.md). The selection state
// (which route, when the flight started) is the VIEWER's —
// a stage has no click state — so unlike the staging laws
// above, these are published by the viewer's tick directly,
// not via stageFrame; the laws themselves stay pure and
// shared with the tests, the house discipline.
//
// flightPointAt: the point at arc length arcM along a baked
// route's flat ENU pairs, with the direction of travel as a
// bearing (deg, 0 = north, clockwise — the heading convention
// sightLineFromCamera documents: view direction (sin H,
// cos H) in (east, north)). Arc lengths outside [0, total]
// EXTRAPOLATE along the end segments: the chase camera sits
// backM behind the nose, so at t = 0 its ground point is
// behind the station along the route's own first direction —
// the departure framing is the route's geometry, not a
// special case. When the route's drape profile hs (one
// height per vertex, session 2) is given, h is the profile
// height interpolated at the same arc (clamped to the end
// heights under extrapolation — the profile has no meaning
// off the route); without hs, h is 0.
export function flightPointAt(pts: number[], arcM: number, hs?: number[]): { e: number; n: number; bearingDeg: number; totalM: number; h: number } {
  const count = pts.length / 2;
  const cum: number[] = [0];
  for (let i = 1; i < count; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i * 2] - pts[(i - 1) * 2], pts[i * 2 + 1] - pts[(i - 1) * 2 + 1]));
  }
  const totalM = cum[count - 1];
  const bearing = (i0: number, i1: number) => {
    const dE = pts[i1 * 2] - pts[i0 * 2], dN = pts[i1 * 2 + 1] - pts[i0 * 2 + 1];
    return ((Math.atan2(dE, dN) * 180 / Math.PI) % 360 + 360) % 360;
  };
  if (arcM <= 0) {
    const b = bearing(0, 1);
    const rad = b * Math.PI / 180;
    return { e: pts[0] + Math.sin(rad) * arcM, n: pts[1] + Math.cos(rad) * arcM, bearingDeg: b, totalM, h: hs ? hs[0] : 0 };
  }
  if (arcM >= totalM) {
    const b = bearing(count - 2, count - 1);
    const rad = b * Math.PI / 180;
    const over = arcM - totalM;
    return { e: pts[(count - 1) * 2] + Math.sin(rad) * over, n: pts[(count - 1) * 2 + 1] + Math.cos(rad) * over, bearingDeg: b, totalM, h: hs ? hs[count - 1] : 0 };
  }
  let lo = 0, hi = count - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= arcM) lo = mid; else hi = mid; }
  const segLen = cum[hi] - cum[lo];
  const f = segLen > 0 ? (arcM - cum[lo]) / segLen : 0;
  return {
    e: pts[lo * 2] + (pts[hi * 2] - pts[lo * 2]) * f,
    n: pts[lo * 2 + 1] + (pts[hi * 2 + 1] - pts[lo * 2 + 1]) * f,
    bearingDeg: bearing(lo, hi),
    totalM,
    h: hs ? hs[lo] + (hs[hi] - hs[lo]) * f : 0,
  };
}

// EXP-085: the flight camera at flight-elapsed tSec (seconds
// since the viewer started this flight). Three phases:
//   fly    — the chase camera: the look-at point is the NOSE
//            (the route point at headM = speedMps x t, at the
//            route's DRAPE height there — session 2: the
//            profile hs, not a flat plane), the camera's
//            ground point rides backM behind the nose along
//            the route, and the camera flies camUpM above the
//            nose's drape height. Heading is the ground
//            chord's bearing (camera -> nose), pitch the dive
//            from camUpM over that chord, distance the 3D ray
//            — the camera semantics cameraGroundPoint
//            inverts. The profile's grade is capped at 0.10
//            by the bake, so along the backM chord the ribbon
//            drops at most 0.10 x backM below the nose's
//            height: the camera stays >= camUpM - 0.10 x
//            backM above the ribbon everywhere behind it
//            (36 m at the session-2 config) — the chase is
//            collision-free by the same rule that clears the
//            ribbon. The same call also publishes drawM, the
//            progressive-draw frontier (session 2, the
//            owner's addition): the selected ribbon is drawn
//            only up to headM + drawLeadM, so the line is
//            traced onto the streets ahead of the nose and
//            the flight chases its own drawing tip; drawM
//            clamps at the route's length (at arrival the
//            whole route stands drawn).
//   blend  — over blendSec after the nose arrives, the camera
//            eases (inout, heading the short way — the
//            interpolateCamera discipline) from the final
//            flight camera to the arrival framing.
//   arrive — the arrival framing holds: the destination point
//            at ground height, distance/pitch from the config,
//            heading = the route's end bearing + the config's
//            offset (the landmark framed with the arrived
//            route behind the viewer).
// headM never exceeds the route's length; progress is
// headM / totalM. Pure; the viewer and the tests share it.
export function flightCameraAt(
  base: PlaceDef["camera"],
  anchor: { lng: number; lat: number },
  route: { pts: number[]; hs: number[]; destLng: number; destLat: number },
  cfg: { speedMps: number; camUpM: number; backM: number; drawLeadM: number; blendSec: number; arrivalDistanceM: number; arrivalPitchDeg: number; arrivalHeadingOffsetDeg: number },
  tSec: number,
): { camera: PlaceDef["camera"] & { height: number }; phase: "fly" | "blend" | "arrive"; headM: number; drawM: number; totalM: number; flySec: number } {
  const kx = 111320 * Math.cos(anchor.lat * Math.PI / 180);
  const toLngLat = (e: number, n: number) => ({ lng: anchor.lng + e / kx, lat: anchor.lat + n / 110540 });
  const probe = flightPointAt(route.pts, 0, route.hs);
  const totalM = probe.totalM;
  const flySec = totalM / cfg.speedMps;
  const headM = Math.min(totalM, Math.max(0, cfg.speedMps * tSec));
  const drawM = Math.min(totalM, headM + cfg.drawLeadM);
  const nose = flightPointAt(route.pts, headM, route.hs);
  const tail = flightPointAt(route.pts, headM - cfg.backM, route.hs);
  const dE = nose.e - tail.e, dN = nose.n - tail.n;
  const horiz = Math.max(1, Math.hypot(dE, dN));
  const heading = ((Math.atan2(dE, dN) * 180 / Math.PI) % 360 + 360) % 360;
  const target = toLngLat(nose.e, nose.n);
  const flyCamera: PlaceDef["camera"] & { height: number } = {
    ...base,
    lng: target.lng, lat: target.lat,
    distance: Math.hypot(horiz, cfg.camUpM),
    heading,
    pitch: -(Math.atan2(cfg.camUpM, horiz) * 180 / Math.PI),
    height: nose.h,
  };
  if (tSec <= flySec) return { camera: flyCamera, phase: "fly", headM, drawM, totalM, flySec };
  const endBearing = flightPointAt(route.pts, totalM, route.hs).bearingDeg;
  const arrivalCamera: PlaceDef["camera"] & { height: number } = {
    ...base,
    lng: route.destLng, lat: route.destLat,
    distance: cfg.arrivalDistanceM,
    heading: ((endBearing + cfg.arrivalHeadingOffsetDeg) % 360 + 360) % 360,
    pitch: -cfg.arrivalPitchDeg,
    height: 0,
  };
  const u = (tSec - flySec) / cfg.blendSec;
  if (u >= 1) return { camera: arrivalCamera, phase: "arrive", headM, drawM, totalM, flySec };
  const e = u * u * (3 - 2 * u);
  const headingDelta = ((arrivalCamera.heading - flyCamera.heading) % 360 + 540) % 360 - 180;
  const blended: PlaceDef["camera"] & { height: number } = {
    ...base,
    lng: flyCamera.lng + (arrivalCamera.lng - flyCamera.lng) * e,
    lat: flyCamera.lat + (arrivalCamera.lat - flyCamera.lat) * e,
    distance: flyCamera.distance + (arrivalCamera.distance - flyCamera.distance) * e,
    heading: ((flyCamera.heading + headingDelta * e) % 360 + 360) % 360,
    pitch: flyCamera.pitch + (arrivalCamera.pitch - flyCamera.pitch) * e,
    height: flyCamera.height + (arrivalCamera.height - flyCamera.height) * e,
  };
  return { camera: blended, phase: "blend", headM, drawM, totalM, flySec };
}

// EXP-088: the far-route laws. The piece draws ONE baked drive
// route (src/farRoute.ts) — Tokyo Station to Minamiaiki-mura,
// 224.5 km of road — against its straight-line ghost
// (106.5 km), at regional scale. The drawing is the staging:
// the frontier advances at a uniform arc rate to the ghost's
// whole length (draw), HOLDS there for beatSec (the climax:
// the head has covered every metre of the straight line and
// ~118 km of road is still left — the caption at that phase
// carries the baked remainder), resumes through the mountains
// (draw2), and rests complete (arrive) before the cycle wraps
// (a replay cut, the EXP-086 discipline). NO speed is claimed
// anywhere: the draw rate is staging, and the only figures
// the piece states are the gate's measured distances (the
// router's seconds appear once, marked 名目 — EXP-086's
// lesson). The state is the stage clock's alone (no viewer
// selection — there is one portrait in session 1), so the
// viewer publishes this law's outputs itself, like the
// flight's. Pure; the viewer and the tests share it.
//
// farTimelineAt: the draw clock. drawM is piecewise-linear in
// t with the beat hold at exactly ghostM; phase names the
// caption the viewer shows. ghostDim demotes the ghost once
// its length is beaten — a STEP at the draw2 boundary (1 ->
// 0.45, no fade; the demotion is a verdict, not a drift).
// beat is a smooth in-out swell (sin) over the beat hold; in
// the arrive hold it is a ramp — sin over the first half,
// reaching 1 and holding — so the destination disc's pulse
// resets with the cycle wrap's replay cut, like the route
// itself. Degenerate configs (a zero-length phase, or
// blendEndFrac <= blendStartFrac in farCameraAt) are NOT
// defended against: the shipped recipe's values are pinned
// by the tests, and the house laws share this contract.
export function farTimelineAt(
  meta: { totalM: number; ghostM: number },
  cfg: { drawToGhostSec: number; beatSec: number; drawRestSec: number; arriveSec: number },
  tSec: number,
): { phase: "draw" | "beat" | "draw2" | "arrive"; drawM: number; cycleSec: number; ghostDim: number; beat: number } {
  const cycleSec = cfg.drawToGhostSec + cfg.beatSec + cfg.drawRestSec + cfg.arriveSec;
  const t = ((tSec % cycleSec) + cycleSec) % cycleSec;
  const beatEnd = cfg.drawToGhostSec + cfg.beatSec;
  const drawEnd = beatEnd + cfg.drawRestSec;
  if (t < cfg.drawToGhostSec) {
    return { phase: "draw", drawM: meta.ghostM * (t / cfg.drawToGhostSec), cycleSec, ghostDim: 1, beat: 0 };
  }
  if (t < beatEnd) {
    const u = (t - cfg.drawToGhostSec) / cfg.beatSec;
    return { phase: "beat", drawM: meta.ghostM, cycleSec, ghostDim: 1, beat: Math.sin(u * Math.PI) };
  }
  if (t < drawEnd) {
    const u = (t - beatEnd) / cfg.drawRestSec;
    return { phase: "draw2", drawM: meta.ghostM + (meta.totalM - meta.ghostM) * u, cycleSec, ghostDim: 0.45, beat: 0 };
  }
  const u = (t - drawEnd) / cfg.arriveSec;
  return { phase: "arrive", drawM: meta.totalM, cycleSec, ghostDim: 0.45, beat: Math.sin(Math.min(u * 2, 1) * Math.PI / 2) };
}

// EXP-088: the far camera. Two framings blended on the DRAWN
// fraction (not on time — during the beat hold the camera
// rests too, so the climax is a held breath, not a drift):
//   chase — the departure: the look-at is the drawing head
//           (flightPointAt on the route's staging profile),
//           the camera's ground point backM behind it along
//           the route, camUpM above the head's profile height
//           — the EXP-085 flight camera's construction, at
//           regional clearances (the profile's grade is
//           capped at 0.08 by the bake, so along the backM
//           chord the ribbon drops at most 0.08 x backM below
//           the head's height and the camera stays above it).
//   wide  — the arrival framing: the route + ghost bbox
//           centre the bake published (FAR_META.finalCam), at
//           the config's distance / heading / pitch, height 0.
// The blend runs blendStartFrac..blendEndFrac of drawM /
// totalM with smoothstep, heading the short way (the
// flightCameraAt blend discipline). At arrive the blend is
// complete by construction (frac 1 > blendEndFrac), so the
// final frame is exactly the wide framing: ghost end and
// destination are the same point, and the route's winding
// against the ghost's straight run closes in one view.
export function farCameraAt(
  base: PlaceDef["camera"],
  anchor: { lng: number; lat: number },
  route: { pts: number[]; hs: number[] },
  meta: { totalM: number; ghostM: number; finalCamLng: number; finalCamLat: number },
  cfg: { drawToGhostSec: number; beatSec: number; drawRestSec: number; arriveSec: number; backM: number; camUpM: number; blendStartFrac: number; blendEndFrac: number; finalDistanceM: number; finalHeadingDeg: number; finalPitchDeg: number },
  tSec: number,
): { camera: PlaceDef["camera"] & { height: number }; phase: "draw" | "beat" | "draw2" | "arrive"; drawM: number; totalM: number; cycleSec: number; ghostDim: number; beat: number } {
  const tl = farTimelineAt(meta, cfg, tSec);
  const kx = 111320 * Math.cos(anchor.lat * Math.PI / 180);
  const toLngLat = (e: number, n: number) => ({ lng: anchor.lng + e / kx, lat: anchor.lat + n / 110540 });
  const nose = flightPointAt(route.pts, tl.drawM, route.hs);
  const tail = flightPointAt(route.pts, tl.drawM - cfg.backM, route.hs);
  const dE = nose.e - tail.e, dN = nose.n - tail.n;
  const horiz = Math.max(1, Math.hypot(dE, dN));
  const heading = ((Math.atan2(dE, dN) * 180 / Math.PI) % 360 + 360) % 360;
  const target = toLngLat(nose.e, nose.n);
  const chaseCamera: PlaceDef["camera"] & { height: number } = {
    ...base,
    lng: target.lng, lat: target.lat,
    distance: Math.hypot(horiz, cfg.camUpM),
    heading,
    pitch: -(Math.atan2(cfg.camUpM, horiz) * 180 / Math.PI),
    height: nose.h,
  };
  const wideCamera: PlaceDef["camera"] & { height: number } = {
    ...base,
    lng: meta.finalCamLng, lat: meta.finalCamLat,
    distance: cfg.finalDistanceM,
    heading: cfg.finalHeadingDeg,
    pitch: -cfg.finalPitchDeg,
    height: 0,
  };
  const frac = meta.totalM > 0 ? tl.drawM / meta.totalM : 0;
  const e = smoothstep((frac - cfg.blendStartFrac) / (cfg.blendEndFrac - cfg.blendStartFrac));
  if (e <= 0) return { camera: chaseCamera, ...tl, totalM: meta.totalM };
  if (e >= 1) return { camera: wideCamera, ...tl, totalM: meta.totalM };
  const headingDelta = ((wideCamera.heading - chaseCamera.heading) % 360 + 540) % 360 - 180;
  const blended: PlaceDef["camera"] & { height: number } = {
    ...base,
    lng: chaseCamera.lng + (wideCamera.lng - chaseCamera.lng) * e,
    lat: chaseCamera.lat + (wideCamera.lat - chaseCamera.lat) * e,
    distance: chaseCamera.distance + (wideCamera.distance - chaseCamera.distance) * e,
    heading: ((chaseCamera.heading + headingDelta * e) % 360 + 360) % 360,
    pitch: chaseCamera.pitch + (wideCamera.pitch - chaseCamera.pitch) * e,
    height: chaseCamera.height + (wideCamera.height - chaseCamera.height) * e,
  };
  return { camera: blended, ...tl, totalM: meta.totalM };
}

// EXP-086: the distance-race law. The gate rejected the piece
// as a TIME race (the router's car seconds are free-flow; the
// walk never wins on time — EXP-086.md), and the owner approved
// the re-specified form: a DISTANCE race. Both markers start
// together and travel their own route at the SAME ground speed
// — speedMps = the pair's walk length / raceSec, so the walk
// leg always takes exactly raceSec — and the pedestrian arrives
// while the car is still en route, purely because the car's
// measured route is longer. The claim is the route-distance
// difference and nothing else: no travel-time figure exists in
// the piece. The cycle is the car's own travel time at that
// shared speed plus holdSec with both markers resting at their
// goals, then the race replays (the heads wrap with the cycle —
// a replay cut, recorded in EXP-086.md). Before either marker
// arrives, walkHeadM === carHeadM exactly: equal speed is the
// piece's fairness, pinned by the tests. The selection state is
// the VIEWER's (as with EXP-085's flight), so the viewer
// publishes this law's heads itself. Pure; the viewer and the
// tests share it.
export function raceHeadsAt(
  pair: { walkLengthM: number; driveLengthM: number },
  cfg: { raceSec: number; holdSec: number },
  tSec: number,
): { phase: "race" | "hold"; walkHeadM: number; carHeadM: number; speedMps: number; cycleSec: number; walkSec: number; carSec: number; walkDone: boolean; carDone: boolean; carRemainingM: number } {
  const speedMps = pair.walkLengthM / cfg.raceSec;
  const walkSec = cfg.raceSec;
  const carSec = pair.driveLengthM / speedMps;
  const cycleSec = carSec + cfg.holdSec;
  const t = ((tSec % cycleSec) + cycleSec) % cycleSec;
  // The arrival snap: within a micrometre of the goal the head
  // IS the goal (a float round-trip must never leave a marker
  // a hair short of its arrival — the done flags read the heads).
  const head = (len: number) => {
    const h = Math.min(len, speedMps * t);
    return len - h < 1e-6 ? len : h;
  };
  const walkHeadM = head(pair.walkLengthM);
  const carHeadM = head(pair.driveLengthM);
  return {
    phase: t < carSec ? "race" : "hold",
    walkHeadM,
    carHeadM,
    speedMps,
    cycleSec,
    walkSec,
    carSec,
    walkDone: walkHeadM >= pair.walkLengthM,
    carDone: carHeadM >= pair.driveLengthM,
    carRemainingM: pair.driveLengthM - carHeadM,
  };
}

// EXP-091: the layer-peel law. The full map rests through the
// intro, then group s fades during the first fadeSec of step s.
// Completed groups stay gone; the final hold leaves only group
// stepCount (家 for seven steps). Wrap negative elapsed time too,
// so the same elapsed time always gives the same map and caption.
export function peelPhaseAt(
  cfg: { introSec: number; stepSec: number; fadeSec: number; finalSec: number; stepCount: number },
  elapsedSec: number,
): { uPeel: number; step: number; totalSec: number } {
  const totalSec = cfg.introSec + cfg.stepCount * cfg.stepSec + cfg.finalSec;
  const t = ((elapsedSec % totalSec) + totalSec) % totalSec;
  if (t < cfg.introSec) return { uPeel: 0, step: -1, totalSec };
  if (t < cfg.introSec + cfg.stepCount * cfg.stepSec) {
    const s = Math.floor((t - cfg.introSec) / cfg.stepSec);
    const local = (t - cfg.introSec) - s * cfg.stepSec;
    return { uPeel: s + smoothstep(Math.min(local / cfg.fadeSec, 1)), step: s, totalSec };
  }
  return { uPeel: cfg.stepCount, step: cfg.stepCount, totalSec };
}

// Buildings switch at the completed fade, with a round-off snap;
// ground polygons carry the continuous alpha between these steps.
export function peelGroupGone(uPeel: number, group: number): boolean {
  return uPeel >= group + 1 - 1e-9;
}

// EXP-092: the price clock rests at the opening, peak and present.
// Between holds the survey year advances linearly, without easing.
export function priceTimelineAt(
  cfg: { introSec: number; toPeakSec: number; peakHoldSec: number; toPresentSec: number; finalSec: number },
  elapsedSec: number,
): { year: number; phase: number; totalSec: number } {
  const peak = cfg.introSec + cfg.toPeakSec;
  const resume = peak + cfg.peakHoldSec;
  const present = resume + cfg.toPresentSec;
  const totalSec = present + cfg.finalSec;
  const t = ((elapsedSec % totalSec) + totalSec) % totalSec;
  if (t < cfg.introSec) return { year: 1983, phase: -1, totalSec };
  if (t < peak) return { year: 1983 + 8 * ((t - cfg.introSec) / cfg.toPeakSec), phase: 0, totalSec };
  if (t < resume) return { year: 1991, phase: 1, totalSec };
  if (t < present) return { year: 1991 + 34 * ((t - resume) / cfg.toPresentSec), phase: 2, totalSec };
  return { year: 2025, phase: 3, totalSec };
}

// EXP-081: the pocket staging law. The piece is a portrait of
// SIX severed-catchment pockets in six route groups (0 =
// Ryogoku bridge, 1 = Hamarikyu wall, 2 = palace south edge,
// 3 = Koto canals, 4 = station-north rail throat, 5 = Ueno
// station mass); the loop assembles the groups one by one in
// the wide shot (an east-to-north geographic sweep: 0, 3, 1,
// 2, 4, 5), then holds ACT emphases keyed to the closes: the
// east act (shot 2) keeps the water groups {0, 3} full, the
// south-west act (shot 3) the wall/moat/throat groups
// {1, 2, 4}, the extremes act (shot 4) the two extremes
// {0, 5} — the field's largest excess (Ryogoku, 819 m) and
// its shortest straight line (Ueno, 89 m). Session 2 splits
// the extremes act: its last 3 s (shot 5, u >= 0.90) are the
// Ueno MICRO beat — the camera pushes into a framing on the
// Ueno route's own extent and the emphasis settles to group
// 5 alone, because CHECK 1 showed the 89 m pocket stayed a
// glyph inside the shared north close. pocketGroupAt maps
// the loop-reduced elapsed (the shots tile the loop, so the
// staging and the camera share one timeline — the breath
// discipline) to the phase name the caption narrates and the
// per-group emphasis the desc's shader multiplies in.
// Emphasis is CONTINUOUS everywhere: arrival ramps are
// smoothstep, act levels interpolate between keyframed level
// vectors with smoothstep, and the loop-out fade closes the
// wrap (no jump anywhere, the wrap included). Pure; the
// viewer and the tests share it.
export function pocketGroupAt(elapsedSec: number, cfg: { loopSec: number }): { phase: string; emphasis: [number, number, number, number, number, number] } {
  const loop = cfg.loopSec;
  const t = ((elapsedSec % loop) + loop) % loop;
  const u = t / loop;
  const ramp = (a: number, b: number) => smoothstep((u - a) / (b - a));
  // Arrival windows in sweep order (group -> [start, end] in
  // loop fractions): each group fades in over 0.045 of the
  // loop, staggered across the wide shot; all six are in by
  // u = 0.295, just before the wide ends (0.30).
  const ARRIVE: Record<number, [number, number]> = {
    0: [0.010, 0.055], 3: [0.058, 0.103], 1: [0.106, 0.151],
    2: [0.154, 0.199], 4: [0.202, 0.247], 5: [0.250, 0.295],
  };
  // Act level keyframes: at each keyframe u, the six groups'
  // levels (act groups 1.0, the rest at the 0.22 floor — the
  // bend floor). Between keyframes the levels interpolate
  // with smoothstep, so act changes settle over 0.045 of the
  // loop, aligned with the shot boundaries (0.30 / 0.567 /
  // 0.80 / 0.90 — the shots' own fractions of the 30 s
  // loop). The Ueno micro settle is tighter (0.90 -> 0.93):
  // the beat is 3 s and the hold must land inside it.
  const FLOOR = 0.22;
  const KEYS: Array<[number, [number, number, number, number, number, number]]> = [
    [0.300, [1, 1, 1, 1, 1, 1]],
    [0.345, [1, FLOOR, FLOOR, 1, FLOOR, FLOOR]], // east act {0, 3}
    [0.567, [1, FLOOR, FLOOR, 1, FLOOR, FLOOR]],
    [0.612, [FLOOR, 1, 1, FLOOR, 1, FLOOR]], // south-west act {1, 2, 4}
    [0.800, [FLOOR, 1, 1, FLOOR, 1, FLOOR]],
    [0.845, [1, FLOOR, FLOOR, FLOOR, FLOOR, 1]], // extremes act {0, 5}
    [0.900, [1, FLOOR, FLOOR, FLOOR, FLOOR, 1]],
    [0.930, [FLOOR, FLOOR, FLOOR, FLOOR, FLOOR, 1]], // Ueno micro beat {5} (session 2)
    [0.970, [FLOOR, FLOOR, FLOOR, FLOOR, FLOOR, 1]],
  ];
  const level = (g: number): number => {
    if (u <= KEYS[0][0]) return 1; // still assembling: arrived groups hold full
    for (let k = 0; k < KEYS.length - 1; k++) {
      const [u0, v0] = KEYS[k];
      const [u1, v1] = KEYS[k + 1];
      if (u <= u1) {
        const s = smoothstep((u - u0) / (u1 - u0));
        return v0[g] + (v1[g] - v0[g]) * s;
      }
    }
    return KEYS[KEYS.length - 1][1][g];
  };
  // The loop-out fade: the portrait dissolves in the last 3%
  // and re-assembles from black, so the wrap itself is
  // continuous (the bend discipline).
  const fade = 1 - ramp(0.97, 1.0);
  const emphasis = [0, 1, 2, 3, 4, 5].map(g => ramp(ARRIVE[g][0], ARRIVE[g][1]) * level(g) * fade) as [number, number, number, number, number, number];
  const phase = u < 0.058 ? "assemble-ryogoku"
    : u < 0.106 ? "assemble-koto"
    : u < 0.154 ? "assemble-hamarikyu"
    : u < 0.202 ? "assemble-palace-south"
    : u < 0.250 ? "assemble-throat"
    : u < 0.300 ? "assemble-ueno"
    : u < 0.567 ? "act-east"
    : u < 0.800 ? "act-southwest"
    : u < 0.900 ? "act-extremes"
    : "act-ueno";
  return { phase, emphasis };
}

// EXP-073: the edit-spark clock. The loop plays ONE real year
// of OpenStreetMap edits (the baked window, cfg.startISO for
// 365 days) linearly across the loop's loopSec seconds — the
// mapping is the piece's only time edit, and the caption
// states it (1 second = about 12 days at the recipe's 30 s).
// sparkClockAt maps the loop-reduced elapsed to the replay
// instant: timeSec is what the spark desc's shader ages
// births against (the births were baked in the same replay
// seconds by scripts/build_edit_sparks.py), and dateISO /
// dateLabel name the real calendar day the replay has
// reached, for the probe and the caption. The year is 365
// days exactly (2025-12-01 -> 2026-12-01, the gate's window).
// Pure; the viewer and the tests share it.
export function sparkClockAt(elapsedSec: number, cfg: { loopSec: number; startISO: string }): { timeSec: number; dateISO: string; dateLabel: string } {
  const timeSec = Math.min(Math.max(0, elapsedSec), cfg.loopSec);
  const startMs = Date.parse(`${cfg.startISO}T00:00:00Z`);
  const date = new Date(startMs + (timeSec / cfg.loopSec) * 365 * 86400000);
  const y = date.getUTCFullYear(), m = date.getUTCMonth() + 1, d = date.getUTCDate();
  const pad = (v: number) => String(v).padStart(2, "0");
  return { timeSec, dateISO: `${y}-${pad(m)}-${pad(d)}`, dateLabel: `${y}年${m}月${d}日` };
}

// EXP-073 session 2: the view law. Session 1's sprites were a
// fixed 45 m at every distance, so in the station close shot
// (3,400 m) each disc covered ~2.8x the screen width it covers
// in the wide (9,500 m) and the hotspot's simultaneous sparks
// summed into one light mass — the densest data lost its
// individuals exactly where it is densest (CHECK 1). The law
// keys off the frame's camera distance: the sprite's WORLD
// size scales in proportion to distance between the recipe's
// two registered anchors (viewNearM / viewFarM), which holds
// its SCREEN size constant, and the peak lerps from closePeak
// at the near anchor to the authored peak at the far anchor.
// The close peak (1.25) writes luminance 0.495 through the
// recipe's tint — just under the 0.55 bloom threshold, core
// displaying (247, 190, 143) against the wide peak's (251,
// 198, 153): the same hot gold, minus the bloom that fused
// neighbours (derivation: ~/workspace/.tmp/exp073s2/
// close_chain.py, session 1's chain C). At and beyond the far
// anchor the values are the authored ones EXACTLY, so the
// wide shot's verified read is untouched; at and inside the
// near anchor the close values hold. Pure; the viewer and
// the tests share it.
export function sparkViewAt(cameraDistanceM: number, cfg: { sizeM: number; peak: number; closePeak: number; viewNearM: number; viewFarM: number }): { sizeM: number; peak: number } {
  const t = Math.min(1, Math.max(0, (cameraDistanceM - cfg.viewNearM) / (cfg.viewFarM - cfg.viewNearM)));
  const dist = cfg.viewNearM + (cfg.viewFarM - cfg.viewNearM) * t;
  return { sizeM: cfg.sizeM * (dist / cfg.viewFarM), peak: cfg.closePeak + (cfg.peak - cfg.closePeak) * t };
}

// EXP-051: the usage-ridge clock. The loop is usageCount beats
// of beatSec; each beat shows ONE usage of the ridge and runs
// the flip clock's shape inside itself: the flat map (extrude
// 0, tiles already shaded by THIS beat's usage values) for
// flatSec, a smoothstep rise over riseSec, a hold, and a
// smoothstep sink over the beat's final sinkSec back to the
// flat map. The usage index switches exactly at the beat
// boundary, where the extrusion is 0 on both sides — so the
// incoming usage's flat map is what the sink lands on, no
// height of one usage ever blends into another's (a height
// crossfade, the volumeClassAt/looks form, would draw volumes
// no usage measured), and the seam at the wrap is exact for
// the same reason. index is the beat's usage (0-based, the
// USAGE_RIDGE_ORDER of src/usageCells.ts), beatElapsed the
// seconds since the beat began, phase names the segment for
// the caption. Pure, shared between viewer.ts (via
// stageFrame) and the tests.
export function usageRidgeAt(elapsedSec: number, cfg: { usageCount: number; beatSec: number; flatSec: number; riseSec: number; sinkSec: number }): { index: number; beatElapsed: number; extrude: number; phase: "flat" | "rise" | "hold" | "fall" } {
  const total = cfg.usageCount * cfg.beatSec;
  const t = ((elapsedSec % total) + total) % total;
  // 1e-9 epsilon on the beat quotient, the calendarDayAt
  // discipline: a beat must not start one tick late at its
  // exact nominal second.
  const index = Math.min(cfg.usageCount - 1, Math.floor(t / cfg.beatSec + 1e-9));
  const beatElapsed = Math.max(0, t - index * cfg.beatSec);
  // Segment boundaries belong to the NEW segment (the same
  // discipline): each in-segment test carries the 1e-9 epsilon,
  // because decimal segment sums like 1.5 + 1.2 land a hair off
  // the nominal second in binary floating point and the modulo
  // round-trip costs another hair — without it the hold would
  // start one tick late at its exact nominal second. The
  // extrusion is continuous across every boundary (smoothstep
  // endpoints 0 and 1), so the shift is invisible.
  if (beatElapsed + 1e-9 < cfg.flatSec) return { index, beatElapsed, extrude: 0, phase: "flat" };
  if (beatElapsed + 1e-9 < cfg.flatSec + cfg.riseSec) return { index, beatElapsed, extrude: smoothstep((beatElapsed - cfg.flatSec) / cfg.riseSec), phase: "rise" };
  if (beatElapsed + 1e-9 < cfg.beatSec - cfg.sinkSec) return { index, beatElapsed, extrude: 1, phase: "hold" };
  return { index, beatElapsed, extrude: 1 - smoothstep((beatElapsed - (cfg.beatSec - cfg.sinkSec)) / cfg.sinkSec), phase: "fall" };
}

// EXP-050: one cell's storeys-sum class. The thresholds are the
// recipe's baked percentile landmarks of the measured field
// (EXP-050.md: the [50 / 80 / 95 / 99] percentile values of the
// per-cell storeys sums over the 1,048 standing cells of
// src/storeysCells.ts — the EXP-041 percentile prescription,
// applied to the flat channel EXP-044's verdict assigned this
// quantity to). Unlike volumeClassOf, a sum of 0 HAS a class:
// seven standing cells honestly record only 0-storey buildings,
// and zero is a recorded value, not missing data — they take
// class 0 like any other low cell. A value that is not a finite
// non-negative number has no class (-1). Pure, shared between
// viewer.ts (the caption table) and the tests; the map mesh
// applies the same rule from the same recipe thresholds.
export function storeysClassOf(value: unknown, thresholds: number[]): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return -1;
  let c = 0;
  for (const t of thresholds) if (value >= t) c++;
  return c;
}

// EXP-075: the town class rule — a town's class is the count of
// volume-per-resident thresholds its real ratio meets or
// exceeds, with one structural case the ratio alone cannot say:
// a town whose resident population is exactly 0 has an UNBOUNDED
// ratio (any volume over nobody), so it takes the top class
// outright. The population is the 2020 census's resident
// population （常住人口) at town granularity — it is never
// distributed onto individual buildings (the gate's bar (c)).
// Pure, shared between viewer.ts (the caption table) and the
// tests; src/townMapMesh.ts applies the same rule from the same
// recipe thresholds.
export function townClassOf(pop: unknown, vpr: unknown, thresholds: number[]): number {
  if (typeof pop !== "number" || !Number.isFinite(pop) || pop < 0) return -1;
  if (pop === 0) return thresholds.length;
  if (typeof vpr !== "number" || !Number.isFinite(vpr) || vpr < 0) return -1;
  let c = 0;
  for (const t of thresholds) if (vpr >= t) c++;
  return c;
}

// EXP-050: the assembly clock. The flat map builds itself from
// the densest floor-mass down: after an opening beat of darkness
// (startSec), the classes reveal one per stepSec in DESCENDING
// order (highest storeys-sum class first) and ACCUMULATE — once
// a class is on the map it stays — until the complete map holds
// to the wrap, where the loop resets to darkness (the hard
// reset of EXP-037/040's grammar). step is how many classes
// have been revealed (0..classCount); minClass is the lowest
// class index currently on the map (classCount - step, so
// classCount itself before the first reveal — nothing is on);
// flashClass is the class that entered at the current step
// while stepElapsed is inside flashSec (the entry flash — the
// fronts' 0.45 s grammar), else -1. phase names the segment
// for the caption. Pure, shared between viewer.ts (via
// stageFrame) and the tests.
export function storeysMapAt(elapsedSec: number, totalSec: number, cfg: { classCount: number; startSec: number; stepSec: number; flashSec: number }): { step: number; stepElapsed: number; minClass: number; flashClass: number; phase: "empty" | "assemble" | "hold" } {
  const t = ((elapsedSec % totalSec) + totalSec) % totalSec;
  if (t < cfg.startSec) return { step: 0, stepElapsed: t, minClass: cfg.classCount, flashClass: -1, phase: "empty" };
  // 1e-9 epsilon on the step quotient, the calendarDayAt
  // discipline: decimal boundaries like 2 + 3.6 land a hair
  // below the integer in binary floating point, and without
  // it a class would enter one tick late at its exact
  // nominal second.
  const step = Math.min(cfg.classCount, 1 + Math.floor((t - cfg.startSec) / cfg.stepSec + 1e-9));
  const stepElapsed = t - (cfg.startSec + (step - 1) * cfg.stepSec);
  const minClass = cfg.classCount - step;
  const flashClass = stepElapsed < cfg.flashSec ? minClass : -1;
  // The last class's entry step is a full step like the others
  // (session-2 fix): it stays "assemble" until its own step
  // duration has elapsed — startSec + stepSec x classCount —
  // and only then becomes "hold". Labelling it "hold" from its
  // first instant swallowed the bottom class's entry phase
  // entirely (CHECK 1: its caption was never observed in ~210 s
  // of loops). The 1e-9 epsilon is the same boundary discipline
  // as the step quotient above.
  const phase = step === cfg.classCount && stepElapsed + 1e-9 >= cfg.stepSec ? "hold" : "assemble";
  return { step, stepElapsed, minClass, flashClass, phase };
}

// EXP-040: the calendar clock. One rule — the loop plays ONE
// real month of Tokyo Skytree's lighting calendar in equal HARD
// day cuts: day k owns [k x total/dayCount, (k+1) x total/dayCount)
// of the loop, with no crossfade (days are discrete; a fade would
// blur the calendar — the EXP-036 phase grammar). Returns the day
// index within the month and the seconds since that day began.
// Pure, shared between viewer.ts (via stageFrame) and the tests.
export function calendarDayAt(elapsedSec: number, totalSec: number, dayCount: number): { index: number; dayElapsed: number } {
  const t = ((elapsedSec % totalSec) + totalSec) % totalSec;
  const daySec = totalSec / dayCount;
  // 1e-9 epsilon on the day quotient: decimal boundaries like
  // 3 x (24/31) land a hair below 3 in binary floating point;
  // without it a day would start one tick late at its exact
  // nominal second (the EXP-029 audit pattern).
  const index = Math.min(dayCount - 1, Math.floor(t / daySec + 1e-9));
  return { index, dayElapsed: Math.max(0, t - index * daySec) };
}

// EXP-040: one feature against the day's state. The separation is
// STRUCTURAL ONLY (the EXP-030 lesson — zero hue difference): on a
// 粋 (iki) day every building is lit, whatever its record; on a 雅
// (miyabi) day only the real tower stratum is lit — a building
// whose real bldg:measuredHeight is at or above the recipe's
// threshold; a building with no measured height can never enter
// the stratum, so it stays dark on 雅 days while lighting on 粋
// days (the asymmetry is specified in EXP-040.md and is NOT
// narrated in the captions). On any other day （幟 / a special
// lighting) nothing lights: the calendar ordered a colour this
// piece does not draw, and the city answers with darkness. Pure,
// shared between viewer.ts and the tests.
export function calendarLit(kind: string, height: unknown, thresholdM: number): boolean {
  if (kind === "iki") return true;
  if (kind === "miyabi") return typeof height === "number" && Number.isFinite(height) && height >= thresholdM;
  return false;
}

// EXP-058: one volume class against the day's standing rule.
// The calendar decides which of EXP-041's volume classes STAND
// (extruded) that day — 粋 (iki): every class stands; 雅
// (miyabi): ONLY the top class stands (the director's re-cut,
// EXP-058.md: with EXP-041's upper band of classes 4+5 the
// standing-volume ratio against 粋 was 1.246x, failing the
// queue's pre-registered 2x bar, because the class boundaries
// are percentiles of BUILDINGS while a cell sums ~24 buildings
// — the modal cell is class 4; with the top class alone the
// ratio is 6.51x and the rule stays one line); 幟 / special
// days: no class stands, the ridge is gone. classIndex is the
// volumeClassOf index (0 = lowest .. classCount-1 = top).
// Pure, shared between viewer.ts and the tests.
export function calendarRidgeClassStands(kind: string, classIndex: number, classCount: number): boolean {
  if (kind === "iki") return true;
  if (kind === "miyabi") return classIndex === classCount - 1;
  return false;
}

// EXP-058: the per-class extrusion factors at a moment inside
// a day. Days are discrete (the calendarDayAt hard cut — the
// DATE and the caption change at the boundary), but the
// silhouette re-composes over the day's first transitionSec:
// each class's factor smoothsteps from the PREVIOUS day's
// standing target to today's. A class standing on both days
// never moves (its factor is 1 throughout — a 雅 run inside a
// 粋 stretch holds the crown), and a class flat on both days
// stays 0. prevKind undefined means "no previous day" and
// yields today's targets immediately (the viewer always
// passes the wrapped previous day of the baked month, so the
// loop seam — Oct 31 (other) into Oct 1 (other) — is exact).
// Returns one factor per class, lowest first. Pure, shared
// between viewer.ts (via the desc's setClassFactors) and the
// tests.
export function calendarRidgeFactorsAt(prevKind: string | undefined, kind: string, dayElapsed: number, transitionSec: number, classCount: number): number[] {
  const blend = transitionSec > 0 ? smoothstep(dayElapsed / transitionSec) : 1;
  const factors: number[] = [];
  for (let c = 0; c < classCount; c++) {
    const to = calendarRidgeClassStands(kind, c, classCount) ? 1 : 0;
    const from = prevKind === undefined ? to : calendarRidgeClassStands(prevKind, c, classCount) ? 1 : 0;
    factors.push(from + (to - from) * blend);
  }
  return factors;
}

// EXP-045: one feature against the Tocho day's state. The memo's
// rule — 新宿の街は、都庁が色づく日にだけ塔の層が灯る: on a
// "special" day (the official diary carries at least one dated
// special light-up programme for 都庁第一本庁舎 that day — the
// baked table in src/tochoCalendar.ts) ONLY the real tower
// stratum lights: a building whose real bldg:measuredHeight is
// at or above the recipe's threshold. The anchor building
// itself （東京都庁第一本庁舎， gml:name'd, recorded height
// 226.0 m — the field's tallest) is in the stratum by its own
// record, with no special case. A building with no measured
// height can never enter the stratum. On a "none" day (no dated
// programme in the record) nothing lights — the state is a
// statement about the calendar, never about the real building's
// night (EXP-045.md, the DATA PARTIAL adaptation). The
// separation is STRUCTURAL ONLY, the EXP-030 lesson: the lit
// value is the same porcelain as EXP-040's, and the programmes'
// real colours exist only as words in the caption. Pure, shared
// between viewer.ts and the tests.
export function tochoLit(kind: string, height: unknown, thresholdM: number): boolean {
  return kind === "special" && typeof height === "number" && Number.isFinite(height) && height >= thresholdM;
}

// One shot's camera interpolation — the single implementation,
// shared by stageFrame's shot loop and gateCameraAt below:
// ease the from-camera toward the to-camera by the shot's own
// easing over its duration (heading takes the short way round).
function interpolateCamera(
  from: PlaceDef["camera"],
  to: PlaceDef["camera"],
  shot: { durationSec: number; ease?: "linear" | "inout" | "out" },
  remaining: number,
): PlaceDef["camera"] {
  const t = Math.min(1, remaining / shot.durationSec);
  const eased = shot.ease === "inout" ? t * t * (3 - 2 * t) : shot.ease === "out" ? 1 - (1 - t) ** 3 : t;
  const camera = { ...from };
  for (const key of Object.keys(camera) as Array<keyof PlaceDef["camera"]>) {
    const delta = key === "heading" ? ((to[key] - from[key]) % 360 + 540) % 360 - 180 : to[key] - from[key];
    camera[key] = from[key] + delta * eased;
  }
  camera.heading = (camera.heading % 360 + 360) % 360;
  return camera;
}

// EXP-052 session 2: the gate route's camera at a loop elapsed
// — a second, independent shot path interpolated with exactly
// stageFrame's own rules (start = the route's opening camera,
// each shot a travel to its keyframe). The radius-gated ridge's
// centre follows THIS camera's ground point, not the visible
// stage camera's: session 1 coupled the gate to the visible
// camera, whose route framing slid the flat field to the
// frame's edge (CHECK 1), and widening that camera cannot
// contain the field at any distance (the ground below an
// interior camera sits at fy = -1/(tan|pitch| x tan(22.5 deg))
// ~= -2.03 at pitch -50, independent of distance — the
// measurement is recorded in EXP-052.md). So the visible
// camera parks on EXP-039's wide and the gate travels its
// route as a virtual viewpoint; the gate LAW and the ground
// point's definition (cameraGroundPoint) are unchanged. Pure,
// shared between stageFrame and the tests.
export function gateCameraAt(
  base: PlaceDef["camera"],
  route: { start?: Partial<PlaceDef["camera"]>; shots: Array<{ camera: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number }; durationSec: number; ease?: "linear" | "inout" | "out" }> },
  elapsedSec: number,
): PlaceDef["camera"] {
  let from = { ...base, ...route.start };
  let remaining = elapsedSec;
  for (let i = 0; i < route.shots.length; i++) {
    const shot = route.shots[i];
    const to = { ...base, ...shot.camera };
    if (remaining <= shot.durationSec || i === route.shots.length - 1) {
      return interpolateCamera(from, to, shot, remaining);
    }
    remaining -= shot.durationSec;
    from = to;
  }
  throw new Error("Gate route requires at least one shot");
}

// EXP-059: the lens gate factor — the radius gate's INTERSECTION.
// A cell stands at full height only inside BOTH walkers' discs:
// its factor is the MINIMUM of the two single-gate factors
// (radiusGateFactor applied to each walker's distance), so the
// band behaviour is inherited whole — a cell leaves the lens by
// crossing EITHER rim, easing across that rim's band, and the
// lens factor is 1 only where both factors are 1 (centre within
// radiusM - bandM of both walkers). This function is the law in
// JS; the lens ridge's vertex shader (src/lensRidgeMesh.ts)
// evaluates the identical expression per cell. Pure, shared
// between stage.ts's stageFrame consumers and the tests.
export function lensGateFactorAt(distance1M: number, distance2M: number, radiusM: number, bandM: number): number {
  return Math.min(radiusGateFactor(distance1M, radiusM, bandM), radiusGateFactor(distance2M, radiusM, bandM));
}

// EXP-059: the two walkers' ground points at a loop elapsed.
// Each walker travels its OWN gate route (gateCameraAt — the
// one route interpolation, EXP-052 session 2), and its centre
// is that route camera's ground point (cameraGroundPoint —
// EXP-035's definition, unchanged). The pairing is the recipe's:
// P1b, both walkers phased at C (Marunouchi) — walker 1 runs
// C -> A -> B -> C, walker 2 the counter-rotation
// C -> B -> A -> C — so the two coincide at C at the loop seam,
// separate, cross once mid-loop on the A-B leg (the Yurakucho
// side), and re-converge on C at the wrap. Pure, shared between
// stageFrame and the tests.
export function lensGateCentersAt(
  base: PlaceDef["camera"],
  routes: [
    { start?: Partial<PlaceDef["camera"]>; shots: Array<{ camera: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number }; durationSec: number; ease?: "linear" | "inout" | "out" }> },
    { start?: Partial<PlaceDef["camera"]>; shots: Array<{ camera: Partial<PlaceDef["camera"]> & { lng?: number; lat?: number }; durationSec: number; ease?: "linear" | "inout" | "out" }> },
  ],
  elapsedSec: number,
): [{ lng: number; lat: number }, { lng: number; lat: number }] {
  const centers = routes.map((route) => {
    const ground = cameraGroundPoint(gateCameraAt(base, route, elapsedSec));
    return { lng: ground.lng, lat: ground.lat };
  });
  return [centers[0], centers[1]];
}

// EXP-059: the lens's life, as a phase clock. The phases are
// MEASURED, not designed: the route-measurement gate
// (~/workspace/.tmp/exp059/gate.py, EXP-059.md) sampled the
// full-height lens-cell count over the 24 s loop at dt = 0.02
// and found the lens alive on [0, 3.88], [10.74, 13.26] and
// [20.12, 24] — born at the C coincidence (83 cells, the
// Otemachi peak among them), dead for 6.84 s, reborn at the
// mid-loop crossing (85 cells at t ~= 11.98, peak 137.8 m),
// dead again for 6.84 s, and reborn as the walkers re-converge
// on C into the seam. The edges below are the measured
// zero-crossings (first empty / first alive sample), scaled to
// the loop's total; the tests recompute the profile through
// lensGateCentersAt + the baked cells and pin the crossings
// against this table. Phase 0 and phase 4 are the SAME meeting
// (the C coincidence) split by the seam: 0 is its opening
// half, 4 its converging return. Pure, shared between
// stageFrame (publication) and the tests; the viewer only
// narrates the index.
export function lensPhaseAt(elapsedSec: number, totalSec: number): { index: number; phaseElapsed: number } {
  const t = ((elapsedSec % totalSec) + totalSec) % totalSec;
  const edges = [3.9, 10.74, 13.28, 20.12].map((s) => (s * totalSec) / 24);
  // 1e-9 epsilon on the edges, the calendarDayAt discipline:
  // the scaled edge (3.9 x 24 / 24) can land one ulp above the
  // nominal second in binary floating point, and without it
  // the phase would turn one tick late at its exact edge.
  let index = 0;
  while (index < edges.length && t + 1e-9 >= edges[index]) index++;
  const start = index === 0 ? 0 : edges[index - 1];
  return { index, phaseElapsed: t - start };
}

// EXP-066: the gaze band's climb, as a pure clock. The band
// rises through the tower's measured heights at a CONSTANT
// rate while it moves (rate = the full span / climbSec, where
// climbSec is the cycle's total MOVING time): at t = 0 its
// centre sits exactly one band (half + feather) BELOW the
// lowest point (23.56 m — the dataset's minimum, not the
// ground: the foot complex carries no points, EXP-064's
// filter), so the piece opens dark and the first points catch
// as the band's feather reaches them; the centre ends one
// band ABOVE the highest point (634.88 m, the geometry's real
// top) and the tower is dark again. Constant rate, because
// the law is a climb through real heights: any easing would
// make the band's speed a lie about the metres it passes.
// Session 2 (CHECK 1's prescription): the climb now PAUSES
// at each observation deck (cfg.decksM — the Tembo Deck at
// 350 m and the Tembo Galleria at 450 m, the tower's real
// viewing heights) for cfg.dwellSec, the band resting at the
// deck as if gazing; and the held dark after the climb is
// what remains of the cycle (24 - 19.6 moving - 2 x 1.2
// dwell = 2.0 s). Session 1's design said "4 s parked", but
// CHECK 1 measured ~7-8 s of perceived dark: the parked
// phase plus the fade tails at the sparse extremes (the
// antenna's few points thin out well before the centre
// clears the top, and the foot's first points are sparse).
// The overshoot itself stays at one full band at both ends,
// so both ends of the moving span are exactly dark at the
// instants they are reached and the cycle wrap (top-dark to
// foot-dark) is invisible. Pure, shared between stageFrame
// (publication) and the tests; the desc only receives the
// centre (skytreePointsMesh.ts's setBand) and the viewer
// narrates the phase (and the deck, while dwelling).
export function gazeBandAt(elapsedSec: number, cfg: { cycleSec: number; climbSec: number; bandHalfM: number; featherM: number; bottomM: number; topM: number; decksM: number[]; dwellSec: number }): { centerM: number; phase: "climb" | "dwell" | "dark"; deckM?: number } {
  const t = ((elapsedSec % cfg.cycleSec) + cfg.cycleSec) % cfg.cycleSec;
  const from = cfg.bottomM - cfg.bandHalfM - cfg.featherM;
  const to = cfg.topM + cfg.bandHalfM + cfg.featherM;
  const rate = (to - from) / cfg.climbSec;
  const decks = [...cfg.decksM].filter((d) => d > from && d < to).sort((a, b) => a - b);
  // Segment walk with the calendarDayAt epsilon discipline
  // (1e-9 on the edges): a segment edge belongs to the NEXT
  // segment, so at a deck's arrival instant the phase is
  // already the dwell and the centre is exactly the deck.
  let tCursor = 0;
  let prev = from;
  for (const deck of decks) {
    const climbEnd = tCursor + (deck - prev) / rate;
    if (t + 1e-9 < climbEnd) return { centerM: prev + rate * (t - tCursor), phase: "climb" };
    if (t + 1e-9 < climbEnd + cfg.dwellSec) return { centerM: deck, phase: "dwell", deckM: deck };
    tCursor = climbEnd + cfg.dwellSec;
    prev = deck;
  }
  const climbEnd = tCursor + (to - prev) / rate;
  if (t + 1e-9 < climbEnd) return { centerM: prev + rate * (t - tCursor), phase: "climb" };
  return { centerM: to, phase: "dark" };
}

// EXP-070: the band-tracking camera — the re-draw's ONE new
// element (queue 7 draw 2, under EXP-066's binding
// prescription 1). EXP-066 proved the band law and the point
// desc, then lost on presentation scale alone: in any
// whole-tower framing the lit slice stayed 15-30 px wide
// (the tower's width/height ratio is ~1/10), and session 2's
// "come closer + lower the angle" enlarged the foreground
// ground instead of the tower. The offline prep
// (~/workspace/.tmp/exp070/README.md, verified against the
// dataset and projCal before any code) fixed the law this
// function implements verbatim:
//
//   - the HORIZONTAL distance is a constant horizM (230 m)
//     at every height — the vertical slice is what fixes the
//     distance, not the width: the 150 m slice (band core
//     110 m + feather) fills 98.4% of the calibrated frame
//     height, and the cross-section width follows as the
//     remainder (480 px at the foot, 363 px at the Tembo
//     Deck's flare, 230 px at 500 m, 98 px on the antenna
//     rod — EXP-066's 15-30 px failure becomes 12-16x at the
//     heights where the cross-section's SHAPE is the read).
//   - the look-at is the band centre ON THE TOWER AXIS (the
//     SDK camera's target elevation — the camera object's
//     `height`), so the slice stays centred by construction;
//     outside the tower's span the centre is clamped to
//     [bottomM, topM]: during the overshoot at both ends the
//     lit slice sits at the foot / the top, and the camera
//     rests there with it.
//   - the camera altitude is targetH - horizM x tan(pitchDeg)
//     (pitchDeg = +12 deg, looking UP), clamped below at
//     minCamAltM (10 m): for targetH >= ~59 m the pitch is
//     exactly +12 deg (the horizon sits at NDC -0.641, the
//     ground share ~18% of the frame height — prescription
//     4 met by the pitch law itself, no ground mechanism);
//     across the foot zone (targetH < ~59 m) the clamp
//     relaxes the pitch toward ~3.4 deg and the ground share
//     rises to ~40% at the very foot — the prep's recorded
//     honest limit 1 (the triangular-lattice foot lives in
//     that zone, and the ground there is the body's anchor).
//   - the heading is FIXED through the climb (EXP-066's
//     three headings are retired to the context view): a
//     rotating tracking camera would compound the band's
//     relative motion, and the absolute-height cues are the
//     residue ghost, the ground streaming below the +12 deg
//     look-up, and the loop-boundary context view.
//   - the whole-tower context view (EXP-066 session 2's
//     principal keyframe: 2,450 m / 335 / -6, target height
//     0) is held ONLY across the held dark at the loop
//     boundary — blended in over blendSec as the dark phase
//     opens, held, then blended back out over blendSec from
//     the wrap, so the seam is continuous and the body's
//     place is re-established once per loop. During dwells
//     the band centre is constant, so the camera is still:
//     the gaze rests when the band rests.
//
// The distance the SDK consumes is the 3D ray length
// (hypot(horizM, rise)), so the horizontal distance the
// prep's table is computed in stays exactly horizM. Pure,
// shared between stageFrame (publication) and the tests;
// the prep's table is the tests' pre-registered expectation.
export function skytreeTrackCameraAt(
  base: PlaceDef["camera"],
  cfg: { cycleSec: number; climbSec: number; bandHalfM: number; featherM: number; bottomM: number; topM: number; decksM: number[]; dwellSec: number; trackCamera: { horizM: number; pitchDeg: number; minCamAltM: number; heading: number; blendSec: number; context: { distance: number; heading: number; pitch: number } } },
  elapsedSec: number,
): PlaceDef["camera"] & { height: number } {
  const track = cfg.trackCamera;
  const t = ((elapsedSec % cfg.cycleSec) + cfg.cycleSec) % cfg.cycleSec;
  const band = gazeBandAt(elapsedSec, cfg);
  const targetH = Math.min(cfg.topM, Math.max(cfg.bottomM, band.centerM));
  const dropFull = track.horizM * Math.tan((track.pitchDeg * Math.PI) / 180);
  const camAlt = Math.max(track.minCamAltM, targetH - dropFull);
  const rise = targetH - camAlt;
  const tracking: PlaceDef["camera"] & { height: number } = {
    ...base,
    distance: Math.hypot(track.horizM, rise),
    heading: track.heading,
    pitch: (Math.atan2(rise, track.horizM) * 180) / Math.PI,
    height: targetH,
  };
  const context: PlaceDef["camera"] & { height: number } = {
    ...base,
    distance: track.context.distance,
    heading: track.context.heading,
    pitch: track.context.pitch,
    height: 0,
  };
  // The dark phase opens when the moving time and the
  // in-range deck dwells are spent (gazeBandAt's own segment
  // accounting: decks outside the overshoot span never
  // dwell). Blend weight: 0 = tracking, 1 = context.
  const from = cfg.bottomM - cfg.bandHalfM - cfg.featherM;
  const to = cfg.topM + cfg.bandHalfM + cfg.featherM;
  const decksInRange = cfg.decksM.filter((d) => d > from && d < to).length;
  const darkStart = cfg.climbSec + decksInRange * cfg.dwellSec;
  let w = 0;
  if (band.phase === "dark") w = smoothstep((t - darkStart) / track.blendSec);
  else if (t < track.blendSec) w = 1 - smoothstep(t / track.blendSec);
  if (w <= 0) return tracking;
  if (w >= 1) return context;
  const headingDelta = ((context.heading - tracking.heading) % 360 + 540) % 360 - 180;
  return {
    ...base,
    distance: tracking.distance + (context.distance - tracking.distance) * w,
    heading: ((tracking.heading + headingDelta * w) % 360 + 360) % 360,
    pitch: tracking.pitch + (context.pitch - tracking.pitch) * w,
    height: tracking.height + (context.height - tracking.height) * w,
  };
}

// ?stage=<recipeId> is the sole autoplay convention. Each shot is a travel
// from the preceding target (initially effectiveCamera) to base + overrides.
export function stageFrame(recipe: Recipe, elapsedSec: number) {
  const performance = recipe.performance!;
  const total = performance.shots.reduce((sum, shot) => sum + shot.durationSec, 0);
  const finished = !performance.loop && elapsedSec >= total;
  const elapsed = finished ? total : Math.max(0, elapsedSec) % total;
  const base = PLACES[recipe.place].camera;
  let from = { ...base, ...recipe.cameraOverride };
  // The recipe target (base + cameraOverride), captured before the
  // shot loop reassigns `from`: the front's default strike center,
  // published as frontCenters for single-center front recipes.
  const target = { ...base, ...recipe.cameraOverride };
  let remaining = elapsed;
  for (let i = 0; i < performance.shots.length; i++) {
    const shot = performance.shots[i];
    const to = { ...base, ...shot.camera };
    if (remaining <= shot.durationSec || i === performance.shots.length - 1) {
      let camera = interpolateCamera(from, to, shot, remaining);
      // EXP-026: one clock drives the sun. A sunSweep performance
      // interpolates the atmosphere date linearly across the whole
      // timeline (the loop wrap restarts the sweep, the same way humo's
      // Day 17 play mode wraps the day). Recipes without sunSweep get
      // undefined and the viewer never touches the atmosphere date.
      const sunDate = performance.sunSweep ? new Date(Date.parse(performance.sunSweep.fromIso) + (Date.parse(performance.sunSweep.toIso) - Date.parse(performance.sunSweep.fromIso)) * (elapsed / total)).toISOString() : undefined;
      // EXP-027: the gaze band rides the stage camera itself. The band's
      // height is the camera's height above the target plane
      // (distance x sin|pitch|), computed from the already-interpolated
      // camera, so the lit stratum is always the one at the viewer's eye
      // level. Recipes without performance.band get undefined and the
      // viewer never touches the band state.
      const bandHeight = performance.band ? camera.distance * Math.sin(Math.abs(camera.pitch) * Math.PI / 180) : undefined;
      // EXP-028: the sound front. One clock, real physics: the front's
      // radius is the speed of sound x the time since this cycle's
      // flash (elapsed modulo the recipe's cycleSec), and frontPlace
      // is the readout's place name — the last named radius the front
      // has passed. Pure functions of elapsed, like the water level.
      // Recipes without performance.front get undefined and the
      // viewer never touches the front state.
      let frontRadius: number | undefined;
      let frontPlace: string | undefined;
      let frontCenters: Array<{ lng: number; lat: number; label?: string }> | undefined;
      let frontIntersections: Array<{ lng: number; lat: number }> | undefined;
      if (performance.front) {
        frontRadius = performance.front.speed * (elapsed % performance.front.cycleSec);
        if (performance.front.places) {
          for (const p of performance.front.places) if (frontRadius >= p.at) frontPlace = p.label;
        }
        // EXP-049: the strike centers the front expands from,
        // published with the radius so the viewer's style and the
        // drawn rings share one source (the style takes the min
        // distance over them — frontDistanceAt). A recipe may name
        // the centers explicitly (front.centers: EXP-049's two
        // simultaneous strikes, the target first); otherwise the
        // single center is the recipe target — exactly where
        // EXP-028/048 have always measured from.
        frontCenters = performance.front.centers
          ? performance.front.centers.map((c) => ({ lng: c.lng, lat: c.lat, label: c.label }))
          : [{ lng: target.lng, lat: target.lat }];
        // EXP-049 session 2: the rings' intersection points,
        // published for TWO-center fronts only (single-center
        // recipes get undefined and the viewer never touches the
        // marker state). Before the rings touch this is [] —
        // the intersections do not exist yet, honestly.
        if (performance.front.centers && performance.front.centers.length >= 2) {
          frontIntersections = frontIntersectionPoints(frontCenters, frontRadius);
        }
      }
      // EXP-066: the gaze band. One pure clock (gazeBandAt):
      // the band's centre height in metres, published for the
      // viewer's tick to hand to the point desc and for the
      // caption's height readout. Recipes without
      // performance.skytreeBand get undefined and the viewer
      // never touches the band state.
      let gazeBand: number | undefined;
      let gazeBandPhase: "climb" | "dwell" | "dark" | undefined;
      let gazeBandDeck: number | undefined;
      if (performance.skytreeBand) {
        const band = gazeBandAt(elapsed, performance.skytreeBand);
        gazeBand = band.centerM;
        gazeBandPhase = band.phase;
        gazeBandDeck = band.deckM;
        // EXP-070: the band-tracking camera. When the recipe
        // arms trackCamera, the published camera comes from
        // the tracking law (skytreeTrackCameraAt — the band
        // centre is its only input besides the clock), not
        // from the shot interpolation above: the recipe's
        // shots only tile the loop. Recipes without
        // trackCamera (EXP-066) keep their shot cameras
        // untouched.
        if (performance.skytreeBand.trackCamera) {
          camera = skytreeTrackCameraAt(base, { ...performance.skytreeBand, trackCamera: performance.skytreeBand.trackCamera }, elapsed);
        }
      }
      // EXP-029: the vanishing audit. Pure functions of the loop ratio:
      // auditStep is the step currently in its amber flag window
      // (1-based; 0 = no step is flagging right now), auditGoneThrough
      // is how many steps have fully applied (their class is hidden and
      // stays hidden), auditLabel names what the readout shows — the
      // flagging step, the last applied step, or the final state.
      // Recipes without performance.audit get undefined and the viewer
      // never touches the audit state.
      let auditStep: number | undefined;
      let auditGoneThrough: number | undefined;
      let auditLabel: string | undefined;
      if (performance.audit) {
        const ratio = elapsed / total;
        // 1e-9 epsilon: decimal boundaries like 4.8/24 land a hair
        // below 0.20 in binary floating point; without it a step
        // would apply one tick late at its exact nominal second.
        auditStep = 0;
        auditGoneThrough = 0;
        auditLabel = "監査開始前";
        performance.audit.steps.forEach((step, i) => {
          if (ratio >= step.hide - 1e-9) {
            auditGoneThrough = i + 1;
            auditLabel = auditGoneThrough === performance.audit!.steps.length ? "完了 — 記録のある街だけが残った" : `${step.label} — 消去済み`;
          } else if (ratio >= step.from - 1e-9) {
            auditStep = i + 1;
            auditLabel = step.label;
          }
        });
      }
      // EXP-030: the looks cycle. Camera and instant are frozen; only
      // the material interpretation moves. Pure functions of elapsed:
      // the loop is divided into equal phases (one per look in the
      // cycle); each look holds pure for the first two thirds of its
      // phase, then crossfades into the next look over the last third
      // (smoothstepped), wrapping from the last look back to the
      // first. lookLabel names the DOMINANT interpretation (the
      // incoming look takes the name once the blend passes halfway).
      // Recipes without performance.looks get undefined and the
      // viewer never touches the look state.
      let lookIndex: number | undefined;
      let lookBlend: number | undefined;
      let lookLabel: string | undefined;
      // EXP-047: lookLine is the dominant STRUCTURAL look's
      // one-line structural definition (performance.looks
      // .structural — the caption publishes it next to the name).
      // MATERIALS-cycle recipes (EXP-030) never set it.
      let lookLine: string | undefined;
      if (performance.looks) {
        const structural = performance.looks.structural;
        const cycle = performance.looks.cycle;
        const count = structural ? structural.length : cycle ? cycle.length : 0;
        if (count > 0) {
          const phaseFloat = (elapsed / total) * count;
          lookIndex = Math.floor(phaseFloat) % count;
          const frac = phaseFloat - Math.floor(phaseFloat);
          lookBlend = frac <= 2 / 3 ? 0 : smoothstep((frac - 2 / 3) / (1 - 2 / 3));
          const dominantIndex = lookBlend < 0.5 ? lookIndex : (lookIndex + 1) % count;
          if (structural) {
            lookLabel = structural[dominantIndex].label;
            lookLine = structural[dominantIndex].line;
          } else if (cycle) {
            lookLabel = MATERIALS[cycle[dominantIndex]].label;
          }
        }
      }
      // EXP-031: the free-fall drop. Pure functions of elapsed: the
      // loop is divided into drop cycles of cycleSec; dropElapsed is
      // the seconds since this cycle's release (every cycle starts
      // from a fully dark city) and dropCycle counts the cycles.
      // The landing law itself (which building lands when) lives in
      // viewer.ts, keyed on each feature's real measured height via
      // landingTimeSec. Recipes without performance.drop get
      // undefined and the viewer never touches the drop state.
      let dropElapsed: number | undefined;
      let dropCycle: number | undefined;
      if (performance.drop) {
        dropCycle = Math.floor(elapsed / performance.drop.cycleSec);
        dropElapsed = elapsed % performance.drop.cycleSec;
      }
      // EXP-032: the sight corridor's phases. Pure functions of the
      // loop ratio, the audit pattern (1e-9 epsilon on the decimal
      // boundaries): phase 0 occluded (nothing flagged, nothing
      // hidden), phase 1 the blockers flag amber in camera-distance
      // order, phase 2 the corridor opens (blockers hide
      // nearest-first), phase 3 the hold on the revealed station.
      // corridorProgress is the progress WITHIN the current phase.
      // Recipes without performance.corridor get undefined and the
      // viewer never touches the corridor state.
      let corridorPhase: number | undefined;
      let corridorProgress: number | undefined;
      if (performance.corridor) {
        const ratio = elapsed / total;
        const { flagFrom, openFrom, holdFrom } = performance.corridor;
        if (ratio >= holdFrom - 1e-9) { corridorPhase = 3; corridorProgress = Math.min(1, (ratio - holdFrom) / (1 - holdFrom)); }
        else if (ratio >= openFrom - 1e-9) { corridorPhase = 2; corridorProgress = (ratio - openFrom) / (holdFrom - openFrom); }
        else if (ratio >= flagFrom - 1e-9) { corridorPhase = 1; corridorProgress = (ratio - flagFrom) / (openFrom - flagFrom); }
        else { corridorPhase = 0; corridorProgress = ratio / flagFrom; }
      }
      // EXP-033: the record clock. Pure functions of elapsed, the
      // EXP-031 drop pattern: the loop is divided into cycles of
      // cycleSec; recordElapsed is the seconds since this cycle's
      // start (every cycle restarts from the fully dark field) and
      // recordCycle counts the cycles. The class staging itself
      // (which class is lit at which second) lives in viewer.ts,
      // keyed on recordElapsed against the recipe's thresholds.
      // Recipes without performance.record get undefined and the
      // viewer never touches the record state.
      let recordElapsed: number | undefined;
      let recordCycle: number | undefined;
      if (performance.record) {
        recordCycle = Math.floor(elapsed / performance.record.cycleSec);
        recordElapsed = elapsed % performance.record.cycleSec;
      }
      // EXP-034: the two-ruler clock. Pure functions of elapsed, the
      // EXP-031 drop pattern: the loop is divided into cycles of
      // cycleSec; floorsElapsed is the seconds since this cycle's
      // start and floorsCycle counts the cycles. floorsAxis names
      // the ruler the cycle reads by — even cycles read by recorded
      // storeys ("storeys"), odd cycles re-read the same city by
      // measured height ("height"). The ignition laws themselves
      // live in the pure functions above (storeysTimeSec /
      // landingTimeSec) and are applied per feature in viewer.ts.
      // Recipes without performance.floors get undefined and the
      // viewer never touches the floors state.
      let floorsElapsed: number | undefined;
      let floorsCycle: number | undefined;
      let floorsAxis: string | undefined;
      if (performance.floors) {
        floorsCycle = Math.floor(elapsed / performance.floors.cycleSec);
        floorsElapsed = elapsed % performance.floors.cycleSec;
        floorsAxis = floorsCycle % 2 === 0 ? "storeys" : "height";
      }
      // EXP-035: the camera-relative gate's centre. radiusCenter is
      // the stage camera's own ground point, derived HERE from the
      // already-interpolated camera (cameraGroundPoint), so the
      // disc the viewer draws is centred exactly where this frame's
      // camera puts it — the viewer never re-interpolates.
      // radiusElapsed is the loop-relative elapsed (the flash clock
      // the viewer's per-feature entry state compares against).
      // Recipes without performance.radius get undefined for both
      // and the viewer never touches the radius state.
      let radiusCenter: { lng: number; lat: number } | undefined;
      let radiusElapsed: number | undefined;
      if (performance.radius) {
        const ground = cameraGroundPoint(camera);
        radiusCenter = { lng: ground.lng, lat: ground.lat };
        radiusElapsed = elapsed;
      }
      // EXP-036: the usage rotation. usagePhaseAt (above) is the
      // single pure phase function: usageIndex is the active
      // category's position in the recipe's list, usageElapsed the
      // seconds since its phase began (the flash clock), and
      // usageCategory the category string itself, so the viewer
      // compares each feature's real bldg:usage against it without
      // re-deriving the phase. Recipes without performance.usage
      // get undefined and the viewer never touches the usage state.
      let usageIndex: number | undefined;
      let usageElapsed: number | undefined;
      let usageCategory: string | undefined;
      if (performance.usage) {
        const phase = usagePhaseAt(elapsed, performance.usage.categories.length, performance.usage.phaseSec);
        usageIndex = phase.index;
        usageElapsed = phase.phaseElapsed;
        usageCategory = performance.usage.categories[phase.index];
      }
      // EXP-042: the combination of the two gates above. The
      // composition is literal — no new clock and no new centre:
      // ruCenter is EXP-035's ground point derived from the same
      // interpolated camera (cameraGroundPoint), ruElapsed is the
      // loop elapsed (the viewer's per-feature entry/flash clock,
      // the radius pattern), and ruIndex / ruPhaseElapsed /
      // ruCategory are EXP-036's phase state from the same
      // usagePhaseAt. The conjunction itself (inside AND of the
      // active category) is applied per feature in viewer.ts via
      // withinRadius. Recipes without performance.radiusUsage get
      // undefined for all five and the viewer never touches the
      // combined state; EXP-035/036 recipes are unaffected (their
      // own fields stay as they were).
      let ruCenter: { lng: number; lat: number } | undefined;
      let ruElapsed: number | undefined;
      let ruIndex: number | undefined;
      let ruPhaseElapsed: number | undefined;
      let ruCategory: string | undefined;
      if (performance.radiusUsage) {
        const ground = cameraGroundPoint(camera);
        ruCenter = { lng: ground.lng, lat: ground.lat };
        ruElapsed = elapsed;
        const phase = usagePhaseAt(elapsed, performance.radiusUsage.categories.length, performance.radiusUsage.phaseSec);
        ruIndex = phase.index;
        ruPhaseElapsed = phase.phaseElapsed;
        ruCategory = performance.radiusUsage.categories[phase.index];
      }
      // EXP-037: the descending threshold. skylinePhaseAt (above)
      // is the single pure step function: skylineIndex is the
      // current step's position in the recipe's threshold list,
      // skylineElapsed the seconds since the step began (the
      // flash clock for newly admitted buildings), and
      // skylineThreshold the step's threshold in metres, so the
      // viewer compares each feature's real bldg:measuredHeight
      // against it via skylineStateAt without re-deriving the
      // step. Recipes without performance.skyline get undefined
      // and the viewer never touches the skyline state.
      let skylineIndex: number | undefined;
      let skylineElapsed: number | undefined;
      let skylineThreshold: number | undefined;
      if (performance.skyline) {
        const step = skylinePhaseAt(elapsed, performance.skyline.thresholds.length, performance.skyline.stepSec);
        skylineIndex = step.index;
        skylineElapsed = step.stepElapsed;
        skylineThreshold = performance.skyline.thresholds[step.index];
      }
      // EXP-038: the two readings of bigness. volumePhaseAt (above)
      // is the single pure clock: volumeCycle is the cycle being
      // read (0 = volume, 1 = height), volumeWeight is the weight
      // of the HEIGHT reading in the frame's intensity (0 = pure
      // volume, 1 = pure height — during cycle 0's fade the weight
      // rises 0 -> 1, during cycle 1's fade it falls back 1 -> 0,
      // so the viewer lerps the two per-feature intensities by
      // this one number), and volumeLabel names the DOMINANT
      // reading (the incoming reading takes the name once the
      // weight passes halfway — the EXP-030 lookLabel pattern).
      // Recipes without performance.volume get undefined and the
      // viewer never touches the volume state.
      let volumeCycle: number | undefined;
      let volumeWeight: number | undefined;
      let volumeLabel: string | undefined;
      if (performance.volume) {
        const phase = volumePhaseAt(elapsed, performance.volume.cycleSec, performance.volume.fadeSec);
        volumeCycle = phase.cycle;
        volumeWeight = phase.cycle === 0 ? phase.blend : 1 - phase.blend;
        volumeLabel = volumeWeight < 0.5 ? "体積" : "高さ";
      }
      // EXP-041: the two readings of bigness, quantised.
      // volumeClassCycleAt (above) is the single pure clock:
      // volumeClassCycle is the cycle being read (0 = volume
      // classes, 1 = height classes), volumeClassElapsed the
      // seconds since that cycle began (the re-sort flash
      // clock), and volumeClassLabel the reading's name. The
      // re-sort at each boundary is HARD — no weight, no blend
      // (contrast performance.volume's crossfade, EXP-038).
      // Recipes without performance.volumeClasses get undefined
      // and the viewer never touches the class state.
      let volumeClassCycle: number | undefined;
      let volumeClassElapsed: number | undefined;
      let volumeClassLabel: string | undefined;
      if (performance.volumeClasses) {
        const cls = volumeClassCycleAt(elapsed, performance.volumeClasses.cycleSec);
        volumeClassCycle = cls.cycle;
        volumeClassElapsed = cls.inCycle;
        volumeClassLabel = cls.cycle === 0 ? "体積" : "高さ";
      }
      // EXP-039: the flip. ridgeExtrudeAt (above) is the single
      // pure clock: ridgeExtrude is the one global extrusion
      // factor the viewer hands to the ridge mesh's shader
      // (0 = flat map, 1 = full ridge), ridgePhase names the
      // segment for the caption. Recipes without
      // performance.volumeRidge get undefined and the viewer
      // never touches the ridge state.
      let ridgeExtrude: number | undefined;
      let ridgePhase: string | undefined;
      if (performance.volumeRidge) {
        const ridge = ridgeExtrudeAt(elapsed, total, performance.volumeRidge.riseAtSec, performance.volumeRidge.riseSec, performance.volumeRidge.fallAtSec, performance.volumeRidge.fallSec);
        ridgeExtrude = ridge.extrude;
        ridgePhase = ridge.phase;
      }
      // EXP-044: the same flip clock, second quantity.
      // ridgeExtrudeAt is shared unchanged; storeysExtrude /
      // storeysPhase are published only for
      // performance.storeysRidge recipes, and ridgeExtrude stays
      // EXP-039's alone — each terrain publishes exactly its own
      // state and the viewer drives exactly its own mesh.
      let storeysExtrude: number | undefined;
      let storeysPhase: string | undefined;
      if (performance.storeysRidge) {
        const ridge = ridgeExtrudeAt(elapsed, total, performance.storeysRidge.riseAtSec, performance.storeysRidge.riseSec, performance.storeysRidge.fallAtSec, performance.storeysRidge.fallSec);
        storeysExtrude = ridge.extrude;
        storeysPhase = ridge.phase;
      }
      // EXP-050: the assembly clock. storeysMapAt (above) is the
      // single pure clock: storeysMapStep counts the classes
      // revealed so far, storeysMapStepElapsed is the seconds
      // since the current step began (the entry-flash clock),
      // storeysMapMinClass / storeysMapFlashClass are the
      // shader's gate and flash class, storeysMapPhase names
      // the segment for the caption. Recipes without
      // performance.storeysMap get undefined and the viewer
      // never touches the map state.
      let storeysMapStep: number | undefined;
      let storeysMapStepElapsed: number | undefined;
      let storeysMapMinClass: number | undefined;
      let storeysMapFlashClass: number | undefined;
      let storeysMapPhase: string | undefined;
      if (performance.storeysMap) {
        const sm = storeysMapAt(elapsed, total, performance.storeysMap);
        storeysMapStep = sm.step;
        storeysMapStepElapsed = sm.stepElapsed;
        storeysMapMinClass = sm.minClass;
        storeysMapFlashClass = sm.flashClass;
        storeysMapPhase = sm.phase;
      }
      // EXP-075: the town map's assembly clock — the SAME pure
      // clock as EXP-050's (storeysMapAt: descending class order,
      // accumulating, the entry flash), published under its own
      // fields so the two pieces' states never alias. townMapStep
      // counts the classes revealed so far, townMapStepElapsed is
      // the seconds since the current step began (the flash
      // clock), townMapMinClass / townMapFlashClass are the
      // shader's gate and flash class, townMapPhase names the
      // segment for the caption. Recipes without
      // performance.townMap get undefined and the viewer never
      // touches the town-map state.
      let townMapStep: number | undefined;
      let townMapStepElapsed: number | undefined;
      let townMapMinClass: number | undefined;
      let townMapFlashClass: number | undefined;
      let townMapPhase: string | undefined;
      if (performance.townMap) {
        const tm = storeysMapAt(elapsed, total, performance.townMap);
        townMapStep = tm.step;
        townMapStepElapsed = tm.stepElapsed;
        townMapMinClass = tm.minClass;
        townMapFlashClass = tm.flashClass;
        townMapPhase = tm.phase;
      }
      // EXP-078: the town relief's assembly clock — the SAME
      // pure clock again (storeysMapAt), published under its own
      // fields so the re-draw's state never aliases EXP-075's.
      // townReliefStep counts the classes revealed so far,
      // townReliefStepElapsed is the seconds since the current
      // step began (the flash clock), townReliefMinClass /
      // townReliefFlashClass are the shader's gate and flash
      // class, townReliefPhase names the segment for the
      // caption. Recipes without performance.townRelief get
      // undefined and the viewer never touches the relief state.
      let townReliefStep: number | undefined;
      let townReliefStepElapsed: number | undefined;
      let townReliefMinClass: number | undefined;
      let townReliefFlashClass: number | undefined;
      let townReliefPhase: string | undefined;
      if (performance.townRelief) {
        const tr = storeysMapAt(elapsed, total, performance.townRelief);
        townReliefStep = tr.step;
        townReliefStepElapsed = tr.stepElapsed;
        townReliefMinClass = tr.minClass;
        townReliefFlashClass = tr.flashClass;
        townReliefPhase = tr.phase;
      }
      // EXP-051: the usage-ridge clock. usageRidgeAt (above) is
      // the single pure clock: usageRidgeIndex is the beat's
      // usage, usageRidgeExtrude the beat's global extrusion
      // factor (the same flip shape as ridgeExtrudeAt, per
      // beat), usageRidgeBeatElapsed the seconds since the beat
      // began and usageRidgePhase names the segment for the
      // caption. The usage ENTRY itself (name, counts) is
      // looked up by the viewer in the baked aggregation
      // (src/usageCells.ts) — stage.ts stays table-free, the
      // usagePhaseAt pattern. Recipes without
      // performance.usageRidge get undefined and the viewer
      // never touches the usage-ridge state.
      let usageRidgeIndex: number | undefined;
      let usageRidgeBeatElapsed: number | undefined;
      let usageRidgeExtrude: number | undefined;
      let usageRidgePhase: string | undefined;
      if (performance.usageRidge) {
        const ur = usageRidgeAt(elapsed, performance.usageRidge);
        usageRidgeIndex = ur.index;
        usageRidgeBeatElapsed = ur.beatElapsed;
        usageRidgeExtrude = ur.extrude;
        usageRidgePhase = ur.phase;
      }
      // EXP-052: the radius-gated ridge. There is no clock of
      // its own — the gate's centre is EXP-035's ground point
      // (cameraGroundPoint, exactly as radiusCenter above),
      // published as rrCenter; the viewer converts it into the
      // ridge mesh's tangent frame and hands it to the desc,
      // whose vertex shader evaluates the per-cell gate there
      // (radiusGateFactor is the same law in JS). Session 2:
      // when the recipe names a gateRoute, the centre follows
      // the GATE ROUTE's camera (gateCameraAt — the route
      // travels as a virtual viewpoint while the visible stage
      // camera parks on EXP-039's wide; see gateCameraAt's
      // comment for why the coupling could not survive); with
      // no gateRoute the centre is the stage camera's own
      // ground point, session 1's coupling. Recipes without
      // performance.radiusRidge get undefined and the viewer
      // never touches the radius-ridge state; EXP-035's own
      // radiusCenter stays its alone.
      let rrCenter: { lng: number; lat: number } | undefined;
      if (performance.radiusRidge) {
        const ground = cameraGroundPoint(performance.radiusRidge.gateRoute
          ? gateCameraAt(base, performance.radiusRidge.gateRoute, elapsed)
          : camera);
        rrCenter = { lng: ground.lng, lat: ground.lat };
      }
      // EXP-040: the calendar. calendarDayAt (above) is the single
      // pure clock: calendarIndex is the current day's position in
      // the baked month (src/lightingCalendar.ts) and
      // calendarElapsed the seconds since that day began. The day
      // ENTRY itself (date / kind / real name) is looked up by the
      // viewer in the baked table — stage.ts stays table-free, the
      // usagePhaseAt pattern (the clock here, the data with the
      // consumer). Recipes without performance.calendar get
      // undefined and the viewer never touches the calendar state.
      let calendarIndex: number | undefined;
      let calendarElapsed: number | undefined;
      if (performance.calendar) {
        const day = calendarDayAt(elapsed, total, performance.calendar.dayCount);
        calendarIndex = day.index;
        calendarElapsed = day.dayElapsed;
      }
      // EXP-045: the Tocho calendar. The SAME pure clock as
      // EXP-040 (calendarDayAt — one implementation, two
      // calendars): tochoIndex is the current day's position in
      // the baked month (src/tochoCalendar.ts) and tochoElapsed
      // the seconds since that day began. The day ENTRY itself
      // (date / kind / real programmes) is looked up by the
      // viewer in the baked table — stage.ts stays table-free,
      // the same pattern as EXP-040. Recipes without
      // performance.tochoCalendar get undefined and the viewer
      // never touches the Tocho calendar state.
      let tochoIndex: number | undefined;
      let tochoElapsed: number | undefined;
      if (performance.tochoCalendar) {
        const day = calendarDayAt(elapsed, total, performance.tochoCalendar.dayCount);
        tochoIndex = day.index;
        tochoElapsed = day.dayElapsed;
      }
      // EXP-058: the calendar ridge. The SAME pure day clock as
      // EXP-040/045 (calendarDayAt — one implementation, three
      // calendars): calendarRidgeIndex is the current day's
      // position in the baked month (src/lightingCalendar.ts,
      // the same table EXP-040 verified) and calendarRidgeElapsed
      // the seconds since that day began (the re-composition
      // clock). The day ENTRY (kind / real name) and the
      // per-class factors are resolved by the viewer from the
      // baked table via calendarRidgeFactorsAt — stage.ts stays
      // table-free, the usagePhaseAt pattern. Recipes without
      // performance.calendarRidge get undefined and the viewer
      // never touches the calendar-ridge state; EXP-040's own
      // calendarIndex stays its alone.
      let calendarRidgeIndex: number | undefined;
      let calendarRidgeElapsed: number | undefined;
      if (performance.calendarRidge) {
        const day = calendarDayAt(elapsed, total, performance.calendarRidge.dayCount);
        calendarRidgeIndex = day.index;
        calendarRidgeElapsed = day.dayElapsed;
      }
      // EXP-074: the breath. breathAt (above) is the single
      // pure clock: breathFactor is the one global day->night
      // interpolation factor the viewer hands to the breath
      // mesh's shader, breathPhase names the segment for the
      // caption and breathPhaseElapsed the seconds since it
      // began. The recipe's cycleSec equals the loop total
      // (the shots tile the same 24 s), so the breath and the
      // camera share one timeline. Recipes without
      // performance.breathMesh get undefined and the viewer
      // never touches the breath state.
      let breathFactor: number | undefined;
      let breathPhase: string | undefined;
      let breathPhaseElapsed: number | undefined;
      if (performance.breathMesh) {
        const b = breathAt(elapsed, performance.breathMesh);
        breathFactor = b.breath;
        breathPhase = b.phase;
        breathPhaseElapsed = b.phaseElapsed;
      }
      // EXP-072: the running line. linePulseAt (above) is the
      // single pure clock: linePulsePhase is the pulse comb's
      // travel the viewer hands to the line desc's shader, and
      // linePulseHead is direction A's head #0 arc position for
      // the caption's station readout. The ring length is the
      // baked dataset's own (RAIL_META via recipes.ts's
      // constant — the recipe carries it, the dataset asserts
      // it). Recipes without performance.yamanoteLine get
      // undefined and the viewer never touches the line state.
      // Session 2: the clock takes the RAW elapsedSec, not the
      // loop-reduced elapsed above — the pulse lap is not the
      // camera loop (see linePulseAt). A finished non-loop
      // performance still freezes its frame (the house
      // end-state contract), so a finished frame clocks at
      // total, exactly as the reduced elapsed does.
      let linePulsePhase: number | undefined;
      let linePulseHead: number | undefined;
      if (performance.yamanoteLine) {
        const p = linePulseAt(finished ? total : elapsedSec, performance.yamanoteLine);
        linePulsePhase = p.phaseM;
        linePulseHead = p.headM;
      }
      // EXP-077: the bend staging. bendGroupAt (above) is the
      // single pure law: bendPhase names the staging beat for
      // the caption and bendEmphasis is the per-group strength
      // the viewer hands to the bend desc's shader. The law
      // runs on the loop-reduced elapsed (the shots tile the
      // loop — staging and camera share one timeline, the
      // breath discipline). Recipes without
      // performance.bendRoutes get undefined and the viewer
      // never touches the bend state.
      let bendPhase: string | undefined;
      let bendEmphasis: [number, number, number] | undefined;
      if (performance.bendRoutes) {
        const b = bendGroupAt(elapsed, performance.bendRoutes);
        bendPhase = b.phase;
        bendEmphasis = b.emphasis;
      }
      // EXP-081: the pocket staging. pocketGroupAt (above) is
      // the single pure law: pocketPhase names the staging
      // beat for the caption and pocketEmphasis is the
      // per-group strength (six groups) the viewer hands to
      // the pocket desc's shader. The law runs on the
      // loop-reduced elapsed (the shots tile the loop —
      // staging and camera share one timeline). Recipes
      // without performance.pocketRoutes get undefined and
      // the viewer never touches the pocket state.
      let pocketPhase: string | undefined;
      let pocketEmphasis: [number, number, number, number, number, number] | undefined;
      if (performance.pocketRoutes) {
        const p = pocketGroupAt(elapsed, performance.pocketRoutes);
        pocketPhase = p.phase;
        pocketEmphasis = p.emphasis;
      }
      // EXP-073: the edit sparks. sparkClockAt (above) is the
      // single pure clock: the loop plays the baked year
      // linearly, so the loop-reduced elapsed IS the replay
      // time (the recipe's loopSec equals the loop total —
      // asserted in the tests against EDIT_SPARK_META);
      // sparkTime drives the spark desc's shader and
      // sparkDate / sparkDateLabel name the real day reached,
      // for the probe and the caption. Recipes without
      // performance.editSparks get undefined and the viewer
      // never touches the spark state.
      let sparkTime: number | undefined;
      let sparkDate: string | undefined;
      let sparkDateLabel: string | undefined;
      let sparkSizeM: number | undefined;
      let sparkPeak: number | undefined;
      if (performance.editSparks) {
        const s = sparkClockAt(elapsed, performance.editSparks);
        sparkTime = s.timeSec;
        sparkDate = s.dateISO;
        sparkDateLabel = s.dateLabel;
        // Session 2: the view law (sparkViewAt) reads THIS
        // frame's interpolated camera distance, so the sprite
        // size / peak ride the shot eases continuously — the
        // close shot keeps its sparks separable at the hotspot
        // while the wide keeps session 1's verified values.
        const v = sparkViewAt(camera.distance, performance.editSparks);
        sparkSizeM = v.sizeM;
        sparkPeak = v.peak;
      }
      // EXP-059: the lens ridge. There is no clock of its own
      // beyond the two routes: lensCenters is the pair of
      // walkers' ground points (lensGateCentersAt — each
      // walker on its own gate route, gateCameraAt +
      // cameraGroundPoint, EXP-052's machinery doubled), and
      // lensPhase / lensPhaseElapsed are the measured life
      // phase (lensPhaseAt) the caption narrates. The viewer
      // converts both centres into the ridge mesh's tangent
      // frame and hands them to the desc, whose vertex shader
      // evaluates the min-of-two-gates law per cell
      // (lensGateFactorAt is the same law in JS). Recipes
      // without performance.lensRidge get undefined for all
      // three and the viewer never touches the lens state;
      // EXP-052's own rrCenter stays its alone (the lens
      // recipe does not set radiusRidge).
      let lensCenters: [{ lng: number; lat: number }, { lng: number; lat: number }] | undefined;
      let lensPhase: number | undefined;
      let lensPhaseElapsed: number | undefined;
      if (performance.lensRidge) {
        lensCenters = lensGateCentersAt(base, performance.lensRidge.gateRoutes, elapsed);
        const lp = lensPhaseAt(elapsed, total);
        lensPhase = lp.index;
        lensPhaseElapsed = lp.phaseElapsed;
      }
      // EXP-063: the rim band. There is no clock of its own and
      // no new centre derivation — rimCenter is the GATE ROUTE's
      // camera's ground point (gateCameraAt over the recipe's
      // rimBand.gateRoute + cameraGroundPoint, EXP-052 session
      // 2's decoupling verbatim: the route is EXP-052's own, so
      // rimCenter equals exp052's rrCenter at every t — pinned),
      // and rimElapsed is the loop elapsed (the viewer's
      // per-feature entry/flash clock, the EXP-035 pattern).
      // The visible camera parks on EXP-039's wide (the recipe's
      // shots), because the rim must be watched whole: coupled
      // to the walking point (EXP-042's framing) the ring's near
      // side sits below/behind the camera and the ring can never
      // be in frame entire. The band law itself (withinBand) is
      // applied per feature in viewer.ts. Recipes without
      // performance.rimBand get undefined for both and the
      // viewer never touches the rim state; EXP-052's own
      // rrCenter stays its alone (the rim recipe does not set
      // radiusRidge).
      let rimCenter: { lng: number; lat: number } | undefined;
      let rimElapsed: number | undefined;
      if (performance.rimBand) {
        const ground = cameraGroundPoint(gateCameraAt(base, performance.rimBand.gateRoute, elapsed));
        rimCenter = { lng: ground.lng, lat: ground.lat };
        rimElapsed = elapsed;
      }
      // EXP-017: stage choreography is authoritative for lift too. The old
      // extra orbit (+1.2 deg/s) and distance breathing compounded with the
      // shot interpolation and pushed the camera into the lifted slab field,
      // so they are no longer applied during performances.
      return { camera, shotIndex: i, progress: performance.progressCurve === "tide" ? 0.5 - 0.5 * Math.cos(2 * Math.PI * (elapsed / total)) : elapsed / total, waterLevel: performance.water ? waterLevelAt(performance.water, elapsed / total) : 0, sunDate, bandHeight, frontRadius, frontPlace, frontCenters, frontIntersections, auditStep, auditGoneThrough, auditLabel, lookIndex, lookBlend, lookLabel, lookLine, dropElapsed, dropCycle, corridorPhase, corridorProgress, recordElapsed, recordCycle, floorsElapsed, floorsCycle, floorsAxis, radiusCenter, radiusElapsed, usageIndex, usageElapsed, usageCategory, ruCenter, ruElapsed, ruIndex, ruPhaseElapsed, ruCategory, skylineIndex, skylineElapsed, skylineThreshold, volumeCycle, volumeWeight, volumeLabel, volumeClassCycle, volumeClassElapsed, volumeClassLabel, ridgeExtrude, ridgePhase, storeysExtrude, storeysPhase, storeysMapStep, storeysMapStepElapsed, storeysMapMinClass, storeysMapFlashClass, storeysMapPhase, townMapStep, townMapStepElapsed, townMapMinClass, townMapFlashClass, townMapPhase, townReliefStep, townReliefStepElapsed, townReliefMinClass, townReliefFlashClass, townReliefPhase, usageRidgeIndex, usageRidgeBeatElapsed, usageRidgeExtrude, usageRidgePhase, rrCenter, calendarIndex, calendarElapsed, tochoIndex, tochoElapsed, calendarRidgeIndex, calendarRidgeElapsed, lensCenters, lensPhase, lensPhaseElapsed, rimCenter, rimElapsed, gazeBand, gazeBandPhase, gazeBandDeck, breathFactor, breathPhase, breathPhaseElapsed, linePulsePhase, linePulseHead, bendPhase, bendEmphasis, pocketPhase, pocketEmphasis, sparkTime, sparkDate, sparkDateLabel, sparkSizeM, sparkPeak, playing: !finished };
    }
    remaining -= shot.durationSec;
    from = to;
  }
  throw new Error("Stage requires at least one shot");
}

// B1 diagnostic (EXP-050 addendum): the payload for the stage's
// aerial-perspective update. EXP-016 always disables transmittance;
// the opt-in ?inscatter=off diagnostic additionally disables the
// inscatter term, so the B1 dark-cell brightness floor can be
// attributed in a real browser without a console. Pure so the tests
// can pin both payloads exactly: flag off (or absent) reproduces the
// EXP-016 payload byte-for-byte — no inscatter key is sent at all.
export function aerialPerspectiveUpdate(inscatterOff: boolean): { aerialPerspective: { transmittance: false; inscatter?: false } } {
  return inscatterOff
    ? { aerialPerspective: { transmittance: false, inscatter: false } }
    : { aerialPerspective: { transmittance: false } };
}

// EXP-026 shadow diagnostic (?shadowtest=) — and, since EXP-065,
// the production law for shadowOnly layers. Static verification
// (EXP-026.md, 2026-12-03 addendum) proved the layer's initial
// depthWrite is applied by enhancer.mount(initialProps) BEFORE
// ModelMesh.initDepthMaterial clones the colour material, so every
// tile's customDepthMaterial inherits it — and the SDK exposes no
// application-side way to reach the depth material. The 5-condition
// real-Chrome test that followed (same addendum) settled the runtime
// question: with depthWrite: true the invisible buildings cast full
// shadows and the photo ground reads normally. EXP-065 therefore
// makes depthWrite: true the PRODUCTION configuration:
//   (absent)  production (EXP-065): castShadow + transparent +
//             opacity 0 + depthWrite: true. The sun still sweeps.
//   dwtrue    the same payload as production, named — kept so the
//             base↔dwtrue A/B remains available under the frozen
//             sun as the regression check for this fix.
//   base      the PRE-FIX configuration, preserved verbatim
//             (depthWrite: false — the payload production shipped
//             before EXP-065) WITH the flag's frozen sun: the
//             historical baseline. base vs dwtrue differ in exactly
//             one variable (depthWrite).
//   opaque    castShadow only: the opaque control (do these tiles
//             cast at all in this scene?).
//   depthfix  the pre-fix payload + a runtime traversal that forces
//             depthWrite: true onto every customDepthMaterial —
//             isolates the depth material itself, post-clone.
// Pure laws so the tests can pin the parsing and every payload.
export type ShadowTestCondition = "opaque" | "depthfix" | "dwtrue" | "base";
export const SHADOW_TEST_SUN_ISO = "2026-10-01T15:30:00+09:00";
export function shadowTestCondition(raw: string | null | undefined): ShadowTestCondition | undefined {
  return raw === "opaque" || raw === "depthfix" || raw === "dwtrue" || raw === "base" ? raw : undefined;
}
export function shadowModelProps(condition: ShadowTestCondition | undefined): { castShadow: true; transparent?: true; opacity?: number; depthWrite?: boolean } {
  if (condition === "opaque") return { castShadow: true };
  // base and depthfix keep the pre-fix payload exactly: base is the
  // historical baseline, depthfix differs from it only in the
  // runtime patch — never in the payload.
  if (condition === "base" || condition === "depthfix") return { castShadow: true, transparent: true, opacity: 0, depthWrite: false };
  // Production (unflagged) and dwtrue share the EXP-065 payload:
  // depthWrite: true, so every tile's cloned shadow depth material
  // is born able to write shadow depth.
  return { castShadow: true, transparent: true, opacity: 0, depthWrite: true };
}

// EXP-067 spike (?tintspike=amber): EXP-060's binding re-draw
// prescription. The tint branch's colour never reached the screen
// in EXP-060 CHECK 2 (the passed region read as pure black
// silhouettes), and the one segment neither the arithmetic model
// nor code tracing could cover is the SDK's per-feature colour
// WRITE path itself — whether a Color stored via setRGBLinear on
// the object the style callback returns actually propagates into
// the batch texture. The spike forces the most extreme,
// unambiguous write the branch can make — the blend factor forced
// to exactly 1 (beta = 1.0, no decay), i.e. the recipe's pure
// amber — and probes the evaluator's returned object, so a Chrome
// run can separate "the callback returns amber but the renderer
// ignores it" from "the callback's writes never happen / are
// discarded". Parsing law only; the branch and the probe live in
// viewer.ts. Any other query state (or any recipe whose ember is
// not the tint form) leaves every returned style byte-identical
// to production.
export type TintSpikeCondition = "amber";
export function tintSpikeCondition(raw: string | null | undefined): TintSpikeCondition | undefined {
  return raw === "amber" ? "amber" : undefined;
}

// EXP-069 step-read (?tintstep=0.3|0.6|1.0): queue 7 draw 1,
// prescription 3 — the practical beta floor is MEASURED before the
// decay curve is trusted, not guessed. On the step-read recipe
// (today exactly exp069-two-fronts-display, whose ember names
// stepRead), the flag forces the tint branch's blend factor to the
// named constant — beta = 0.3, 0.6 or 1.0, NO decay — so the whole
// passed region sits at one known blend and a Chrome run can read
// its displayed colour against the design's pre-registered model
// values (EXP-069.md). It is the EXP-067 spike's instrument form
// generalised from the single extreme (factor 1) to a three-step
// ladder on the piece's own ember line. Parsing law only; the
// branch and the probe live in viewer.ts. Any other query state
// (or any recipe whose ember does not name stepRead) leaves every
// returned style byte-identical to production.
export type TintStepCondition = 0.3 | 0.6 | 1;
export function tintStepCondition(raw: string | null | undefined): TintStepCondition | undefined {
  if (raw === "0.3") return 0.3;
  if (raw === "0.6") return 0.6;
  if (raw === "1.0") return 1;
  return undefined;
}
