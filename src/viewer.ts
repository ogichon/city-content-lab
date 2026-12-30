import { stageFrame, lineStationAt, landingTimeSec, storeysTimeSec, sightLineFromCamera, corridorClass, recordClassOf, withinRadius, withinBand, skylineStateAt, volumeOf, brightnessForLog, volumeClassOf, volumeClassMoved, calendarLit, tochoLit, frontDistanceAt, storeysClassOf, townClassOf, calendarRidgeFactorsAt, aerialPerspectiveUpdate, shadowTestCondition, shadowModelProps, SHADOW_TEST_SUN_ISO, tintSpikeCondition, tintStepCondition, flightCameraAt, farCameraAt, raceHeadsAt, peelPhaseAt, peelGroupGone, priceTimelineAt } from "./stage";
import ThreeView, { Color } from "@navaramap/three";
import { DefaultPlugin, type DefaultDescriptions } from "@navaramap/three-default-plugin";
import { getRecipe, getRecipeOrNull, RECIPES, PLACES, TIMES, MATERIALS, seededRank, effectiveCamera } from "./recipes";
import { SpikePrismDesc } from "./spikeMesh";
import { VolumeRidgeDesc } from "./volumeRidgeMesh";
import { VOLUME_RIDGE_META } from "./volumeCells";
import { StoreysRidgeDesc } from "./storeysRidgeMesh";
import { StoreysMapDesc } from "./storeysMapMesh";
import { ShinjukuStoreysMapDesc } from "./shinjukuStoreysMapMesh";
import { SHINJUKU_STOREYS_CELLS, SHINJUKU_STOREYS_META } from "./shinjukuStoreysCells";
import { TallestMapDesc } from "./tallestMapMesh";
import { TALLEST_CELLS, TALLEST_META } from "./tallestCells";
import { ShinjukuTallestMapDesc } from "./shinjukuTallestMapMesh";
import { SHINJUKU_TALLEST_CELLS, SHINJUKU_TALLEST_META } from "./shinjukuTallestCells";
import { UsageRidgeDesc } from "./usageRidgeMesh";
import { RadiusRidgeDesc } from "./radiusRidgeMesh";
import { LensRidgeDesc } from "./lensRidgeMesh";
import { CalendarRidgeDesc } from "./calendarRidgeMesh";
import { VOLUME_CELLS } from "./volumeCells";
import { USAGE_RIDGE_META } from "./usageCells";
import { FrontRingDesc } from "./frontRingMesh";
import { FrontIntersectionDesc } from "./frontIntersectionMesh";
import { SkytreePointsDesc } from "./skytreePointsMesh";
import { SKYTREE_META } from "./skytreePoints";
import { BreathMeshDesc } from "./breathMesh";
import { BREATH_META } from "./breathCells";
import { YamanoteLineDesc } from "./yamanoteLineMesh";
import { RAIL_META, YAMANOTE_STATIONS } from "./yamanoteLine";
import { EditSparksDesc } from "./editSparksMesh";
import { EDIT_SPARK_META } from "./editSparks";
import { TownMapDesc } from "./townMapMesh";
import { TownReliefDesc } from "./townReliefMesh";
import { TOWN_AREAS, TOWN_META } from "./townAreas";
import { BendRoutesDesc } from "./bendRoutesMesh";
import { BEND_META } from "./bendRoutes";
import { PocketRoutesDesc } from "./pocketRoutesMesh";
import { POCKET_META } from "./pocketRoutes";
import { FlightRoutesDesc } from "./flightRoutesMesh";
import { FLIGHT_META, FLIGHT_ROUTES } from "./flightRoutes";
import { PeelLayersDesc } from "./peelLayersMesh";
import { PriceColumnsDesc } from "./priceColumnsMesh";
import { PRICE_META } from "./priceHistory";
import { FarRouteDesc } from "./farRouteMesh";
import { FAR_META, FAR_ROUTE } from "./farRoute";
import { PEEL_META } from "./peelLayers";
import { RaceRoutesDesc } from "./raceRoutesMesh";
import { RACE_META, RACE_PAIRS } from "./raceRoutes";
import { STOREYS_CELLS, STOREYS_RIDGE_META } from "./storeysCells";
import { LIGHTING_CALENDAR_2026_10, LIGHTING_CALENDAR_META } from "./lightingCalendar";
import { TOCHO_CALENDAR_2025_10, TOCHO_CALENDAR_META } from "./tochoCalendar";

const status = (message: string) => { document.getElementById("status")!.textContent = message; (window as any).__status = message; };
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const mix = (a: number, b: number, t: number) => {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
// EXP-022: PLATEAU/terrain heights are ellipsoid metres. The Sumida east-bank
// ground is ~0-2 m above sea level, i.e. roughly +37 m ellipsoid in this part
// of Tokyo (the proto flooded Tokyo Station at a 42 m ellipsoid plane), so
// the water plane height is this datum + the stage's current water level.
const WATER_GROUND_DATUM = 37;

async function main() {
  // Declare shared state before initialization or event registration (including bfcache).
  let timer: ReturnType<typeof setInterval> | undefined;
  let cameraTimer: ReturnType<typeof setInterval> | undefined;
  let progress = -1;
  let waterLevel = 0;
  let bandLevel = 100000;
  let frontRadius = -1;
  // EXP-049: frontCentersNow is the strike-center list the stage
  // tick publishes with the radius (stage.ts's frontCenters: the
  // recipe's front.centers, or the single recipe target). The front
  // style measures each building's distance to the NEAREST center
  // (stage.ts's frontDistanceAt), so with two centers a building
  // flashes on the first front's arrival. Undefined until a front
  // frame publishes (and after a bfcache reset), in which case the
  // style falls back to the single recipe target — EXP-028's
  // geometry exactly.
  let frontCentersNow: Array<{ lng: number; lat: number }> | undefined;
  // EXP-049 session 2: frontIntersectionsNow is the rings'
  // intersection list the tick publishes with the radius (stage.ts's
  // frontIntersections, two-center fronts only; [] before the rings
  // touch). The tick converts each point to the anchor's tangent
  // frame and hands it to the marker meshes. Undefined for every
  // other recipe and after a bfcache reset.
  let frontIntersectionsNow: Array<{ lng: number; lat: number }> | undefined;
  // EXP-067 spike state: under ?tintspike=amber the front style's
  // tint branch counts every evaluation it performs and reads the
  // returned object back (the returned Color's toArray / toHex),
  // keeping the first few samples plus the most recent one, so the
  // probe publishes what the evaluator ACTUALLY returned — not
  // what the code intended to return. The branch only runs with
  // the flag on (the tintSpike const below), so on every
  // production path the count stays 0, the samples stay empty and
  // nothing here is published. Cumulative since load on purpose:
  // a count that keeps growing across cycles is the evidence the
  // branch keeps being evaluated (an evaluator discarded mid-run
  // would freeze it — the EXP-060 session-1 signature).
  let tintSpikeEvalCount = 0;
  const tintSpikeSamples: Array<{ key: string; hex: number; rgb: number[]; opacity: number }> = [];
  let tintSpikeLast: { key: string; hex: number; rgb: number[]; opacity: number } | null = null;
  // EXP-069 step-read state: the same discipline as the spike
  // state above — under ?tintstep=<beta> the tint branch counts
  // its evaluations and reads the returned object back, so the
  // probe publishes what was actually written at each forced
  // beta. Only ever populated on the step branch (the tintStep
  // const below); production paths never touch it.
  let tintStepEvalCount = 0;
  const tintStepSamples: Array<{ key: string; hex: number; rgb: number[]; opacity: number }> = [];
  let tintStepLast: { key: string; hex: number; rgb: number[]; opacity: number } | null = null;
  // EXP-029: audit state. auditStepNow is the step in its amber flag
  // window (0 = none), auditGoneThrough how many steps have applied.
  // auditClassSets counts DISTINCT features per audit class (index =
  // class, 0 = fully recorded) from actual style evaluations — keyed
  // by gml id when present, else by centroid — so the probe can report
  // truthful vanished counts instead of invented ones.
  let auditStepNow = 0;
  let auditGoneThrough = 0;
  const auditClassSets: Array<Set<string>> = [new Set(), new Set(), new Set(), new Set(), new Set()];
  // EXP-030: look state. lookIndexNow is the current look's index in
  // the recipe's cycle, lookBlendNow the crossfade factor toward the
  // next look (0 = pure current look, 1 = fully the next). Both are
  // published by the stage tick from stage.ts's pure functions, the
  // same pattern as bandLevel / frontRadius / the audit state.
  // lookLabelShown tracks the caption's current text so the tick only
  // rewrites the DOM when the dominant interpretation changes.
  let lookIndexNow = 0;
  let lookBlendNow = 0;
  let lookLabelShown = "";
  // EXP-031: drop state. dropElapsedNow is the seconds since the
  // current cycle's release (published by the stage tick from
  // stage.ts's pure functions, the same pattern as frontRadius);
  // -1 means no cycle is running, so nothing has landed.
  // dropLandedSet counts DISTINCT features that have landed in the
  // current cycle (EXP-029 audit pattern: keyed by gml id when
  // present, else by centroid), so the readout can report a truthful
  // landed count. The tick clears it when the cycle index changes,
  // before refresh() re-registers the new cycle's landings.
  // dropCaptionShown tracks the caption text so the tick only
  // rewrites the DOM when the composed readout actually changes.
  let dropElapsedNow = -1;
  let dropCycleNow = 0;
  const dropLandedSet = new Set<string>();
  let dropCaptionShown = "";
  // EXP-032: corridor state. corridorPhaseNow / corridorProgressNow
  // are published by the stage tick from stage.ts's pure functions
  // (the audit/drop pattern). corridorBlockerSet counts DISTINCT
  // features the sight test classified as blockers, corridorHiddenSet
  // those currently hidden (EXP-029 truthful counting: keyed by gml
  // id when present, else by centroid). The sight geometry itself is
  // built once from the recipe camera (corridorSight, below) — the
  // corridor is defined from this one frozen camera.
  let corridorPhaseNow = 0;
  let corridorProgressNow = 0;
  const corridorBlockerSet = new Set<string>();
  const corridorHiddenSet = new Set<string>();
  let corridorCaptionShown = "";
  // EXP-033: record state. recordElapsedNow is the seconds since
  // the current cycle's start (published by the stage tick from
  // stage.ts's pure functions, the drop pattern); -1 means no cycle
  // is running, so nothing is lit. recordClassSets counts DISTINCT
  // evaluated features per record class (index = stage.ts's
  // recordClassOf: 0 FULL, 1 PARTIAL, 2 NONE), EXP-029 truthful
  // counting keyed by gml id when present, else by centroid. The
  // tick clears the sets when the cycle index changes, before
  // refresh() re-registers the new cycle's evaluations (the
  // EXP-031 drop discipline), so the published counts describe the
  // current cycle. recordCaptionShown tracks the caption text so
  // the tick only rewrites the DOM when the readout changes.
  let recordElapsedNow = -1;
  let recordCycleNow = 0;
  const recordClassSets: Array<Set<string>> = [new Set(), new Set(), new Set()];
  let recordCaptionShown = "";
  // EXP-034: floors state. floorsElapsedNow is the seconds since
  // the current cycle's start and floorsAxisNow the cycle's ruler
  // ("storeys" on even cycles, "height" on odd cycles), published
  // by the stage tick from stage.ts's pure functions, the drop
  // pattern; floorsElapsedNow = -1 means no cycle is running, so
  // nothing has ignited. floorsLitSet counts DISTINCT features
  // that have ignited in the current cycle (EXP-029 truthful
  // counting: keyed by gml id when present, else by centroid);
  // the tick clears it when the cycle index changes, before
  // refresh() re-registers the new cycle's ignitions.
  // floorsCaptionShown tracks the caption text so the tick only
  // rewrites the DOM when the composed readout actually changes.
  let floorsElapsedNow = -1;
  let floorsCycleNow = 0;
  let floorsAxisNow = "storeys";
  const floorsLitSet = new Set<string>();
  let floorsCaptionShown = "";
  // EXP-035: radius state. radiusCenterNow is the stage camera's
  // own ground point and radiusElapsedNow the loop-relative
  // elapsed, published by the stage tick from stage.ts's pure
  // functions (the drop pattern); radiusCenterNow undefined /
  // radiusElapsedNow = -1 means no radius frame is running, so the
  // gate is closed and everything is dark. radiusLitSet counts
  // DISTINCT features evaluated inside the disc in the CURRENT
  // tick (the tick clears it before every refresh — it is a
  // current-state count, not a cumulative one). radiusEnteredMap
  // remembers, per feature (gml id, else centroid — the EXP-029
  // key pattern), the loop elapsed at which it last entered the
  // disc, so the style can flash it for flashSec after entry; an
  // entry stamped in a previous loop reads as long-settled after
  // the wrap (elapsed - enteredAt < 0), so buildings that stay
  // inside across the seam never re-flash.
  let radiusElapsedNow = -1;
  let radiusCenterNow: { lng: number; lat: number } | undefined;
  const radiusLitSet = new Set<string>();
  const radiusEnteredMap = new Map<string, number>();
  let radiusCaptionShown = "";
  // EXP-036: usage state. usageCategoryNow is the one real usage
  // category lit at this moment and usageElapsedNow the seconds
  // since its phase began (the flash clock), published by the
  // stage tick from stage.ts's usagePhaseAt; usageCategoryNow
  // undefined / usageElapsedNow = -1 means no usage frame is
  // running, so nothing is lit. usageLitSet counts DISTINCT
  // features of the ACTIVE category evaluated in the current
  // phase (EXP-029 truthful counting: keyed by gml id when
  // present, else by centroid); the tick clears it when the phase
  // index changes, before refresh() re-registers the new phase's
  // evaluations. usageIndexNow tracks the phase for that reset
  // and for the caption. usageCaptionShown tracks the caption
  // text so the tick only rewrites the DOM on change.
  let usageIndexNow = -1;
  let usageElapsedNow = -1;
  let usageCategoryNow: string | undefined;
  const usageLitSet = new Set<string>();
  let usageCaptionShown = "";
  // EXP-042: combined radius x usage state. ruCenterNow is the
  // stage camera's ground point, ruCategoryNow the moment's one
  // active usage category and ruPhaseElapsedNow the seconds
  // since its phase began, all published by the stage tick from
  // stage.ts's pure functions (cameraGroundPoint / usagePhaseAt
  // via stageFrame); ruElapsedNow is the loop-relative elapsed
  // (the entry clock). All undefined / -1 means no combined frame
  // is running, so the conjunction is empty and everything is
  // dark. ruLitSet counts DISTINCT features lit in the CURRENT
  // tick (the EXP-035 radius pattern — the tick clears it before
  // every refresh, because the disc moves: it is a current-state
  // count, not a per-phase accumulation). ruEnteredMap remembers,
  // per feature (gml id, else centroid — the EXP-029 key
  // pattern), the loop elapsed at which it last BECAME lit —
  // whether by entering the disc or by the phase turning to its
  // usage while it stood inside — so the style can flash it for
  // flashSec after becoming lit; leaving the lit set for either
  // reason deletes the stamp. A stamp from a previous loop reads
  // as long-settled after the wrap (elapsed - enteredAt < 0).
  // ruIndexNow tracks the phase for the caption.
  // ruCaptionShown tracks the caption text so the tick only
  // rewrites the DOM when the composed readout actually changes.
  let ruElapsedNow = -1;
  let ruCenterNow: { lng: number; lat: number } | undefined;
  let ruIndexNow = -1;
  let ruPhaseElapsedNow = -1;
  let ruCategoryNow: string | undefined;
  const ruLitSet = new Set<string>();
  const ruEnteredMap = new Map<string, number>();
  let ruCaptionShown = "";
  // EXP-063: rim state. rimCenterNow is the walking point —
  // the ground point of the recipe's gate route camera,
  // published by the stage tick from stage.ts's gateCameraAt +
  // cameraGroundPoint via stageFrame (rimCenter equals
  // exp052's rrCenter at every t; the route is EXP-052's own);
  // rimElapsedNow is the loop-relative elapsed (the entry
  // clock). rimCenterNow undefined / rimElapsedNow = -1 means
  // no rim frame is running, so the band is empty and
  // everything is dark. rimLitSet counts DISTINCT features in
  // the band in the CURRENT tick (the EXP-035 current-state
  // pattern — the tick clears it before every refresh, because
  // the point moves). rimEnteredMap remembers, per feature
  // (gml id, else centroid — the EXP-029 key pattern), the
  // loop elapsed at which it last ENTERED the band, so the
  // style can flash it for flashSec after entry; leaving the
  // band deletes the stamp. A stamp from a previous loop reads
  // as long-settled after the wrap (elapsed - enteredAt < 0).
  // rimLegNow tracks the route leg (the stage shot index) for
  // the caption. rimCaptionShown tracks the caption text so
  // the tick only rewrites the DOM on change.
  let rimElapsedNow = -1;
  let rimCenterNow: { lng: number; lat: number } | undefined;
  let rimLegNow = -1;
  const rimLitSet = new Set<string>();
  const rimEnteredMap = new Map<string, number>();
  let rimCaptionShown = "";
  // EXP-037: skyline state. skylineThresholdNow is the current
  // step's height threshold (metres) and skylineElapsedNow the
  // seconds since the step began (the flash clock for newly
  // admitted buildings), published by the stage tick from
  // stage.ts's skylinePhaseAt; skylineThresholdNow undefined /
  // skylineElapsedNow = -1 means no skyline frame is running, so
  // nothing is lit. skylineLitSet counts DISTINCT features at or
  // above the current threshold evaluated in the current step
  // (EXP-029 truthful counting: keyed by gml id when present,
  // else by centroid); the tick clears it when the step index
  // changes, before refresh() re-registers the new step's
  // evaluations. The per-feature state itself is stateless —
  // stage.ts's skylineStateAt derives flash/lit/dark from the
  // height and the step alone — so there is no entry map.
  // skylineCaptionShown tracks the caption text so the tick only
  // rewrites the DOM on change.
  let skylineIndexNow = -1;
  let skylineElapsedNow = -1;
  let skylineThresholdNow: number | undefined;
  const skylineLitSet = new Set<string>();
  let skylineCaptionShown = "";
  // EXP-038: volume state. volumeWeightNow is the weight of the
  // HEIGHT reading in the current frame's intensity (0 = pure
  // volume, 1 = pure height), published by the stage tick from
  // stage.ts's volumePhaseAt; undefined means no volume frame is
  // running, so nothing is lit. volumeLabelNow names the dominant
  // reading for the caption. volumePopSet counts DISTINCT
  // features with a computable volume (stage.ts's volumeOf)
  // evaluated so far — the piece's fixed population, identical
  // under both readings (EXP-029 truthful counting: keyed by gml
  // id when present, else by centroid; it grows only as tiles
  // stream in, never shrinks within a run). volumeCaptionShown
  // tracks the caption text so the tick only rewrites the DOM
  // when the composed readout actually changes.
  let volumeWeightNow: number | undefined;
  let volumeLabelNow: string | undefined;
  const volumePopSet = new Set<string>();
  let volumeCaptionShown = "";
  // EXP-041: volume-class state. volumeClassCycleNow is the
  // reading in force (0 = volume classes, 1 = height classes)
  // and volumeClassElapsedNow the seconds since that cycle
  // began (the re-sort flash clock), published by the stage
  // tick from stage.ts's volumeClassCycleAt; undefined means
  // no class frame is running, so nothing is lit.
  // volClassSets / heightClassSets count DISTINCT evaluated
  // features per class under EACH reading (EXP-029 truthful
  // counting: keyed by gml id when present, else by centroid)
  // — a feature's class under both readings is computable at
  // any evaluation, so both arrays fill regardless of the
  // cycle in force, and the caption publishes the active
  // reading's counts. vclassPopSet counts the fixed population
  // (features with a computable volume). volumeClassCaptionShown
  // tracks the caption text so the tick only rewrites the DOM
  // when the composed readout actually changes.
  let volumeClassCycleNow: number | undefined;
  let volumeClassElapsedNow = 0;
  const volClassSets: Array<Set<string>> = [new Set(), new Set(), new Set(), new Set(), new Set()];
  const heightClassSets: Array<Set<string>> = [new Set(), new Set(), new Set(), new Set(), new Set()];
  const vclassPopSet = new Set<string>();
  let volumeClassCaptionShown = "";
  // EXP-039: ridge state. ridgeMesh is the handle of the custom
  // VolumeRidgeDesc mesh (undefined until the stage setup adds
  // it, and forever undefined for every other recipe). The stage
  // tick publishes the flip's global extrusion factor (stage.ts's
  // ridgeExtrudeAt: 0 = flat map, 1 = full ridge) to the mesh and
  // to stageState. ridgeCaptionShown tracks the caption text so
  // the tick only rewrites the DOM when the composed readout
  // actually changes. The caption's counts come from the
  // aggregation itself (VOLUME_RIDGE_META — the same numbers the
  // aggregation script printed), never from a runtime estimate.
  let ridgeMesh: any;
  let ridgeCaptionShown = "";
  // EXP-074: breath state — the same pattern as the ridge's.
  // breathMesh is the BreathMeshDesc handle (undefined for
  // every other recipe); the tick publishes frame.breathFactor
  // (stage.ts's breathAt: 0 = day state, 1 = late-night state)
  // to it and to stageState, and the caption names the phase
  // with the census's own emblem numbers (BREATH_META — the
  // same numbers the build script asserted against the gate
  // record), never a runtime estimate.
  let breathMesh: any;
  let breathCaptionShown = "";
  // EXP-072: line state — the same pattern as the breath's.
  // lineMesh is the YamanoteLineDesc handle (undefined for
  // every other recipe); the tick publishes frame.linePulsePhase
  // (stage.ts's linePulseAt) to it, and the caption names the
  // last real station direction A's head #0 has passed
  // (YAMANOTE_STATIONS — the baked dataset's own arc table,
  // asserted by the build script against the gate's canonical
  // order), never a runtime estimate.
  let lineMesh: any;
  let lineCaptionShown = "";
  // EXP-077: bend state — the same pattern as the line's.
  // bendMesh is the BendRoutesDesc handle (undefined for every
  // other recipe); the tick publishes frame.bendPhase /
  // frame.bendEmphasis (stage.ts's bendGroupAt) to it, and the
  // caption narrates the staging beat with the dataset's own
  // emblem numbers (BEND_ROUTES via the caption table below —
  // the same figures the build script asserted against the
  // EXP-076 gate record), never a runtime estimate.
  let bendMesh: any;
  let bendCaptionShown = "";
  // EXP-081: pocket state — the same pattern as the bend's.
  // pocketMesh is the PocketRoutesDesc handle (undefined for
  // every other recipe); the tick publishes frame.pocketPhase
  // / frame.pocketEmphasis (stage.ts's pocketGroupAt) to it,
  // and the caption narrates the staging beat with the
  // dataset's own emblem numbers (POCKET_ROUTES — the same
  // figures the build script asserted against the EXP-080
  // gate record), never a runtime estimate.
  let pocketMesh: any;
  let pocketCaptionShown = "";
  // EXP-085: flight state — the selection is the viewer's own
  // (a stage has no click state), so unlike the laws above
  // this state does NOT come from stageFrame: flightSel is
  // the chosen FLIGHT_ROUTES index (-1 = the menu state) and
  // flightStartedAt the performance.now() of the click. The
  // tick computes the flight clock from it, asks stage.ts's
  // flightCameraAt for the camera, overrides the shot camera,
  // and hands the same headM / drawM to the desc's setFlight. The
  // caption carries the dataset's own figures (FLIGHT_ROUTES —
  // asserted by the build script against the EXP-085 gate
  // record), never a runtime estimate.
  let flightMesh: any;
  let flightCaptionShown = "";
  let flightSel = -1;
  let flightStartedAt = 0;
  const flightButtons: HTMLButtonElement[] = [];
  // EXP-086: race state — the same viewer-owned selection
  // pattern as the flight's: raceSel is the chosen RACE_PAIRS
  // index (-1 = the menu state) and raceStartedAt the
  // performance.now() of the click. The tick computes the race
  // clock from it, asks stage.ts's raceHeadsAt for the two
  // markers' heads (one shared ground speed — the law), sets
  // the pair's baked camera framing, and hands the same heads
  // to the desc's setRace. The caption carries the dataset's
  // own figures (RACE_PAIRS — asserted by the build script
  // against the EXP-086 gate record), never a runtime estimate,
  // and never a travel time (the gate rejected the time race).
  // EXP-091: one clock drives the ground fade and building visibility.
  let peelMesh: any;
  let peelCaptionShown = "";
  let peelUpeelNow = 0;
  let peelGoneCountNow = 0;
  let peelStartedAt = 0;
  let priceStartedAt = 0;
  let priceMesh: any;
  let priceCaptionShown = "";
  // EXP-088: far-route state — no selection (one portrait in
  // session 1): farStartedAt is the performance.now() of the
  // first tick, and the tick asks stage.ts's farCameraAt for
  // the camera (overriding the shot camera, the flight's
  // pattern) and hands the same drawM to the desc's setDraw.
  // The caption carries the gate's own figures (FAR_META —
  // asserted by the build script against the EXP-088 gate
  // record), never a runtime estimate, and never an unmarked
  // travel time (the router's seconds are free-flow; the one
  // place they appear they are marked 名目).
  let farMesh: any;
  let farCaptionShown = "";
  let farStartedAt = 0;
  let priceManualYear: number | null = null;
  let priceYearSlider: HTMLInputElement | null = null;
  let priceYearLabel: HTMLSpanElement | null = null;
  let raceMesh: any;
  let raceCaptionShown = "";
  let raceSel = -1;
  let raceStartedAt = 0;
  const raceButtons: HTMLButtonElement[] = [];
  // EXP-073: spark state — the same pattern as the line's.
  // sparkMesh is the EditSparksDesc handle (undefined for
  // every other recipe); the tick publishes frame.sparkTime
  // (stage.ts's sparkClockAt) and the frame's view pair
  // (frame.sparkSizeM / frame.sparkPeak, stage.ts's
  // sparkViewAt — session 2's distance-aware sprite size and
  // peak) to it, and the caption names the
  // real calendar day the year's replay has reached, with the
  // dataset's own counts (EDIT_SPARK_META — the same numbers
  // the build script asserted against the gate record),
  // including the gate-mandated disclosure: the PLATEAU import
  // excluded, by its in-field count.
  let sparkMesh: any;
  let sparkCaptionShown = "";
  // EXP-044: storeys-terrain state — the same pattern as the
  // ridge's, for the mechanism's second quantity. storeysMesh is
  // the StoreysRidgeDesc handle (undefined for every other
  // recipe); the tick publishes frame.storeysExtrude (stage.ts's
  // shared ridgeExtrudeAt clock) to it, and the caption's counts
  // come from the aggregation itself (STOREYS_RIDGE_META).
  let storeysMesh: any;
  let storeysCaptionShown = "";
  // EXP-050: storeys-map state — the same pattern as the
  // ridge's, for the quantity's flat channel. storeysMapMesh is
  // the StoreysMapDesc handle (undefined for every other
  // recipe); the tick publishes frame.storeysMap* (stage.ts's
  // storeysMapAt) and drives the mesh's reveal uniforms.
  // storeysMapTable is the caption's per-step readout, computed
  // ONCE at stage setup from the aggregation itself
  // (STOREYS_CELLS + stage.ts's storeysClassOf + the recipe's
  // thresholds — the same rule the mesh applies): for each
  // reveal step, the entering class's minimum storeys and the
  // cumulative cells / storeys on the map.
  let storeysMapMesh: any;
  let storeysMapCaptionShown = "";
  let storeysMapTable: Array<{ minStoreys: number; cumCells: number; cumStoreys: number }> = [];
  // EXP-055: the caption's counts follow the recipe's field —
  // STOREYS_RIDGE_META for EXP-050's Tokyo Station field (the
  // default, so EXP-050's caption is byte-identical),
  // SHINJUKU_STOREYS_META when storeysMap.field is "shinjuku"
  // (set at stage setup, in the registration branch below).
  // Both metas carry the same field names by construction.
  let storeysMapMeta: typeof STOREYS_RIDGE_META | typeof SHINJUKU_STOREYS_META = STOREYS_RIDGE_META;
  // EXP-056: the tallest map's caption state — kept separate
  // from storeysMapMeta because the max quantity's honesty
  // line has a different shape (no total: a max has no sum to
  // publish). tallestMapMeta is set at stage setup only when
  // storeysMap.field is "tallest" (undefined for every other
  // recipe, so EXP-050/055 take their existing caption path
  // byte-unchanged); tallestMapTable is the per-step readout
  // computed once at setup from TALLEST_CELLS: the entering
  // class's minimum height and the cumulative cells on the map.
  // EXP-062: the same state carries the Shinjuku tallest field
  // when storeysMap.field is "shinjuku-tallest" (the meta and
  // the table then come from SHINJUKU_TALLEST_*); its meta
  // additionally names the field's tallest building, which the
  // caption's peak texts use (EXP-056's meta has no name, so
  // its texts compose byte-identically).
  let tallestMapMeta: typeof TALLEST_META | typeof SHINJUKU_TALLEST_META | undefined;
  let tallestMapTable: Array<{ minHeight: number; cumCells: number }> = [];
  // EXP-075: town-map state — the same pattern as the storeys
  // map's, for the real-町丁目 field. townMapMesh is the
  // TownMapDesc handle (undefined for every other recipe); the
  // tick publishes frame.townMap* (stage.ts's storeysMapAt, the
  // family's shared assembly clock) and drives the mesh's
  // reveal uniforms. townMapTable is the caption's per-step
  // readout, computed ONCE at stage setup from the baked census
  // itself (TOWN_AREAS + stage.ts's townClassOf + the recipe's
  // thresholds — the same rule the mesh applies): for each
  // reveal step, the cumulative towns / building volume /
  // resident population on the map.
  let townMapMesh: any;
  let townMapCaptionShown = "";
  let townMapTable: Array<{ cumAreas: number; cumVol: number; cumPop: number }> = [];
  // EXP-078: town-relief state — the same pattern, for the
  // re-draw. townReliefMesh is the TownReliefDesc handle;
  // townReliefTable is the caption's per-step cumulative table,
  // computed at setup from the same baked census (the facts are
  // EXP-075's, unchanged — only the staging and the channel
  // changed).
  let townReliefMesh: any;
  let townReliefCaptionShown = "";
  let townReliefTable: Array<{ cumAreas: number; cumVol: number; cumPop: number }> = [];
  // EXP-051: usage-ridge state — the same pattern as the
  // ridge's, for the usage-split field. usageRidgeMesh is the
  // UsageRidgeDesc handle (undefined for every other recipe);
  // the tick publishes frame.usageRidge* (stage.ts's
  // usageRidgeAt) and drives the mesh's usage index + extrusion.
  // The caption's per-usage counts come from the aggregation
  // itself (USAGE_RIDGE_META — the same numbers the aggregation
  // script printed), never from a runtime estimate.
  let usageRidgeMesh: any;
  let usageRidgeCaptionShown = "";
  // EXP-052: radius-ridge state — the same pattern as the
  // ridge's, for the radius-gated field. radiusRidgeMesh is
  // the RadiusRidgeDesc handle (undefined for every other
  // recipe); the tick publishes frame.rrCenter (stage.ts's
  // cameraGroundPoint of the gate-route camera — session 2's
  // decoupled route; the visible camera itself is parked on
  // EXP-039's wide) converted into the mesh's tangent frame
  // and drives the mesh's gate centre — there is no clock to
  // publish. The caption's counts come from the aggregation
  // itself (VOLUME_RIDGE_META).
  let radiusRidgeMesh: any;
  let radiusRidgeCaptionShown = "";
  // EXP-059: lens-ridge state — the same pattern as the
  // radius ridge's, for the two-centre field. lensRidgeMesh
  // is the LensRidgeDesc handle (undefined for every other
  // recipe); the tick publishes frame.lensCenters (stage.ts's
  // lensGateCentersAt: each walker on its own gate route, the
  // EXP-052 decoupling doubled) converted into the mesh's
  // tangent frame and drives BOTH gate centres, and narrates
  // frame.lensPhase (stage.ts's lensPhaseAt — the measured
  // life of the lens). The caption's counts come from the
  // aggregation itself (VOLUME_RIDGE_META); the phase facts
  // (83 cells / 219.6 m at the opening coincidence, 85 cells /
  // 137.8 m at the mid-loop crossing, 6.84 s empty stretches)
  // are the route gate's measured profile, recomputed through
  // the shipped functions in the test suite.
  let lensRidgeMesh: any;
  let lensRidgeCaptionShown = "";
  // EXP-058: calendar-ridge state — the same pattern as the
  // ridge's, for the calendar-driven field. calendarRidgeMesh
  // is the CalendarRidgeDesc handle (undefined for every other
  // recipe); the tick publishes frame.calendarRidge* (stage.ts's
  // calendarDayAt, the clock all three calendars share) and
  // drives the mesh's per-class factors (stage.ts's
  // calendarRidgeFactorsAt, resolved against the baked table —
  // the same src/lightingCalendar.ts month EXP-040 verified).
  // calendarRidgeStand is the caption's per-kind readout,
  // computed ONCE at stage setup from the aggregation itself
  // (VOLUME_CELLS + stage.ts's volumeClassOf + the recipe's
  // thresholds): for 粋 and 雅, the cells that stand and their
  // summed real volume; calendarRidgeCounts is the month's
  // day-type summary （粋 / 雅 / 幟 / 特別）, counted from the
  // baked table at the same setup.
  let calendarRidgeMesh: any;
  let calendarRidgeCaptionShown = "";
  let calendarRidgeStand: { iki: { cells: number; volume: number }; miyabi: { cells: number; volume: number } } = { iki: { cells: 0, volume: 0 }, miyabi: { cells: 0, volume: 0 } };
  let calendarRidgeCounts = { iki: 0, miyabi: 0, nobori: 0, special: 0 };
  // EXP-048: ringMesh is the handle of the custom
  // FrontRingDesc mesh (undefined until the stage setup adds it,
  // and forever undefined for every other recipe). The stage
  // tick's front block hands it the SAME frontRadius it publishes
  // for the buildings, so the drawn ring and the ignition wave
  // share one clock by construction.
  let ringMesh: any;
  // EXP-049: ringMeshB is the second strike's ring (undefined
  // unless the recipe's front names a second center). Same desc,
  // same config, same radius every tick — the two rings are two
  // instances of the one proven FrontRingDesc.
  let ringMeshB: any;
  // EXP-049 session 2: the intersection markers — one
  // FrontIntersectionDesc instance per intersection point
  // (intersectionMeshes[0] = east, [1] = west), anchored at the
  // recipe target like ring A and driven per tick from the
  // published frontIntersections. Undefined unless the recipe's
  // front names two centers; EXP-028/048 never create them.
  let intersectionMeshes: any[] = [];
  // EXP-066: skytreeMesh is the handle of the custom
  // SkytreePointsDesc (undefined until the stage setup adds it,
  // and forever undefined for every other recipe). The stage
  // tick hands it frame.gazeBand — stage.ts's gazeBandAt centre
  // height — so the drawn band and the caption's height readout
  // share one clock by construction. skytreeCaptionShown tracks
  // the caption text so the tick only rewrites the DOM when the
  // composed readout actually changes.
  let skytreeMesh: any;
  let skytreeCaptionShown = "";
  // EXP-040: calendar state. calendarIndexNow is the current
  // day's position in the baked month (src/lightingCalendar.ts)
  // and calendarKindNow that day's kind (iki / miyabi / other),
  // published by the stage tick from stage.ts's calendarDayAt;
  // calendarIndexNow = -1 / calendarKindNow undefined means no
  // calendar frame is running, so nothing is lit. The day ENTRY
  // (date / kind / real name) is looked up in the baked table by
  // the tick — the table is the piece's claim, so the viewer
  // reads it directly rather than re-deriving it. calendarLitSet
  // counts DISTINCT features lit on the current day (EXP-029
  // truthful counting: keyed by gml id when present, else by
  // centroid); the tick clears it when the day index changes,
  // before refresh() re-registers the new day's evaluations.
  // calendarCaptionShown tracks the caption text so the tick
  // only rewrites the DOM when the composed readout changes.
  let calendarIndexNow = -1;
  let calendarKindNow: string | undefined;
  const calendarLitSet = new Set<string>();
  let calendarCaptionShown = "";
  // EXP-045: Tocho calendar state — the same pattern as EXP-040's
  // calendar state above, for the second baked table
  // (src/tochoCalendar.ts). tochoIndexNow is the current day's
  // position in the baked month and tochoKindNow that day's kind
  // (special / none), published by the stage tick from stage.ts's
  // calendarDayAt (the one pure clock both calendars share);
  // tochoIndexNow = -1 / tochoKindNow undefined means no Tocho
  // calendar frame is running, so nothing is lit. tochoLitSet
  // counts DISTINCT features lit on the current day (the same
  // truthful keying as calendarLitSet); the tick clears it when
  // the day index changes, before refresh() re-registers the new
  // day's evaluations. tochoCaptionShown tracks the caption text
  // so the tick only rewrites the DOM when the readout changes.
  let tochoIndexNow = -1;
  let tochoKindNow: string | undefined;
  const tochoLitSet = new Set<string>();
  let tochoCaptionShown = "";
  let waterPlane: any;
  let waterPlaneLevel = Number.NaN;
  let startedAt = 0;
  let orbitElapsed = 0;
  let lastTick = 0;
  const evaluators = new Map<bigint, any>();
  const params = new URLSearchParams(location.search);
  if (params.get("ui") === "0") document.getElementById("ui")!.style.display = "none";
  const requestedId = params.get("stage") ?? params.get("recipe");
  // Stage-start anomaly fix (docs/stage-start-anomaly.md): an explicitly
  // requested stage/recipe id that is not in this bundle's RECIPES must
  // NOT silently fall back to RECIPES[0] and play the wrong stage. Show
  // an explicit error (document title + status + on-screen caption/probe,
  // so a screenshot catches it even though stage mode hides #ui) and do
  // not start any stage or scene.
  if (requestedId !== null && getRecipeOrNull(requestedId) === null) {
    const message = `unknown stage: ${requestedId}`;
    document.title = `CITY CONTENT LAB — ${message}`;
    status(message);
    const titleEl = document.getElementById("recipe-title");
    if (titleEl) titleEl.textContent = message;
    const noteEl = document.getElementById("note");
    if (noteEl) noteEl.textContent = message;
    const caption = document.createElement("p");
    caption.id = "stage-caption"; caption.textContent = message;
    document.body.append(caption);
    const probe = document.createElement("p");
    probe.id = "stage-probe"; probe.textContent = message;
    document.body.append(probe);
    (window as any).__stageError = message;
    return;
  }
  const recipe = getRecipe(requestedId);
  // EXP-026 shadow diagnostic (?shadowtest=opaque|dwtrue|depthfix|base):
  // active only on shadowOnly recipes (exp026-shadow-only and its D1
  // clone). Any other query state — and every non-shadowOnly recipe —
  // leaves the layer props, the sun sweep and the probe byte-identical
  // to the production path. Since EXP-065 the production payload
  // itself carries depthWrite: true; base preserves the pre-fix
  // payload (depthWrite: false) as the historical baseline. The laws
  // live in stage.ts (shadowTestCondition / shadowModelProps); see
  // EXP-026.md's 2026-12-03 addendum and EXP-065.md.
  const shadowTest = recipe.performance?.shadowOnly ? shadowTestCondition(params.get("shadowtest")) : undefined;
  // EXP-067 spike (?tintspike=amber): active only on recipes whose
  // front ember uses the TINT form (ember.tint named) — today
  // exactly exp060-two-fronts-tint. With the flag on, the front
  // style's tint branch forces the blend factor to exactly 1
  // (beta = 1.0, no decay: the recipe's pure amber, the most
  // extreme write the branch can make) and every return is probed
  // (see the branch itself and EXP-067.md). Any other query state
  // — and every other recipe — leaves every returned style
  // byte-identical to production: the flag adds one false check
  // inside the tint branch and nothing else. The parsing law lives
  // in stage.ts (tintSpikeCondition).
  const tintSpike = recipe.performance?.front?.ember?.tint !== undefined ? tintSpikeCondition(params.get("tintspike")) : undefined;
  // EXP-069 step-read (?tintstep=0.3|0.6|1.0): active only on
  // recipes whose front ember names stepRead — today exactly
  // exp069-two-fronts-display. With the flag on, the front style's
  // tint branch forces its blend factor to the named constant
  // (beta = 0.3 / 0.6 / 1.0, no decay) and every return is probed,
  // so a Chrome run reads the passed region's displayed colour at
  // three known blends and the practical beta floor is measured
  // (queue 7 prescription 3; EXP-069.md). Any other query state —
  // and every other recipe — leaves every returned style
  // byte-identical to production. The parsing law lives in
  // stage.ts (tintStepCondition). If both flags are ever set, the
  // step branch runs (it is checked first inside the tint branch);
  // the spike stays exp060's instrument.
  const tintStep = recipe.performance?.front?.ember?.stepRead !== undefined ? tintStepCondition(params.get("tintstep")) : undefined;
  const stage = params.has("stage") && !!recipe.performance?.shots.length;
  let stageStarted = false;
  let stageReady = false;
  let stageReadyAt = 0;
  let beginStage = () => {};
  const stageState = { playing: false, shotIndex: 0, progress: 0 };
  if (stage) {
    (window as any).__stage = stageState;
    document.getElementById("ui")!.style.display = "none";
    const caption = document.createElement("p");
    caption.id = "stage-caption"; caption.textContent = recipe.title;
    document.body.append(caption);
    const credits = document.createElement("p"); credits.id = "stage-credits";
    credits.textContent = recipe.mode === "lift" ? "都市データ: PLATEAU / 国土交通省" : "都市データ: PLATEAU / 国土交通省 · 地理院タイル · Re:Earth Terrain";
    document.body.append(credits);
    const probe = document.createElement("p"); probe.id = "stage-probe"; probe.textContent = "probe init";
    document.body.append(probe);
    if (recipe.performance?.flightRoutes) {
      // EXP-085: the destination selector — the stage UI's own
      // buttons (viewer.html's button styling), one per baked
      // route plus the return-to-menu button. A click is the
      // piece's only input: it sets the viewer's flight state
      // (flightSel / flightStartedAt, declared with the other
      // stage state) and the tick does the rest. The labels
      // carry the dataset's own lengths (FLIGHT_ROUTES).
      const bar = document.createElement("div");
      bar.id = "flight-dests";
      bar.style.cssText = "position:fixed;bottom:88px;left:50%;transform:translateX(-50%);display:flex;gap:8px;flex-wrap:wrap;justify-content:center;z-index:5;max-width:92vw";
      const markActive = () => {
        flightButtons.forEach((b, i) => {
          const on = i === flightSel;
          b.style.background = on ? "#26476a" : "";
          b.setAttribute("aria-current", on ? "true" : "false");
        });
      };
      FLIGHT_ROUTES.forEach((route, i) => {
        const b = document.createElement("button");
        b.textContent = `${route.name} ${(route.lengthM / 1000).toFixed(1)}km`;
        b.addEventListener("click", () => { flightSel = i; flightStartedAt = performance.now(); markActive(); });
        flightButtons.push(b);
        bar.append(b);
      });
      const back = document.createElement("button");
      back.textContent = "東京駅にもどる";
      back.addEventListener("click", () => { flightSel = -1; markActive(); });
      bar.append(back);
      document.body.append(bar);
    }
    if (recipe.performance?.priceEvolution) {
      const cfg = recipe.performance.priceEvolution;
      const bar = document.createElement("div");
      bar.id = "price-year";
      bar.style.cssText = "position:fixed;bottom:calc(60px + var(--price-caption-height, 58px));left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:center;z-index:5;max-width:92vw;background:#0a0c14de;padding:6px;white-space:nowrap";
      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "1983";
      slider.max = "2025";
      slider.step = "0.1";
      slider.value = "1983";
      slider.setAttribute("aria-label", "地価公示年");
      slider.style.width = "min(40vw, 420px)";
      const label = document.createElement("span");
      label.textContent = "1983年";
      slider.addEventListener("input", () => {
        priceManualYear = parseFloat(slider.value);
        label.textContent = `${Math.floor(priceManualYear)}年`;
      });
      const resumeFromSlider = () => {
        if (priceManualYear == null) return;
        const year = priceManualYear;
        const elapsed = year <= 1991
          ? cfg.introSec + (year - 1983) / 8 * cfg.toPeakSec
          : cfg.introSec + cfg.toPeakSec + cfg.peakHoldSec + (year - 1991) / 34 * cfg.toPresentSec;
        priceStartedAt = performance.now() - elapsed * 1000;
        priceManualYear = null;
      };
      // The design's contract: releasing the slider resumes the
      // autoplay from the year it was left at (the change event is
      // the release). The button is the explicit resume for the
      // cases change has not fired yet — keyboard adjustment still
      // holding focus on the slider.
      slider.addEventListener("change", resumeFromSlider);
      const resume = document.createElement("button");
      resume.textContent = "▶ 自動再生";
      resume.addEventListener("click", resumeFromSlider);
      priceYearSlider = slider;
      priceYearLabel = label;
      bar.append(slider, label, resume);
      document.body.append(bar);
    }
    if (recipe.performance?.raceRoutes) {
      // EXP-086: the pair selector — the same stage-UI button
      // idiom as the flight's, one per baked pair plus the
      // return-to-menu button. A click sets the viewer's race
      // state (raceSel / raceStartedAt) and the tick does the
      // rest. The labels carry the dataset's own ratios
      // (RACE_PAIRS — the car's route length over the walk's).
      const bar = document.createElement("div");
      bar.id = "race-pairs";
      bar.style.cssText = "position:fixed;bottom:88px;left:50%;transform:translateX(-50%);display:flex;gap:8px;flex-wrap:wrap;justify-content:center;z-index:5;max-width:92vw";
      const markActive = () => {
        raceButtons.forEach((b, i) => {
          const on = i === raceSel;
          b.style.background = on ? "#26476a" : "";
          b.setAttribute("aria-current", on ? "true" : "false");
        });
      };
      RACE_PAIRS.forEach((pair, i) => {
        const b = document.createElement("button");
        b.textContent = `${pair.name} ${pair.ratio.toFixed(2)}倍`;
        b.addEventListener("click", () => { raceSel = i; raceStartedAt = performance.now(); markActive(); });
        raceButtons.push(b);
        bar.append(b);
      });
      const back = document.createElement("button");
      back.textContent = "一覧にもどる";
      back.addEventListener("click", () => { raceSel = -1; markActive(); });
      bar.append(back);
      document.body.append(bar);
    }
    // Time presets configure the scene at initialization only. Live time drift
    // is unsupported; timeFrom/timeTo remain part of the durable recipe.
  }
  const rawProgress = params.get("progress");
  const fixedProgress = !stage && recipe.mode === "growth" && rawProgress !== null && rawProgress.trim() !== "" && Number.isFinite(Number(rawProgress))
    ? clamp(Number(rawProgress)) : undefined;
  (window as any).__idle = false;
  const place = PLACES[recipe.place];
  const time = TIMES[recipe.time];
  const camera = effectiveCamera(recipe);
  // EXP-032: the sight line is derived from the recipe camera itself
  // (stage.ts's sightLineFromCamera — the derivation is cited in
  // EXP-032.md and anchored by the tests), so the corridor constants
  // in the recipe are only the target (the station's real centroid
  // and roofline), the half-width and the station's gml:id.
  const corridorSight = recipe.performance?.corridor
    ? sightLineFromCamera(camera, recipe.performance.corridor.targetLng, recipe.performance.corridor.targetLat)
    : undefined;
  const orbit = { ...camera };
  const container = document.getElementById("app")!;
  const play = document.getElementById("play") as HTMLButtonElement;
  const reset = document.getElementById("reset") as HTMLButtonElement;
  document.title = `CITY CONTENT LAB — ${recipe.title}`;
  document.getElementById("recipe-title")!.textContent = recipe.title;
  document.getElementById("note")!.textContent = `${place.note} / ${time.label} / seed ${recipe.seed} / v${recipe.codeVersion}。${recipe.mode === "growth" ? "芸術的な成長表現です。歴史的再現ではありません。" : recipe.mode === "lift" ? "LIFT-LITE（地形切断なし）。" : recipe.material ? MATERIALS[recipe.material].note + " クローム・氷・ガラスは近似表現（真の屈折・環境反射なし）。" : "白モデル。"}`;
  for (const r of RECIPES) {
    const link = document.createElement("a");
    const url = new URL(location.href); url.searchParams.set("recipe", r.id);
    link.href = url.href; link.textContent = r.title;
    if (r.id === recipe.id) link.setAttribute("aria-current", "page");
    document.getElementById("recipes")!.append(link);
  }
  if (recipe.mode === "lift") document.getElementById("ground-attribution")!.hidden = true;
  const view = new ThreeView<DefaultDescriptions>({ container, shadow: true, backgroundColor: new Color().setHex(0x06080e), atmosphere: { date: new Date(time.iso) } });
  const plugin = new DefaultPlugin(); view.addPlugin(plugin);
  status("WASM初期化中…"); await view.init();
  (window as any).__view = view;
  if (recipe.performance?.shadowDiag) {
    // D1 diagnostic (EXP-026 appendix): enable the SDK's shadow map
    // debug viewers (ThreeView.shadowMapViewersEnabled, dist
    // index.d.ts:11422-11426 — a plain boolean property on the view).
    // When on (and the renderer's shadowMap is enabled — this view is
    // constructed with shadow: true), the SDK draws one 100x100
    // thumbnail per CSM cascade in a vertical stack at the left edge
    // (positions (0, 100*i)), inside the canvas, so a screenshot shows
    // the cascade depth maps themselves. The getter is read back and
    // published so the stage probe / window.__stage prove the setter
    // took effect; the 1 s interval below additionally surfaces the
    // live viewer count. Diagnostic only — no other recipe sets the
    // flag, and nothing here touches the colour or shadow passes.
    (stageState as any).shadowDiag = true;
    try {
      (view as any).shadowMapViewersEnabled = true;
      (stageState as any).shadowViewersEnabled = !!(view as any).shadowMapViewersEnabled;
    } catch (error) { console.warn("shadow map viewers unavailable", error); }
  }
  if (shadowTest) {
    // Publish the condition on the stage state (hence window.__stage
    // and the probe line), and pin the sun immediately: with the flag
    // present the sweep is frozen at SHADOW_TEST_SUN_ISO (the stage
    // tick below applies the same pin every frame), so the opaque /
    // dwtrue / depthfix / baseline runs are comparable frame-for-frame
    // under one fixed mid-afternoon sun. The recipe's camera and
    // shots are untouched.
    (stageState as any).shadowTest = shadowTest;
    (stageState as any).shadowPatched = 0;
    try { (view as any).atmosphere.date = new Date(SHADOW_TEST_SUN_ISO); }
    catch (error) { console.warn("shadowtest sun pin unavailable", error); }
    console.log(`shadowtest: condition ${shadowTest}, sun pinned at ${SHADOW_TEST_SUN_ISO}`);
  }
  if (tintSpike) {
    // Publish the condition on the stage state (hence window.__stage
    // and the probe line) from the start, so the probe segment is
    // present before the first passed building exists; the tick
    // below adds the evaluation count and the returned-object
    // samples after each refresh(). No camera, sun or layer state
    // is touched — the spike's only effect is inside the tint
    // branch's returned object.
    (stageState as any).tintSpike = tintSpike;
    (stageState as any).tintSpikeEvals = 0;
    console.log(`tintspike: condition ${tintSpike} on ${recipe.id} — passed state forced to beta = 1.0 pure amber (recipe hex, no decay); every tint-branch return is probed`);
  }
  if (tintStep !== undefined) {
    // Same publication discipline as the spike above: the parsed
    // beta is on the stage state from the start; the tick adds the
    // evaluation count and the returned-object samples after each
    // refresh(). Nothing outside the tint branch's returned
    // object is touched.
    (stageState as any).tintStep = tintStep;
    (stageState as any).tintStepEvals = 0;
    console.log(`tintstep: beta ${tintStep} on ${recipe.id} — passed state forced to beta = ${tintStep} (recipe ember line, no decay); every tint-branch return is probed`);
  }
  const scene = plugin.addDefaultPhotorealScene();
  if (recipe.performance?.sunFix) {
    // EXP-023 round 3, fix 1 (diagnostic opt-in): with applyColor left at
    // its default false, the sun's colour is solar irradiance times the
    // atmospheric transmittance, which is ~0 at the sunset altitude and
    // ~0.02 at golden (+2.6°) — the porcelain ends up lit by the 0.15
    // ambient alone and reads as a dark silhouette (see EXP-023 round 3).
    // applyColor: true makes the light use the configured colour directly
    // (the SDK nulls the transmittance lookup), so direction still comes
    // from the atmosphere date while strength is restored explicitly.
    scene.sun.update({ sun: { castShadow: true, applyColor: true, color: new Color().setHex(0xffb36b), intensity: 3 } } as any);
  } else {
    scene.sun.update({ sun: { castShadow: true } } as any);
  }
  if (stage) {
    // EXP-016 structural grade: the default photoreal scene extinguishes
    // light with distance (aerial-perspective transmittance), which is the
    // main "pull back and it goes black" path at sunset/night. Performances
    // opt out; the tuned static recipes keep the stock atmosphere.
    // B1 diagnostic opt-in (EXP-050 addendum): ?inscatter=off extends the
    // same update with inscatter: false, so the dark-cell brightness
    // floor can be attributed in a real browser — neither browser
    // harness can evaluate JS in the page, so the runtime toggle
    // becomes a stage feature. Any other query state leaves the
    // payload exactly as EXP-016 shipped it (the law is stage.ts's
    // aerialPerspectiveUpdate, pinned by the tests). The effective
    // value is then read back from the live pass — the handle's ref is
    // the AerialPerspectiveEffectDesc, its _instance is the
    // AerialPerspective pass, and the pass's public inscatter getter is
    // the same property the desc's onUpdateConfig writes — and
    // published on the probe as apInscatter; if the pass cannot be
    // reached, the probe reports "unknown" rather than echoing the
    // request.
    const inscatterOff = params.get("inscatter") === "off";
    let apInscatter: boolean | "unknown" = "unknown";
    try {
      (scene as any).aerialPerspective?.update(aerialPerspectiveUpdate(inscatterOff) as any);
      const liveInscatter = (scene as any).aerialPerspective?.ref?._instance?.inscatter;
      if (typeof liveInscatter === "boolean") apInscatter = liveInscatter;
    }
    catch (error) { console.warn("aerialPerspective unavailable", error); }
    (stageState as any).apInscatter = apInscatter;
    console.log(`aerialPerspective inscatter: requested ${inscatterOff ? "off" : "default"}, effective ${apInscatter}`);
  }
  // EXP-023 final diagnostic opt-in (round-3 fix 3): a stage performance
  // may replace the preset's ambient intensity with performance.ambientLift
  // to raise the ambient floor (the sunset/golden floor of 0.15 is what the
  // unlit porcelain reads as). Stage mode only, and only when the recipe
  // sets it — every existing recipe keeps the preset value, and the static
  // viewer is unchanged.
  const ambientIntensity = stage && recipe.performance?.ambientLift !== undefined ? recipe.performance.ambientLift : time.ambient;
  view.addLight({ ambient: { intensity: ambientIntensity, color: new Color().setHex(0x93a7cc) } } as any);
  // Stage mode reads darker than the tuned static framings (wide shots at
  // sunset/night fall off a cliff), so performances get a modest exposure
  // lift. Only ever raises exposure; the static viewer is unchanged.
  view.toneMappingExposure = time.exposure * (stage ? 1.25 : 1);
  if (recipe.mode === "lift") {
    scene.sky.update({ visible: false });
    scene.stars.update({ visible: false });
  }
  let cloudsHandle: any;
  for (const effect of [
    { clouds: { coverage: 0.45, lightShafts: true, haze: true } },
    { id: "ccl-bloom", selectiveBloom: { strength: 0.85, radius: 0.6, threshold: 0.55, smoothing: 0.2 } },
  ]) { try { const handle = view.addEffect(effect as any); if ("clouds" in effect) cloudsHandle = handle; if ((recipe.mode === "lift" || recipe.performance?.clouds === "off") && "clouds" in effect) handle.update({ visible: false } as any); } catch (error) { console.warn("Optional effect unavailable", error); } }
  if (stage && cloudsHandle && recipe.mode !== "lift") {
    // EXP-016: cloud haze is the second distance-darkening path; zero it for
    // performances (the proto measured haze density as a real factor).
    try { cloudsHandle.update({ clouds: { hazeDensityScale: 0 } } as any); }
    catch (error) { console.warn("cloud haze update unavailable", error); }
  }
  if (recipe.mode !== "lift") {
    const source = view.addSource({ type: "quantized-mesh", url: "https://terrain.reearth.land/cesium-mesh/ellipsoid/{z}/{x}/{y}.terrain", maxZoom: 18, requestVertexNormals: true, requestWaterMask: true } as any);
    const terrainLayer = view.addLayer({ type: "terrain", source, terrain: { castShadow: true, receiveShadow: true } } as any);
    if (stage && !recipe.performance?.shadowOnly) {
      // EXP-016: at a 1.5-degree sun a lit ground receives ~3% direct light
      // and the photo basemap crushes to black. Performances run the ground
      // unlit so its brightness is governed by the recipe tint alone.
      // EXP-026 exception: a shadowOnly performance keeps the ground lit —
      // an unlit ground cannot receive shadows, and the shadows are the
      // piece. Its sun sits higher (shadowpm + sunSweep) and sunFix holds
      // its strength, so the EXP-016 black-crush conditions do not apply.
      try { terrainLayer.update({ type: "terrain", source, terrain: { castShadow: true, receiveShadow: true, lit: false } } as any); }
      catch (error) { console.warn("terrain lit update unavailable", error); }
    }
    const photo = view.addSource({ type: "raster-tile", url: "https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg", maxZoom: 18 } as any);
    // EXP-037 opt-in (voidGround): the stage ground is unlit and its
    // brightness is governed by this tint alone (EXP-016, above), and
    // the tint multiplies the photo — so a recipe that sets
    // voidGround gets tint 0x000000 and the photo basemap is
    // extinguished completely: the ground becomes a uniform black
    // plane (the terrain mesh and the horizon remain). Recipes
    // without the flag take time.groundTint exactly as before. The
    // spike record is EXP-037.md.
    view.addLayer({ type: "raster", source: photo, raster: { color: new Color().setHex(recipe.performance?.voidGround ? 0x000000 : time.groundTint) } } as any);
  }
  const threshold = (p: Record<string, unknown> = {}) => {
    const h = p["bldg:measuredHeight"], x = p._x, y = p._y;
    if (!finite(h) || !finite(x) || !finite(y)) return 0.5;
    switch (recipe.growthOrder) {
      case "center-out": return clamp(Math.hypot((x - camera.lng) * 111320 * Math.cos(camera.lat * Math.PI / 180), (y - camera.lat) * 110540) / 1500);
      case "low-to-high": return clamp(h / 240);
      case "random": return seededRank(recipe.seed, x, y);
      case "giants-last": return h >= 150 ? 0.92 + 0.08 * clamp((h - 150) / 90) : clamp(h / 240);
      default: return 0.5;
    }
  };
  const style = ({ properties: p }: { properties?: Record<string, unknown> }) => {
    if (recipe.performance?.shadowOnly) {
      // EXP-026: the buildings are pure shadow casters. The layer model
      // (below) makes the colour pass fully transparent, so the colour
      // here is irrelevant; show stays true because hiding a feature
      // also removes it from the shadow pass. Per-feature opacity
      // deliberately stays 1: invisibility comes from the layer-level
      // opacity, and keeping the batch alpha at 1 keeps the feature
      // opaque to the depth/shadow pass (see EXP-026.md).
      return { color: new Color().setHex(0xffffff), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.band) {
      // EXP-027: the gaze band. One rule — light exists only at the
      // viewer's eye height. The stage tick publishes bandLevel (the stage
      // camera's height above the target plane, computed in stage.ts) and
      // refresh() re-evaluates this callback, exactly the EXP-022 water
      // pattern. The evaluator flips WHOLE buildings, so the band selects
      // the height stratum whose real measured height falls inside it:
      // those buildings glow (warm emissive + the layer's selective
      // bloom), everything else stays an unlit dark mass. Buildings
      // without a measured height never light.
      const height = p?.["bldg:measuredHeight"];
      const inBand = finite(height) && Math.abs(height - bandLevel) <= recipe.performance.band.halfWidth;
      // EXP-027 CHECK 1 adjustment: 0xffc98a x 1.6 blew out to pale
      // cream under the night stage exposure (1.7 x 1.25 = 2.125) — its
      // post-exposure blue channel reached ~1.84, so all channels
      // compressed together and the hue collapsed toward white. The
      // deeper 0xffa64d x 1.15 keeps blue at ~0.74 post-exposure (hue
      // survives as amber) while its emissive luminance (~0.81, Rec.709)
      // still clears the ccl-bloom threshold 0.55, so the halo survives.
      return inBand
        ? { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xffa64d), emissiveIntensity: 1.15, metalness: 0, roughness: 1, opacity: 1, show: true }
        : { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.front) {
      // EXP-028: the sound front. One rule — light is instant, sound
      // lags. The stage tick publishes frontRadius (343 m/s x seconds
      // since the cycle's flash, computed in stage.ts) and refresh()
      // re-evaluates this callback, exactly the EXP-022 water /
      // EXP-027 band pattern. A building flashes only while the front
      // is passing its real centroid: the distance uses the _x/_y
      // (lng/lat) attributes with the same equirectangular formula as
      // threshold()'s center-out order above. The flash is a 0.45 s
      // duty cycle by design: EXP-027 CHECK 2 proved a SUSTAINED
      // whole-building emissive blows out to cream under the night
      // exposure stack (1.7 x 1.25), but at an instant the blowout IS
      // the lightning — the hue is pale violet-white (humo's bolt
      // colour family) and the selective bloom carries the halo.
      // Buildings without a centroid never flash.
      // EXP-049: the distance is to the NEAREST strike center
      // (stage.ts's frontDistanceAt over frontCentersNow, the
      // centers the tick publishes with the radius): with two
      // centers the building flashes when the FIRST front reaches
      // it. With the single published center — the recipe target —
      // frontDistanceAt is the formula above verbatim.
      const dist = frontDistanceAt(frontCentersNow ?? [{ lng: camera.lng, lat: camera.lat }], p?._x, p?._y);
      const behind = frontRadius - dist;
      const lit = behind >= 0 && behind <= recipe.performance.front.speed * recipe.performance.front.flashSec;
      if (lit) return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xdde3ff), emissiveIntensity: 1.8, metalness: 0, roughness: 1, opacity: 1, show: true };
      // EXP-054 opt-in (front.ember): the passed state. A building
      // the front has already passed this cycle (behind beyond the
      // flash window) holds the recipe's ember instead of returning
      // to the dark base, so the crossed ground stays readable;
      // before arrival it is the dark base as always. EXP-028/048/
      // 049 never set ember, so their two-state read is unchanged.
      // Two ember forms share this branch, gated on the recipe:
      // (legacy, exp054) a faint steady EMISSIVE — 0xffa64d (Rec.709
      // ~0.81) x 0.22 = ~0.18 pre-exposure, under the 0.55 selective
      // bloom threshold. EXP-054's CHECK 2 found that form reads as
      // flat paint at any intensity: an emissive addend is identical
      // on every face, so it destroys the per-face variance the
      // base material carries (the spike's displayed CV: 0.022
      // against the base's 0.332).
      // (EXP-060, tint x decay) the ember moves into the DIFFUSE
      // channel: color = the dark base lerped toward the amber by
      // tint x exp(-tau / decaySec), tau = seconds since this
      // building's flash ended — a pure function of behind and the
      // recipe's own speed/flashSec, no stored state. Emissive is
      // 0, so the flash stays the only emissive state, and the
      // scene lighting multiplies the tint per face: the building's
      // own shading (roof vs wall, orientation) carries the warmth,
      // which then cools back to the base behind the front — the
      // passed city reads as a wake, brightest just behind the
      // front, not a filled disc. Blend and decay constants are the
      // recipe's (tint 0.12, decaySec 2.0; the spike's model puts
      // the tinted state's per-face CV at ~0.78x the base's).
      // The blend is computed by hand on toArray()'s linear values
      // and stored via setRGBLinear: the SDK's Color wrapper
      // (@navaramap/three) has NO lerp method — session 1 called
      // .lerp() here, which threw on the first passed building;
      // refresh()'s catch then discarded the tile's evaluator for
      // good and the tile fell back to the batch texture's white
      // default (EXP-060 session 2; scripts/test-viewer.cjs now
      // pins every Color method call in src/ against the wrapper's
      // documented API surface).
      const ember = recipe.performance.front.ember;
      if (ember && behind > recipe.performance.front.speed * recipe.performance.front.flashSec) {
        if (ember.tint !== undefined) {
          if (tintStep !== undefined) {
            // EXP-069 step-read branch (flagged runs only — the
            // production computation below is untouched and is the
            // only path an unflagged run executes): the production
            // blend with its factor forced to the flag's constant
            // beta (0.3 / 0.6 / 1.0) and NO decay, through the
            // identical hand-lerp + setRGBLinear write, so the
            // whole passed region sits at one known blend. The
            // return is read back from the very object handed to
            // the evaluator (toArray / toHex) and counted, exactly
            // the EXP-067 probe discipline: the pre-registered
            // written values for the three steps (EXP-069.md) are
            // checked against the object, and the screen read at
            // each step fixes the practical beta floor.
            const stepBaseLin = new Color().setHex(0x141c2c).toArray();
            const stepAmberLin = new Color().setHex(ember.hex).toArray();
            const stepped = new Color().setRGBLinear(
              stepBaseLin[0] + (stepAmberLin[0] - stepBaseLin[0]) * tintStep,
              stepBaseLin[1] + (stepAmberLin[1] - stepBaseLin[1]) * tintStep,
              stepBaseLin[2] + (stepAmberLin[2] - stepBaseLin[2]) * tintStep,
            );
            const stepResult = { color: stepped, emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
            tintStepEvalCount++;
            const stepGmlId = p?.["gml:id"];
            const stepKey = typeof stepGmlId === "string" && stepGmlId ? `g:${stepGmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p._x},${p._y}` : "unknown";
            const stepSample = { key: stepKey, hex: stepped.toHex(), rgb: [...stepped.toArray()], opacity: stepResult.opacity };
            if (tintStepSamples.length < 4) tintStepSamples.push(stepSample);
            tintStepLast = stepSample;
            if (tintStepEvalCount === 1) console.log(`tintstep: first tint-branch return ${JSON.stringify(stepSample)}`);
            return stepResult;
          }
          if (tintSpike) {
            // EXP-067 spike branch (flagged runs only — the
            // production computation below is untouched and is the
            // only path an unflagged run executes): the production
            // blend with its factor forced to exactly 1 — beta =
            // 1.0 and f = 1 at every tau, so no decay — which makes
            // the returned Color the recipe's PURE amber, built
            // through the identical hand-lerp + setRGBLinear write.
            // The return is then read back from the very object
            // handed to the evaluator (its toArray linear values
            // and its toHex, which round-trips through sRGB: pure
            // amber must read back as the recipe hex) and counted,
            // so the probe proves what the evaluator returned. If
            // the probe shows amber while the screen stays black,
            // the colour dies downstream of the callback — in the
            // SDK's batch-texture propagation (EXP-067.md).
            const spikeBaseLin = new Color().setHex(0x141c2c).toArray();
            const spikeAmberLin = new Color().setHex(ember.hex).toArray();
            const spiked = new Color().setRGBLinear(
              spikeBaseLin[0] + (spikeAmberLin[0] - spikeBaseLin[0]) * 1,
              spikeBaseLin[1] + (spikeAmberLin[1] - spikeBaseLin[1]) * 1,
              spikeBaseLin[2] + (spikeAmberLin[2] - spikeBaseLin[2]) * 1,
            );
            const spikeResult = { color: spiked, emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
            tintSpikeEvalCount++;
            const spikeGmlId = p?.["gml:id"];
            const spikeKey = typeof spikeGmlId === "string" && spikeGmlId ? `g:${spikeGmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p._x},${p._y}` : "unknown";
            const spikeSample = { key: spikeKey, hex: spiked.toHex(), rgb: [...spiked.toArray()], opacity: spikeResult.opacity };
            if (tintSpikeSamples.length < 4) tintSpikeSamples.push(spikeSample);
            tintSpikeLast = spikeSample;
            if (tintSpikeEvalCount === 1) console.log(`tintspike: first tint-branch return ${JSON.stringify(spikeSample)}`);
            return spikeResult;
          }
          const tau = (behind - recipe.performance.front.speed * recipe.performance.front.flashSec) / recipe.performance.front.speed;
          const f = ember.decaySec ? Math.exp(-tau / ember.decaySec) : 1;
          const baseLin = new Color().setHex(0x141c2c).toArray();
          const amberLin = new Color().setHex(ember.hex).toArray();
          const k = ember.tint * f;
          const tinted = new Color().setRGBLinear(
            baseLin[0] + (amberLin[0] - baseLin[0]) * k,
            baseLin[1] + (amberLin[1] - baseLin[1]) * k,
            baseLin[2] + (amberLin[2] - baseLin[2]) * k,
          );
          return { color: tinted, emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
        }
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(ember.hex), emissiveIntensity: ember.intensity, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.drop) {
      // EXP-031: the free-fall drop. One rule — a building lights at
      // the moment an object dropped from its roof would land:
      // t = sqrt(2h/g) on its real bldg:measuredHeight (stage.ts's
      // landingTimeSec, g from the recipe). No time compression, no
      // reordering: the landing order is the district's real height
      // distribution itself. The stage tick publishes dropElapsedNow
      // (seconds since this cycle's release) and refresh()
      // re-evaluates this callback, exactly the EXP-028 front
      // pattern. Before its landing moment a building is the dark
      // base mass (0x141c2c, the EXP-027/028 unlit value); AT the
      // moment it flashes for flashSec with the EXP-028 front flash
      // values (0xdde3ff x 1.8 — at an instant the blowout IS the
      // impact, and the selective bloom carries the halo); after
      // that it SETTLES to a steady warm emissive for the rest of
      // the cycle, because landed things stay. Settled: 0xffa64d
      // (Rec.709 luma ~0.70) x 0.7 = ~0.49 pre-exposure — just under
      // the 0.55 selective-bloom threshold, so the settled city is
      // lit but calm, clearly apart from both the dark base and the
      // 1.8 flash in hue and intensity (EXP-027 measured a SUSTAINED
      // 1.15 amber blowing toward cream under the night stack; 0.7
      // stays well below that). Buildings with no measured height
      // never land: they stay dark for the whole piece, and the
      // caption says so.
      // Truthful counting (EXP-029 pattern): a feature registers in
      // dropLandedSet once its landing moment has passed, keyed by
      // gml id when present, else by centroid; the tick clears the
      // set at each cycle boundary, before refresh.
      const height = p?.["bldg:measuredHeight"];
      if (!finite(height)) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      const landAt = landingTimeSec(height, recipe.performance.drop.g);
      if (dropElapsedNow < landAt) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p?._x},${p?._y}` : null;
      if (key) dropLandedSet.add(key);
      if (dropElapsedNow - landAt <= recipe.performance.drop.flashSec) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xdde3ff), emissiveIntensity: 1.8, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xffa64d), emissiveIntensity: 0.7, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.corridor) {
      // EXP-032: the sight corridor. One rule — only the buildings
      // that block the view of Tokyo Station disappear. The sight
      // test is stage.ts's corridorClass (shared with the tests):
      // a building blocks iff its real centroid lies within
      // halfWidth of the camera->station axis, strictly between
      // camera and station, and its real measured height rises
      // above the sight line to the station's roofline there.
      // Everything else — buildings below the line, buildings off
      // the axis, buildings behind the station, buildings with no
      // measured height — is never touched. The phases come from
      // the stage tick (stage.ts, pure functions of the loop
      // ratio): phase 0 the occluded city stands whole; phase 1
      // the blockers flag amber in camera-distance order (a
      // blocker's flag window sweeps with its rank along the axis,
      // so the audience sees WHAT blocks, nearest first); phase 2
      // the corridor opens — blockers hide nearest-first via the
      // proven per-feature show:false path (EXP-021 growth /
      // EXP-023 waterHide / EXP-029 audit), each flashing amber
      // just before it goes; phase 3 holds on the revealed
      // station. The station alone (identified by its real gml:id)
      // receives the warm lift from phase 2 on — EXP-031's settled
      // value (0xffa64d x 0.7, just under the bloom threshold) —
      // because the disappearance must CREATE a view, not a hole:
      // that is the design's answer to EXP-021/029, where vanished
      // buildings left photo-ground holes indistinguishable from
      // roads. Here the carved corridor terminates on a lit,
      // identifiable building, framed by the standing neighbours.
      // Truthful counting (EXP-029 pattern): blockers and hidden
      // blockers register as distinct features (gml id, else
      // centroid) as the style evaluates them.
      // EXP-043 opt-in (corridor.lift): the standing city's style.
      // Without lift (exp032-corridor) it is the dark base mass in
      // every phase — EXP-032's recorded presentation failure: at
      // night an unlit building field is the EXP-023 dark mass, so
      // the corridor's walls never read as buildings and the
      // disappearances had no visible objects. With lift, every
      // standing building — non-blockers, blockers outside their
      // flag/hide moment, the station before the opening phase,
      // features the sight test cannot classify — carries the
      // EXP-029 survivor lift (porcelain 0xbfc9d9 x 0.75, luminance
      // ~0.59, just above the selective-bloom threshold) from the
      // first frame, so the carved corridor reads as a slot of
      // missing lit masses. The station's warm lift (below, from
      // the opening phase on) stays distinct from the porcelain.
      const c = recipe.performance.corridor;
      const cls = corridorClass(corridorSight!, c.targetLng, c.targetLat, c.targetHeight, c.halfWidth, p?._x, p?._y, p?.["bldg:measuredHeight"]);
      const dark = { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      const standing = c.lift
        ? { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xbfc9d9), emissiveIntensity: 0.75, metalness: 0, roughness: 1, opacity: 1, show: true }
        : dark;
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p?._x},${p?._y}` : null;
      if (cls?.blocks) {
        if (key) corridorBlockerSet.add(key);
        const rank = cls.along / corridorSight!.axisLen;
        if (corridorPhaseNow === 1) {
          const start = rank * 0.75;
          return corridorProgressNow >= start && corridorProgressNow <= start + 0.25
            ? { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xff9d1c), emissiveIntensity: 1.2, metalness: 0, roughness: 1, opacity: 1, show: true }
            : standing;
        }
        if (corridorPhaseNow === 3 || (corridorPhaseNow === 2 && rank <= corridorProgressNow)) {
          if (key) corridorHiddenSet.add(key);
          return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: false };
        }
        if (corridorPhaseNow === 2 && rank - corridorProgressNow <= 0.05) {
          return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xff9d1c), emissiveIntensity: 1.2, metalness: 0, roughness: 1, opacity: 1, show: true };
        }
        return standing;
      }
      if (gmlId === c.stationId && corridorPhaseNow >= 2) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xffa64d), emissiveIntensity: 0.7, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      return standing;
    }
    if (recipe.performance?.audit) {
      // EXP-029: the vanishing audit. One rule — only buildings whose
      // record is missing disappear. The stage tick publishes
      // auditStepNow / auditGoneThrough (pure functions of the loop
      // ratio, computed in stage.ts) and refresh() re-evaluates this
      // callback, exactly the EXP-022 water / EXP-027 band pattern.
      // Class assignment is cumulative-exclusive — each building
      // belongs to exactly one class and vanishes once, in audit
      // order: (4) no detail record at all (usage, storeys, address
      // AND roof-edge area all null together — the block-missing
      // class of the census) is carved out FIRST, because it also
      // satisfies step 1's raw condition (usage null) and would
      // otherwise swallow the later classes; then (1) usage null or
      // the explicit 不明 category, (2) storeysAboveGround null,
      // (3) measuredHeight null. Everything else is class 0 — the
      // recorded city, which never vanishes. Steps and classes are
      // decoupled: each recipe step names its class (`cls`), so the
      // audit can skip a class — session 2 dropped the storeys step
      // because the diagnosis round proved storeys missingness is
      // perfectly nested inside class 4 (0 of 6,399 sampled
      // buildings), leaving class 2 structurally empty. Disappearance
      // uses the proven per-feature hide path: show:false, the same
      // switch EXP-021 growth and EXP-023 waterHide use (there is no
      // per-feature opacity fade in this evaluator usage). A class in
      // its flag window glows amber first, so the eye registers the
      // building before it goes (the EXP-021 basemap-paradox guard).
      // FINAL PHASE (all steps applied): survivors (class 0) get a
      // porcelain emissive lift so the recorded city reads as LIT and
      // the vanished holes read as dark gaps in it — CHECK 1's final
      // state failed exactly here (black silhouettes on dark ground,
      // holes indistinguishable from roads). Lift: 0xbfc9d9 (sRGB
      // luma ~0.784) x 0.75 = ~0.59, inside the 0.5-0.65 target band
      // and just over the 0.55 selective-bloom threshold; the 0.9-1.0
      // intensity range computes to 0.71-0.78, the zone that blew
      // pale under the night exposure stack in EXP-027, so it was
      // deliberately not used. The lift applies ONLY in the final
      // phase, never during the audit steps.
      const stepClasses = recipe.performance.audit.steps.map((s) => s.cls);
      const goneClasses = stepClasses.slice(0, auditGoneThrough);
      const flagCls = auditStepNow > 0 ? stepClasses[auditStepNow - 1] : 0;
      const isNull = (v: unknown) => v === null || v === undefined || v === "";
      const usage = p?.["bldg:usage"];
      const storeys = p?.["bldg:storeysAboveGround"];
      const address = p?.["bldg:address"];
      const roofEdge = p?.["uro:BuildingDetailAttribute_uro:buildingRoofEdgeArea"];
      const height = p?.["bldg:measuredHeight"];
      let cls = 0;
      if (isNull(usage) && isNull(storeys) && isNull(address) && isNull(roofEdge)) cls = 4;
      else if (isNull(usage) || usage === "不明") cls = 1;
      else if (isNull(storeys)) cls = 2;
      else if (!finite(height)) cls = 3;
      // Truthful counting: register this feature's identity in its
      // class set. Sets dedupe repeat evaluations (every refresh) and
      // the same feature arriving via two layers. Features with
      // neither a gml id nor a centroid are styled but not counted.
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p?._x},${p?._y}` : null;
      if (key) auditClassSets[cls].add(key);
      if (cls > 0 && goneClasses.includes(cls)) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: false };
      }
      if (cls > 0 && cls === flagCls) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xff9d1c), emissiveIntensity: 1.2, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      if (cls === 0 && auditGoneThrough >= stepClasses.length) {
        // Final phase only: the recorded city, lit porcelain. The
        // holes are the show:false buildings above — dark gaps in
        // this lit field.
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xbfc9d9), emissiveIntensity: 0.75, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.record) {
      // EXP-033: the record portrait. One rule — a building's
      // presence on screen is decided ONLY by the completeness of
      // its real record. Classification is stage.ts's recordClassOf
      // (shared with the tests), fed with the same flat attributes
      // the EXP-029 audit reads: 0 FULL / 1 PARTIAL / 2 NONE. The
      // three classes are separated BY STRUCTURE ONLY (the EXP-030
      // lesson — no hue separation): FULL is lit porcelain, the
      // EXP-029 survivor lift verbatim (emissive 0xbfc9d9 x 0.75,
      // sRGB luma ~0.59, just over the 0.55 bloom threshold) on the
      // shared dark base, opaque; PARTIAL is a translucent ghost —
      // per-feature opacity 0.4 (the EXP-003 material path; the
      // layer opts into transparent for record recipes below),
      // emissive off, on a mid-lightness base (0x8b98ab, in the same
      // blue-grey family as the base and the lift) so the layer
      // reads by lightness and translucency against both ground and
      // sky; NONE stays the dark base mass (0x141c2c, the
      // EXP-027/028/031 unlit value), opaque, emissive off, in
      // every phase — it never lights, including the district's
      // tallest tower (235.2 m, NONE class; EXP-033.md).
      // Staging (the recipe's thresholds, seconds within the
      // cycle): before fullFromSec every class is the dark mass;
      // FULL ignites at fullFromSec, all at once — the rule admits
      // no ordering inside a class; PARTIAL ghosts in at
      // partialFromSec; from holdFromSec the portrait simply holds
      // (the style no longer changes, the tick's caption names the
      // NONE count). The sequence REVEALS rather than removes, so
      // the EXP-021/029 basemap paradox (a vanished building's
      // trace is photo ground) cannot occur.
      // Truthful counting (EXP-029 pattern): every evaluated
      // feature registers in its class set, keyed by gml id when
      // present, else by centroid; the tick clears the sets at
      // each cycle boundary, before refresh.
      const rec = recipe.performance.record;
      const rcls = recordClassOf(p?.["bldg:usage"], p?.["bldg:storeysAboveGround"], p?.["bldg:measuredHeight"], p?.["bldg:address"], p?.["uro:BuildingDetailAttribute_uro:buildingRoofEdgeArea"]);
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p?._x},${p?._y}` : null;
      if (key) recordClassSets[rcls].add(key);
      const dark = { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      if (rcls === 2) return dark;
      if (rcls === 0) {
        return recordElapsedNow >= rec.fullFromSec
          ? { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xbfc9d9), emissiveIntensity: 0.75, metalness: 0, roughness: 1, opacity: 1, show: true }
          : dark;
      }
      return recordElapsedNow >= rec.partialFromSec
        ? { color: new Color().setHex(0x8b98ab), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 0.4, show: true }
        : dark;
    }
    if (recipe.performance?.floors) {
      // EXP-034: the two rulers. One rule — buildings light in the
      // order of their real recorded storeys; the next cycle
      // re-reads the same city by real measured height. The stage
      // tick publishes floorsElapsedNow / floorsAxisNow (stage.ts's
      // pure functions) and refresh() re-evaluates this callback,
      // exactly the EXP-031 drop pattern — this branch is the drop
      // branch with the ignition law keyed on the cycle's axis:
      // "storeys" cycles use stage.ts's storeysTimeSec (a uniform
      // tick per floor — counting), "height" cycles reuse
      // landingTimeSec (the EXP-031 fall). Encoding is EXP-031's
      // verbatim: before ignition the dark base mass (0x141c2c);
      // at the moment, a flashSec flash with the EXP-028/031 values
      // (0xdde3ff x 1.8, selective bloom carries the halo); after
      // that a steady warm emissive (0xffa64d x 0.7, just under the
      // bloom threshold) for the rest of the cycle. A building
      // whose value on the cycle's axis is unrecorded never ignites
      // in that cycle — in storeys cycles that is the no-detail
      // set (EXP-033's NONE buildings, including the district's
      // tallest tower at 235.2 m, which then falls LAST in the
      // height cycle); the caption says which axis is dark-blind.
      // The record is read as recorded: a 202.3 m tower with one
      // recorded floor ignites at 0.2 s in a storeys cycle — that
      // is the data's honesty, not a bug (EXP-034.md).
      // Truthful counting (EXP-029 pattern): a feature registers
      // in floorsLitSet once its ignition moment has passed, keyed
      // by gml id when present, else by centroid; the tick clears
      // the set at each cycle boundary, before refresh.
      const fl = recipe.performance.floors;
      const axisValue = floorsAxisNow === "storeys" ? p?.["bldg:storeysAboveGround"] : p?.["bldg:measuredHeight"];
      if (!finite(axisValue)) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      const igniteAt = floorsAxisNow === "storeys" ? storeysTimeSec(axisValue, fl.secPerFloor) : landingTimeSec(axisValue, fl.g);
      if (floorsElapsedNow < igniteAt) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p?._x},${p?._y}` : null;
      if (key) floorsLitSet.add(key);
      if (floorsElapsedNow - igniteAt <= fl.flashSec) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xdde3ff), emissiveIntensity: 1.8, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xffa64d), emissiveIntensity: 0.7, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.radius) {
      // EXP-035: the camera-relative gate. One rule — light reaches
      // only within a fixed radius of the camera: a building is lit
      // only while the HORIZONTAL distance between its real
      // centroid and the stage camera's own ground point is within
      // radiusM (stage.ts's withinRadius, shared with the tests;
      // the centre is stage.ts's radiusCenter, derived from the
      // interpolated stage camera — never re-interpolated here).
      // The gate is BINARY (no annulus/ghost band — the boundary
      // reads as the wave of entry flashes itself; see EXP-035.md):
      // outside, the dark base mass (0x141c2c, the EXP-027/028/031
      // unlit value); at the moment of ENTRY, a flashSec flash with
      // the EXP-028/031 values (0xdde3ff x 1.8 — at an instant the
      // blowout is the event, and the selective bloom carries the
      // halo); while inside, a steady warm emissive (0xffa64d
      // x 0.7, the EXP-031 settled value, just under the bloom
      // threshold); on exit, straight back to the dark mass.
      // Entry is a per-feature state transition (radiusEnteredMap):
      // a feature evaluated inside whose key has no entry stamp —
      // or whose stamp predates its last exit — is stamped with
      // the current loop elapsed; leaving the disc deletes the
      // stamp. A stamp from a previous loop makes elapsed -
      // enteredAt negative after the wrap, which reads as settled,
      // so a building that stays inside across the loop seam never
      // re-flashes. Buildings without a centroid are never inside
      // (withinRadius is false) and stay dark.
      // Truthful counting: a feature registers in radiusLitSet
      // while it evaluates inside; the tick clears the set before
      // every refresh, so the published count is the number of
      // distinct features inside in the current tick.
      const rad = recipe.performance.radius;
      const dark = { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      const x = p?._x, y = p?._y;
      const inside = radiusCenterNow !== undefined && withinRadius(radiusCenterNow.lng, radiusCenterNow.lat, x, y, rad.radiusM);
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(x) && finite(y) ? `c:${x},${y}` : null;
      if (!inside) {
        if (key) radiusEnteredMap.delete(key);
        return dark;
      }
      if (key) {
        radiusLitSet.add(key);
        if (!radiusEnteredMap.has(key)) radiusEnteredMap.set(key, radiusElapsedNow);
      }
      const enteredAt = key ? radiusEnteredMap.get(key)! : radiusElapsedNow;
      const sinceEntry = radiusElapsedNow - enteredAt;
      if (sinceEntry >= 0 && sinceEntry <= rad.flashSec) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xdde3ff), emissiveIntensity: 1.8, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xffa64d), emissiveIntensity: 0.7, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.usage) {
      // EXP-036: the usage rotation. One rule — at any moment
      // exactly ONE real usage category is lit. The stage tick
      // publishes usageCategoryNow / usageElapsedNow (stage.ts's
      // usagePhaseAt, shared with the tests) and refresh()
      // re-evaluates this callback, exactly the EXP-031 drop
      // pattern. A feature lights iff its real bldg:usage IS the
      // active category: for flashSec after the phase begins it
      // flashes (0xdde3ff x 1.8, the EXP-028/031 values), then it
      // settles warm (0xffa64d x 0.7) for the rest of the phase.
      // Everything else is the dark base mass (0x141c2c): the
      // previous phase's category returns to dark the instant the
      // phase changes (no overlap, no residue — refresh()
      // re-evaluates every feature against the new category),
      // categories the recipe omits never light, and buildings
      // whose usage is the explicit 不明 or has no record at all
      // (null) never light in any phase — the honest missingness
      // of EXP-029/033, including the district's tallest tower
      // (235.2 m, usage null).
      // Truthful counting (EXP-029 pattern): a feature of the
      // active category registers in usageLitSet, keyed by gml id
      // when present, else by centroid; the tick clears the set
      // when the phase index changes, before refresh.
      const usg = recipe.performance.usage;
      const dark = { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      if (usageCategoryNow === undefined || p?.["bldg:usage"] !== usageCategoryNow) return dark;
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p?._x},${p?._y}` : null;
      if (key) usageLitSet.add(key);
      if (usageElapsedNow >= 0 && usageElapsedNow <= usg.flashSec) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xdde3ff), emissiveIntensity: 1.8, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xffa64d), emissiveIntensity: 0.7, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.layerPeel) {
      // EXP-091: the evaluator has no per-feature opacity fade.
      // Buildings disappear when their step's fade completes;
      // the ground polygons carry the continuous fade.
      const cfg = recipe.performance.layerPeel;
      const usage = p?.["bldg:usage"];
      const group = typeof usage === "string" && cfg.homeUsages.includes(usage) ? 7
        : typeof usage === "string" && cfg.publicUsages.includes(usage) ? 4
        : typeof usage === "string" && cfg.workUsages.includes(usage) ? 5 : 6;
      if (group !== 7 && peelGroupGone(peelUpeelNow, group)) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: false };
      }
      return { color: new Color().setHex(0xffffff), emissive: new Color().setHex(recipe.mode === "lift" ? 0xffffff : 0), emissiveIntensity: recipe.mode === "lift" ? 0.15 : 0, opacity: 1, show: recipe.mode !== "growth" || threshold(p) <= progress };
    }
    if (recipe.performance?.radiusUsage) {
      // EXP-042: the combination. One rule — inside the camera's
      // radius, only the usage of the moment is lit. A feature is
      // lit iff BOTH proven gates pass: its real centroid is
      // within radiusM of the stage camera's ground point
      // (stage.ts's withinRadius against the published
      // ruCenterNow — the EXP-035 gate, the centre never
      // re-interpolated here) AND its real bldg:usage IS the
      // active category (ruCategoryNow, stage.ts's usagePhaseAt
      // via stageFrame — the EXP-036 gate). Everything failing
      // either gate is the dark base mass (0x141c2c): the active
      // category outside the disc, other categories inside it,
      // categories the recipe omits, the explicit 不明, and
      // buildings with no usage record at all (including the
      // district's tallest tower, 235.2 m, usage null — it stands
      // inside the disc mid-loop and stays dark).
      // Becoming lit — for either reason — is one transition in
      // ruEnteredMap (the EXP-035 entry pattern, its predicate
      // widened to the conjunction): a lit feature with no stamp
      // is stamped with the current loop elapsed and flashes for
      // flashSec (0xdde3ff x 1.8, the EXP-028/031 values), then
      // settles warm (0xffa64d x 0.7); leaving the lit set for
      // either reason (the disc moved off, the phase turned away)
      // deletes the stamp and returns the building to the dark
      // mass at once — no overlap, no residue. A stamp from a
      // previous loop makes elapsed - enteredAt negative after
      // the wrap, which reads as settled. Buildings without a
      // centroid are never inside (withinRadius is false) and
      // stay dark.
      // Truthful counting: a feature registers in ruLitSet while
      // it evaluates lit; the tick clears the set before every
      // refresh, so the published count is the number of distinct
      // features lit in the current tick (the EXP-035
      // current-state pattern — the disc moves, so a per-phase
      // accumulation would overstate).
      const ru = recipe.performance.radiusUsage;
      const dark = { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      const x = p?._x, y = p?._y;
      const lit = ruCenterNow !== undefined && ruCategoryNow !== undefined
        && p?.["bldg:usage"] === ruCategoryNow
        && withinRadius(ruCenterNow.lng, ruCenterNow.lat, x, y, ru.radiusM);
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(x) && finite(y) ? `c:${x},${y}` : null;
      if (!lit) {
        if (key) ruEnteredMap.delete(key);
        return dark;
      }
      if (key) {
        ruLitSet.add(key);
        if (!ruEnteredMap.has(key)) ruEnteredMap.set(key, ruElapsedNow);
      }
      const enteredAt = key ? ruEnteredMap.get(key)! : ruElapsedNow;
      const sinceEntry = ruElapsedNow - enteredAt;
      if (sinceEntry >= 0 && sinceEntry <= ru.flashSec) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xdde3ff), emissiveIntensity: 1.8, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xffa64d), emissiveIntensity: 0.7, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.rimBand) {
      // EXP-063: the rim. One rule — a building lights only
      // while it stands IN THE BAND: its real centroid's
      // horizontal distance from the walking point lies in
      // [innerM, outerM] (stage.ts's withinBand against the
      // published rimCenterNow — the gate route's ground
      // point, never re-interpolated here). The disc's
      // INTERIOR does not light, and neither does anything
      // beyond the rim: inside, outside, and the walking point
      // itself are all the family's dark base mass (0x141c2c),
      // so the only lit geometry on screen is the rim — the
      // boundary drawn as a place, where EXP-035/042 leave it
      // as a rule to infer. The separation from the disc
      // pieces is STRUCTURAL (annulus vs disc), not a hue
      // family (the EXP-047 rule): the lit values are the
      // family's own — entry into the band flashes for
      // flashSec (0xdde3ff x 1.8, the EXP-028/031 values),
      // then settles warm (0xffa64d x 0.7) for the rest of the
      // transit; leaving the band (either edge — the point
      // overtakes the building, or the building falls behind
      // the inner edge) deletes the entry stamp and returns
      // the building to the dark mass at once, no residue.
      // Entry is the EXP-035 per-feature transition
      // (rimEnteredMap); a stamp from a previous loop makes
      // elapsed - enteredAt negative after the wrap, which
      // reads as settled, so a building still in the band
      // across the seam never re-flashes. Buildings without a
      // centroid are never in the band (withinBand is false)
      // and stay dark.
      // Truthful counting: a feature registers in rimLitSet
      // while it evaluates in the band; the tick clears the
      // set before every refresh, so the published count is
      // the number of distinct features on the rim in the
      // current tick.
      const rim = recipe.performance.rimBand;
      const dark = { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      const x = p?._x, y = p?._y;
      const inBand = rimCenterNow !== undefined && withinBand(rimCenterNow.lng, rimCenterNow.lat, x, y, rim.innerM, rim.outerM);
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(x) && finite(y) ? `c:${x},${y}` : null;
      if (!inBand) {
        if (key) rimEnteredMap.delete(key);
        return dark;
      }
      if (key) {
        rimLitSet.add(key);
        if (!rimEnteredMap.has(key)) rimEnteredMap.set(key, rimElapsedNow);
      }
      const enteredAt = key ? rimEnteredMap.get(key)! : rimElapsedNow;
      const sinceEntry = rimElapsedNow - enteredAt;
      if (sinceEntry >= 0 && sinceEntry <= rim.flashSec) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xdde3ff), emissiveIntensity: 1.8, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xffa64d), emissiveIntensity: 0.7, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.skyline) {
      // EXP-037: the skyline in the void. One rule — only
      // buildings above the height threshold glow, and the
      // threshold descends in steps over the loop. The stage tick
      // publishes skylineThresholdNow / skylineElapsedNow /
      // skylineIndexNow (stage.ts's skylinePhaseAt) and refresh()
      // re-evaluates this callback, exactly the EXP-031 drop
      // pattern; the per-feature decision is stage.ts's
      // skylineStateAt (shared with the tests): at/above the
      // current threshold a building is lit — flashing for
      // flashSec if this step admitted it (the EXP-028/031 flash
      // values), then settled to the EXP-029/033 porcelain lift
      // (0xbfc9d9 x 0.75, luminance ~0.59, just above the bloom
      // threshold — a cool ridge of light in one hue family with
      // the flash, not EXP-031's warm city-lights settle: against
      // a void, the porcelain IS the subject). Below the
      // threshold the building stays the near-black base mass
      // (0x141c2c) — the ghost body, deliberately NOT hidden
      // (show stays true): hiding would make the ridge float in
      // true nothing and read as objects popping into existence
      // (the EXP-021/029 disappearance lesson), while the mass —
      // read only by the night ambient floor against the
      // zero-tint ground (voidGround) — keeps the city's body as
      // a faint presence the ridge rises from. Buildings with no
      // measured height never light, at any step.
      // Truthful counting (EXP-029 pattern): a feature at/above
      // the threshold registers in skylineLitSet, keyed by gml id
      // when present, else by centroid; the tick clears the set
      // when the step index changes, before refresh.
      const sky = recipe.performance.skyline;
      const dark = { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      const state = skylineThresholdNow === undefined ? "dark" : skylineStateAt(p?.["bldg:measuredHeight"], sky.thresholds, skylineIndexNow, skylineElapsedNow, sky.flashSec);
      if (state === "dark") return dark;
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p?._x},${p?._y}` : null;
      if (key) skylineLitSet.add(key);
      if (state === "flash") {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xdde3ff), emissiveIntensity: 1.8, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xbfc9d9), emissiveIntensity: 0.75, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.volume) {
      // EXP-038: brightness is volume. One rule — a building's
      // emissive intensity is a continuous function of its real
      // size, and the loop reads that size two ways: by VOLUME
      // (roof-edge area x measured height, stage.ts's volumeOf)
      // and by HEIGHT alone, the same buildings re-ranked. The
      // stage tick publishes volumeWeightNow (stage.ts's
      // volumePhaseAt via stageFrame: 0 = pure volume reading,
      // 1 = pure height reading, crossfading at the cycle
      // boundaries) and refresh() re-evaluates this callback, the
      // EXP-030 looks pattern — the per-feature intensity lerps
      // between the two readings by that one weight. Both
      // readings share the mapping grammar (stage.ts's
      // brightnessForLog, linear in log10, anchored at each
      // measure's measured log-median), so the cycles differ
      // ONLY in the measure: the wide low giant by Nihonbashi
      // (roof 15,495 m2 x 60.9 m, volume rank 23 / height rank
      // 381) outshines the 209.5 m thin tower beside the station
      // under the volume reading (0.95 vs 0.90) and falls behind
      // it under the height reading (0.66 vs ~1.00) — the
      // inversion is the piece (measured anchors in EXP-038.md;
      // the session-2 compressed mapping keeps both readings
      // inside the unsaturated band, see the adjustment record).
      // One hue, the EXP-031/034 settled warm (0xffa64d):
      // brightness-as-energy reads warm, and it separates this
      // field from EXP-037's porcelain ridge on the same framing.
      // The population is FIXED: a building whose volume cannot
      // be computed (either record missing — the EXP-029/033
      // no-detail set, including the district's tallest tower at
      // 235.2 m, height without a roof record) is the dark mass
      // under BOTH readings, so the cycles never differ in who
      // exists, only in who leads.
      // Truthful counting (EXP-029 pattern): every evaluated
      // feature with a computable volume registers in
      // volumePopSet, keyed by gml id when present, else by
      // centroid; the caption publishes its size as the piece's
      // population.
      const vm = recipe.performance.volume;
      const dark = { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      const height = p?.["bldg:measuredHeight"];
      const vol = volumeOf(p?.["uro:BuildingDetailAttribute_uro:buildingRoofEdgeArea"], height);
      if (vol === null || volumeWeightNow === undefined) return dark;
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p?._x},${p?._y}` : null;
      if (key) volumePopSet.add(key);
      const byVolume = brightnessForLog(Math.log10(vol), vm.volRefLog, vm.refIntensity, vm.volSlope, vm.minIntensity, vm.capIntensity);
      const byHeight = brightnessForLog(Math.log10(height as number), vm.heightRefLog, vm.refIntensity, vm.heightSlope, vm.minIntensity, vm.capIntensity);
      const intensity = byVolume + (byHeight - byVolume) * volumeWeightNow;
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xffa64d), emissiveIntensity: intensity, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.volumeClasses) {
      // EXP-041: brightness is volume's CLASS. EXP-038's re-draw
      // under its recorded prescription — the continuous field
      // is replaced by structural steps. A building's emissive
      // intensity is ONLY the discrete level of its percentile
      // class under the reading in force (stage.ts's
      // volumeClassOf against the recipe's baked thresholds):
      // cycle 0 classes by real VOLUME (roof-edge area x
      // measured height, stage.ts's volumeOf), cycle 1 re-sorts
      // the SAME buildings by HEIGHT alone. The population is
      // FIXED, exactly EXP-038's: a building whose volume
      // cannot be computed (either record missing — the
      // EXP-029/033 no-detail set, including the district's
      // tallest tower at 235.2 m) has no class and is the dark
      // mass under BOTH readings. The encoding is three
      // structural channels (EXP-041.md): discrete emissive
      // levels at multiplicative spacing (the recipe's
      // intensities), the selective-bloom threshold crossed
      // only from the fourth class up (the crown classes are
      // ~1% of the population, so bloom marks rarity instead of
      // flooding the centre — the inverse of EXP-038's CHECK 1
      // saturation), and an albedo step for the top two classes
      // (the recipe's baseColors). Plus the temporal channel:
      // at each HARD re-sort, the buildings whose move is news
      // (stage.ts's volumeClassMoved — a jump of 2+ classes or
      // a crossing of the top class's boundary; 150 of 24,795
      // measured) flash for flashSec in the lab's standard
      // flash values, then settle into their new class. One
      // warm hue throughout (0xffa64d, EXP-038's).
      // Truthful counting (EXP-029 pattern): every evaluated
      // feature with a computable volume registers in
      // vclassPopSet and in BOTH readings' class sets, keyed by
      // gml id when present, else by centroid; the caption
      // publishes the active reading's per-class counts.
      const vq = recipe.performance.volumeClasses;
      const dark = { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      const height = p?.["bldg:measuredHeight"];
      const vol = volumeOf(p?.["uro:BuildingDetailAttribute_uro:buildingRoofEdgeArea"], height);
      if (vol === null || volumeClassCycleNow === undefined) return dark;
      const vClass = volumeClassOf(vol, vq.volThresholds);
      const hClass = volumeClassOf(height, vq.heightThresholds);
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p?._x},${p?._y}` : null;
      if (key) {
        vclassPopSet.add(key);
        volClassSets[vClass].add(key);
        heightClassSets[hClass].add(key);
      }
      if (volumeClassElapsedNow < vq.flashSec && volumeClassMoved(vClass, hClass, vq.volThresholds.length)) {
        return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xdde3ff), emissiveIntensity: 1.8, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      const active = volumeClassCycleNow === 0 ? vClass : hClass;
      return { color: new Color().setHex(vq.baseColors[active]), emissive: new Color().setHex(0xffa64d), emissiveIntensity: vq.intensities[active], metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.calendar) {
      // EXP-040: two colours only. One rule — the city's colours
      // are only the porcelain light and the dark mass; which
      // portrait the city takes, and on which days it goes dark,
      // is decided by Tokyo Skytree's REAL lighting calendar (the
      // baked month in src/lightingCalendar.ts — October 2026).
      // The stage tick publishes calendarKindNow (the day's kind,
      // looked up in the baked table from stage.ts's calendar
      // index) and refresh() re-evaluates this callback, exactly
      // the EXP-036 usage pattern; the per-feature decision is
      // stage.ts's calendarLit (shared with the tests): on a 粋
      // day every building lights; on a 雅 day only the real
      // >= towerThresholdM tower stratum lights (a building with
      // no measured height never enters the stratum); on a 幟 /
      // special day nothing lights. The lit value is THE one
      // porcelain of the lab — the EXP-029 survivor lift
      // (0xbfc9d9 x 0.75, sRGB luma ~0.59, just over the 0.55
      // bloom threshold), the same value EXP-033's FULL class and
      // EXP-037's settled ridge use — and the unlit value is the
      // dark base mass (0x141c2c, the EXP-031 value). There is no
      // flash and no third state: the day cut is the event, and
      // within a day the portrait is steady. The calendar's own
      // colours (pale blue / Edo purple / tachibana orange / the
      // specials' colours) NEVER appear as pixels — they exist
      // only as words in the caption (EXP-040.md, CHECK (i)).
      // Truthful counting (EXP-029 pattern): a lit feature
      // registers in calendarLitSet, keyed by gml id when
      // present, else by centroid; the tick clears the set when
      // the day index changes, before refresh.
      const cal = recipe.performance.calendar;
      const dark = { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      if (calendarKindNow === undefined || !calendarLit(calendarKindNow, p?.["bldg:measuredHeight"], cal.towerThresholdM)) return dark;
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p?._x},${p?._y}` : null;
      if (key) calendarLitSet.add(key);
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xbfc9d9), emissiveIntensity: 0.75, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.tochoCalendar) {
      // EXP-045: the Tocho calendar. One rule — 新宿の街は、
      // 都庁が色づく日にだけ塔の層が灯る. EXP-040's inverse: the
      // calendar's building stands INSIDE the field. The stage
      // tick publishes tochoKindNow (the day's kind, looked up
      // in the baked table src/tochoCalendar.ts — October 2025)
      // and refresh() re-evaluates this callback, exactly the
      // EXP-040 calendar pattern; the per-feature decision is
      // stage.ts's tochoLit (shared with the tests): on a
      // special day only the real >= towerThresholdM tower
      // stratum lights — including the anchor itself,
      // 東京都庁第一本庁舎 (gml:name'd in this tileset, recorded
      // height 226.0 m, the field's tallest), which enters the
      // stratum by its own record with no special case; a
      // building with no measured height never enters the
      // stratum. On a no-record day nothing lights: the diary
      // carries no dated programme, which is a statement about
      // the record, not about the real building's night
      // (EXP-045.md). The lit value is THE one porcelain of the
      // lab (the EXP-029 survivor lift, 0xbfc9d9 x 0.75), the
      // unlit value the dark base mass (0x141c2c) — structural
      // separation only; the programmes' real colours NEVER
      // appear as pixels, only as words in the caption. There
      // is no flash and no third state: the day cut is the
      // event, and within a day the portrait is steady.
      // Truthful counting (EXP-029 pattern): a lit feature
      // registers in tochoLitSet, keyed by gml id when present,
      // else by centroid; the tick clears the set when the day
      // index changes, before refresh.
      const tc = recipe.performance.tochoCalendar;
      const dark = { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      if (tochoKindNow === undefined || !tochoLit(tochoKindNow, p?.["bldg:measuredHeight"], tc.towerThresholdM)) return dark;
      const gmlId = p?.["gml:id"];
      const key = typeof gmlId === "string" && gmlId ? `g:${gmlId}` : finite(p?._x) && finite(p?._y) ? `c:${p?._x},${p?._y}` : null;
      if (key) tochoLitSet.add(key);
      return { color: new Color().setHex(0x141c2c), emissive: new Color().setHex(0xbfc9d9), emissiveIntensity: 0.75, metalness: 0, roughness: 1, opacity: 1, show: true };
    }
    if (recipe.performance?.looks) {
      // EXP-030: the looks cycle. One rule — the camera and the
      // instant are fixed; only the interpretation changes. This is
      // the EXP-003 material branch generalised over time: the stage
      // tick publishes lookIndexNow / lookBlendNow (pure functions of
      // elapsed, computed in stage.ts) and refresh() re-evaluates this
      // callback, exactly the EXP-022 water / EXP-027 band pattern.
      // The per-feature values interpolate between the two adjacent
      // MATERIALS entries — colour and emissive through the same
      // height-graded mix() the static material branch uses (each
      // material is first graded by the building's real height, then
      // the two graded results are crossfaded), emissiveIntensity /
      // metalness / roughness / opacity linearly. The base values are
      // the EXP-003 definitions; a recipe may declare per-look
      // adaptations (performance.looks.adapt — EXP-030 session 2:
      // tShift biases the COLOUR gradient, emissive /
      // emissiveIntensity replace the emissive gradient / intensity)
      // which are resolved per material BEFORE the crossfade, so
      // transitions interpolate between the adapted looks. MATERIALS
      // itself is never mutated, and looks recipes without adapt get
      // the verbatim EXP-003 values.
      const structural = recipe.performance.looks.structural;
      if (structural) {
        // EXP-047: structural looks. The interpretations are not
        // MATERIALS — each is a full per-feature style defined ONLY
        // by structure (opacity / emissive on-off / lightness /
        // stratum presence), in the flat grammar of the night
        // standard branches (no height gradient, metalness 0,
        // roughness 1). A look's stratum, when present, is resolved
        // PER FEATURE FIRST (real bldg:measuredHeight at/above the
        // threshold takes the stratum style; below it — and any
        // building with no measured height — takes base), and only
        // then are the two adjacent looks' resolved styles
        // crossfaded: colour and emissive through mix(),
        // emissiveIntensity and opacity linearly. So every numeric
        // property blends; what does NOT blend is the stratum
        // classification itself (the 100 m line is a per-look
        // decision, resolved before the fade — during a fade into
        // the tower look, a tower's style travels porcelain-ward
        // while a low building's travels only within the dark
        // family; the threshold never sweeps). No look hides a
        // building (show stays true throughout — disappearance is
        // not one of the axes; the EXP-021/029 lesson). The hues
        // are the lab's one night family: the porcelain emissive
        // 0xbfc9d9 and the blue-grey bases 0x141c2c / 0x5f7189 —
        // separation is carried by lightness, opacity and emissive
        // on-off, never by hue (EXP-047.md's axes table).
        const defA = structural[lookIndexNow % structural.length];
        const defB = structural[(lookIndexNow + 1) % structural.length];
        const height = p?.["bldg:measuredHeight"];
        const resolve = (def: typeof defA) => def.stratum && finite(height) && height >= def.stratum.thresholdM ? def.stratum.above : def.base;
        const sA = resolve(defA);
        const sB = resolve(defB);
        const blend = lookBlendNow;
        const lerp = (a: number, b: number) => a + (b - a) * blend;
        return {
          color: new Color().setHex(mix(sA.color, sB.color, blend)),
          emissive: new Color().setHex(mix(sA.emissive, sB.emissive, blend)),
          emissiveIntensity: lerp(sA.emissiveIntensity, sB.emissiveIntensity),
          metalness: 0,
          roughness: 1,
          opacity: lerp(sA.opacity, sB.opacity),
          show: true,
        };
      }
      const cycle = recipe.performance.looks.cycle ?? [];
      const keyA = cycle[lookIndexNow % cycle.length];
      const keyB = cycle[(lookIndexNow + 1) % cycle.length];
      const matA = MATERIALS[keyA];
      const matB = MATERIALS[keyB];
      const adaptA = recipe.performance.looks.adapt?.[keyA];
      const adaptB = recipe.performance.looks.adapt?.[keyB];
      const height = p?.["bldg:measuredHeight"];
      const t = finite(height) ? clamp(height / 240) : 0;
      const blend = lookBlendNow;
      const lerp = (a: number, b: number) => a + (b - a) * blend;
      const graded = (mat: typeof matA, adapt: typeof adaptA) => ({
        color: mix(...mat.color, clamp(t + (adapt?.tShift ?? 0))),
        emissive: mix(...(adapt?.emissive ?? mat.emissive), t),
        emissiveIntensity: adapt?.emissiveIntensity ?? mat.emissiveIntensity,
      });
      const gA = graded(matA, adaptA);
      const gB = graded(matB, adaptB);
      return {
        color: new Color().setHex(mix(gA.color, gB.color, blend)),
        emissive: new Color().setHex(mix(gA.emissive, gB.emissive, blend)),
        emissiveIntensity: lerp(gA.emissiveIntensity, gB.emissiveIntensity),
        metalness: lerp(matA.metalness, matB.metalness),
        roughness: lerp(matA.roughness, matB.roughness),
        opacity: lerp(matA.opacity, matB.opacity),
        show: true,
      };
    }
    if (recipe.performance?.water) {
      // EXP-022: one porcelain material for every building; a building whose
      // measured height is at or below the current water level reads as
      // submerged (dark blue-green, unlit). Ground elevation is not a tile
      // attribute, so the split is keyed on height vs level — the lowland
      // approximation recorded in EXP-022. Per-frame: waterLevel is updated
      // by the stage tick and refresh() re-evaluates this callback.
      const m = MATERIALS.porcelain;
      const height = p?.["bldg:measuredHeight"];
      const t = finite(height) ? clamp(height / 240) : 0;
      if (finite(height) && height <= waterLevel) {
        if (recipe.performance?.waterHide) {
          // EXP-023 round 3, fix 2 (diagnostic opt-in): hide the building
          // instead of flipping the WHOLE building to dark teal — the flip
          // also darkens the part still above water, and the round-3
          // coverage analysis showed that is what collapses the frame
          // mean at max water. The water plane covers the submerged part.
          return { color: new Color().setHex(0x2e4d4a), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: false };
        }
        return { color: new Color().setHex(0x2e4d4a), emissive: new Color().setHex(0x000000), emissiveIntensity: 0, metalness: 0, roughness: 1, opacity: 1, show: true };
      }
      return { color: new Color().setHex(mix(...m.color, t)), emissive: new Color().setHex(mix(...m.emissive, t)), emissiveIntensity: m.emissiveIntensity, metalness: m.metalness, roughness: m.roughness, opacity: m.opacity, show: true };
    }
    if (recipe.mode === "material" && recipe.material) {
      const m = MATERIALS[recipe.material];
      const height = p?.["bldg:measuredHeight"];
      const t = finite(height) ? clamp(height / 240) : 0;
      return { color: new Color().setHex(mix(...m.color, t)), emissive: new Color().setHex(mix(...m.emissive, t)), emissiveIntensity: m.emissiveIntensity, metalness: m.metalness, roughness: m.roughness, opacity: m.opacity, show: true };
    }
    return { color: new Color().setHex(0xffffff), emissive: new Color().setHex(recipe.mode === "lift" ? 0xffffff : 0), emissiveIntensity: recipe.mode === "lift" ? 0.15 : 0, opacity: 1, show: recipe.mode !== "growth" || threshold(p) <= progress };
  };
  const refresh = () => {
    for (const [id, ev] of evaluators) {
      try { ev.evaluate(style); } catch (error) { evaluators.delete(id); console.warn("Discarding evaluator", error); }
    }
    view.forceUpdate();
  };
  // EXP-026 shadowtest=depthfix: the runtime patch. The SDK exposes
  // no application-side handle to a tile's depth material, so the
  // patch walks the view's scene groups (view._scenes — the same
  // internal surface the D1 readback reads defensively) and forces
  // depthWrite: true onto every mesh's customDepthMaterial. Patched
  // materials are counted in a Set (a material shared by many meshes
  // counts once) and published as shadowPatched; finding none at all
  // (patched 0) is itself a reportable result. Re-applied on an
  // interval because tiles stream in after the layer is created.
  const shadowPatchedMaterials = new Set<any>();
  const patchShadowDepthMaterials = () => {
    if (shadowTest !== "depthfix") return;
    try {
      const scenes = (view as any)._scenes as Record<string, any> | undefined;
      if (!scenes) return;
      for (const root of Object.values(scenes)) {
        if (!root || typeof root.traverse !== "function") continue;
        root.traverse((obj: any) => {
          const dm = obj?.customDepthMaterial;
          if (dm && dm.depthWrite !== true) { dm.depthWrite = true; shadowPatchedMaterials.add(dm); }
        });
      }
      (stageState as any).shadowPatched = shadowPatchedMaterials.size;
    } catch (error) { /* diagnostic only; never break the stage */ }
  };
  // EXP-039 opt-in: a volumeRidge performance draws NO buildings
  // at all — the aggregated prism field replaces the city in the
  // void (EXP-039.md: 建物そのものは描かない). Its tileset list is
  // empty, so no 3D Tiles layers, sources or evaluators are ever
  // created for it. EXP-044's storeysRidge is the same opt-in for
  // the second quantity, and EXP-050's storeysMap for the same
  // quantity's flat channel. EXP-051's usageRidge is the same
  // opt-in again for the usage-split field, and EXP-052's
  // radiusRidge for the radius-gated field, and EXP-058's
  // calendarRidge for the calendar-driven field, and EXP-059's
  // lensRidge for the two-centre lens field. EXP-066's
  // skytreeBand is the same opt-in for the Sumida field (whose
  // place carries no tilesets in any case — the point tower
  // over the photo ground is the whole picture). Every other
  // recipe iterates place.tilesets exactly as before.
  for (const url of recipe.performance?.skytreeBand ? [] : recipe.performance?.lensRidge ? [] : recipe.performance?.calendarRidge ? [] : recipe.performance?.radiusRidge ? [] : recipe.performance?.usageRidge ? [] : recipe.performance?.storeysMap ? [] : recipe.performance?.storeysRidge ? [] : recipe.performance?.volumeRidge ? [] : place.tilesets) {
    const source = view.addSource({ type: "3d-tiles", url } as any);
    // Keep the tile object visible: per-feature show controls growth in the batch texture.
    // Metalness/roughness are uniform model properties in Navara 0.2.1.
    const layer = view.addLayer({ type: "3d-tiles", source, model: {
      color: new Color().setHex(0xffffff),
      effectIds: ["ccl-bloom"],
      metalness: recipe.mode === "material" && recipe.material ? MATERIALS[recipe.material].metalness : 0,
      roughness: recipe.mode === "material" && recipe.material ? MATERIALS[recipe.material].roughness : 1,
      ...(recipe.mode === "material" && recipe.material && MATERIALS[recipe.material].opacity < 1 ? { transparent: true } : {}),
      // EXP-030 opt-in: a looks performance crossfades through
      // materials with opacity < 1 (ice 0.82, crystal 0.95), so its
      // layers need the same transparent treatment the EXP-003
      // translucent materials get above. Only looks recipes set this.
      ...(recipe.performance?.looks ? { transparent: true } : {}),
      // EXP-033 opt-in: a record performance renders its PARTIAL
      // class at per-feature opacity 0.4, so its layers need the
      // same transparent treatment. Only record recipes set this.
      ...(recipe.performance?.record ? { transparent: true } : {}),
      // EXP-026 opt-in: pure shadow casters. castShadow turns on the tile
      // meshes' shadow casting (the SDK applies the layer model's
      // castShadow to every tile mesh; CCL never set it, so buildings
      // cast nothing today). opacity 0 + transparent removes the colour
      // pass. depthWrite is TRUE (EXP-065): EXP-026 originally shipped
      // false here, reasoning that it would keep the invisible volumes
      // from occluding the ground they shadow — but the layer's initial
      // depthWrite is applied before ModelMesh.initDepthMaterial clones
      // the colour material, so false was inherited by every tile's
      // shadow depth material and no shadow depth was ever written
      // (EXP-026.md, 2026-12-03 addendum: static proof + the 5-condition
      // real-Chrome test, in which depthWrite: true restored full
      // shadows over a normally readable photo ground). The feared
      // occlusion does not occur in this composition: the terrain
      // renders in the opaque pass before the transparent casters, so
      // the invisible volumes never hide the ground behind them.
      // The props come from stage.ts's shadowModelProps law: with no
      // ?shadowtest flag the payload is the production object above;
      // the diagnostic conditions vary it (base keeps the pre-fix
      // depthWrite: false payload as the historical baseline). See
      // EXP-026.md's 2026-12-03 addendum and EXP-065.md.
      ...(recipe.performance?.shadowOnly ? shadowModelProps(shadowTest) : {}),
    } } as any);
    const applyFeature = ({ featureSetId, evaluator }: any) => { evaluators.set(featureSetId, evaluator); evaluator.evaluate(style); };
    layer.on("featureCreated", applyFeature);
    layer.on("featureUpdated", applyFeature);
    try { layer.on("featureRemoved", ({ featureSetId }: any) => { evaluators.delete(featureSetId); }); }
    catch (error) { console.warn("featureRemoved unavailable", error); }
  }
  if (shadowTest === "depthfix") {
    // Once now (any tiles already set up), then every 500 ms so tiles
    // streaming in later get patched too.
    patchShadowDepthMaterials();
    setInterval(patchShadowDepthMaterials, 500);
  }
  if (stage && recipe.performance?.water) {
    // EXP-022: ONE translucent water plane centred on the recipe target; its
    // height is driven per frame by the stage tick (addMesh shape proven in
    // the sibling UNDERWATER prototype).
    try {
      waterPlane = view.addMesh({
        geodetic: { lng: camera.lng, lat: camera.lat, height: WATER_GROUND_DATUM, heightReference: "ellipsoid" },
        rotation: { x: -Math.PI / 2, y: 0, z: 0 },
        plane: { width: 9000, height: 9000, color: new Color().setHex(0x14424f), transparent: true, opacity: 0.55, castShadow: false, receiveShadow: false },
      } as any);
      waterPlaneLevel = 0;
    } catch (error) { console.warn("water plane unavailable", error); }
  }
  if (stage && recipe.performance?.spikeMesh) {
    // EXP-039 SPIKE (throwaway, not the piece): register the custom
    // MeshDesc from src/spikeMesh.ts and add ONE prism at the recipe
    // target, terrain-referenced. Its geometry is computed at runtime
    // from the recipe's real volume value. This is the first custom
    // mesh descriptor CCL has ever added — the mechanism class behind
    // humo's pieces (registerMesh + addMesh), proven here in
    // miniature. Verdict and limits: EXP-039.md.
    try {
      view.registerMesh("spikePrism", SpikePrismDesc as any);
      view.addMesh({
        geodetic: { lng: camera.lng, lat: camera.lat, height: 0, heightReference: "terrain" },
        spikePrism: { volume: recipe.performance.spikeMesh.volume, radius: recipe.performance.spikeMesh.radius },
      } as any);
    } catch (error) { console.warn("spike prism unavailable", error); }
  }
  if (stage && recipe.performance?.volumeRidge) {
    // EXP-039: the piece. Register the VolumeRidgeDesc (the
    // spike's mechanism, grown up: MeshDescWithSelectiveEffect +
    // a merged H3-cell prism field whose heights are the cells'
    // real volume sums) and add it at the recipe target,
    // terrain-referenced, riding the existing ccl-bloom effect.
    // The geometry comes from src/volumeCells.ts (the offline
    // aggregation); the stage tick drives the flip through
    // handle.ref.setExtrude(). try/catch in the spike's form.
    try {
      view.registerMesh("volumeRidge", VolumeRidgeDesc as any);
      ridgeMesh = view.addMesh({
        geodetic: { lng: camera.lng, lat: camera.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        volumeRidge: {},
      } as any);
    } catch (error) { console.warn("volume ridge unavailable", error); }
  }
  if (stage && recipe.performance?.breathMesh) {
    // EXP-074: the piece. Register the BreathMeshDesc (EXP-039's
    // desc subclassed on the hooks: the same merged prism field,
    // its own two-height shaders, fed by src/breathCells.ts)
    // and add it at the recipe target, terrain-referenced,
    // riding the same ccl-bloom effect. The tilesets ARE loaded
    // for this recipe (breathMesh is absent from the tileset
    // skip list above): the pillars stand in the real fabric.
    // The recipe's class thresholds/shades go to the desc as
    // config (the recipe is the single source). The stage tick
    // drives the breath through handle.ref.setBreath().
    try {
      view.registerMesh("breathMesh", BreathMeshDesc as any);
      breathMesh = view.addMesh({
        geodetic: { lng: camera.lng, lat: camera.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        breathMesh: { thresholds: recipe.performance.breathMesh.thresholds, shades: recipe.performance.breathMesh.shades },
      } as any);
    } catch (error) { console.warn("breath mesh unavailable", error); }
  }
  if (stage && recipe.performance?.yamanoteLine) {
    // EXP-072: the piece. Register the YamanoteLineDesc (the
    // ribbon over the baked OSM centrelines, src/yamanoteLine.ts)
    // and add it at the dataset's own anchor — the loop centroid
    // (RAIL_META), NOT the camera target: the geometry's ENU
    // offsets are relative to that anchor, so the line lands on
    // the real track wherever the camera goes. Terrain-
    // referenced at height 0 (the ribbon's float is the
    // recipe's heightM inside the geometry). The tilesets ARE
    // loaded for this recipe (yamanoteLine is absent from the
    // tileset-skip chain): the line threads the real fabric.
    // The stage tick drives the pulses through
    // handle.ref.setPulse().
    try {
      view.registerMesh("yamanoteLine", YamanoteLineDesc as any);
      lineMesh = view.addMesh({
        geodetic: { lng: RAIL_META.anchorLng, lat: RAIL_META.anchorLat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        yamanoteLine: { heightM: recipe.performance.yamanoteLine.heightM, widthM: recipe.performance.yamanoteLine.widthM, spacingM: recipe.performance.yamanoteLine.spacingM, sigmaM: recipe.performance.yamanoteLine.sigmaM, base: recipe.performance.yamanoteLine.base, pulse: recipe.performance.yamanoteLine.pulse, chuo: recipe.performance.yamanoteLine.chuo },
      } as any);
    } catch (error) { console.warn("yamanote line unavailable", error); }
  }
  if (stage && recipe.performance?.bendRoutes) {
    // EXP-077: the piece. Register the BendRoutesDesc (the 11
    // hero routes + their derived ghosts, src/bendRoutes.ts)
    // and add it at the dataset's own anchor — Tokyo Station,
    // the routes' shared endpoint (BEND_META), NOT the camera
    // target: the geometry's ENU offsets are relative to that
    // anchor, so every route lands on its real streets wherever
    // the camera goes. Terrain-referenced at height 0 (the
    // ribbons' float is the recipe's heightM inside the
    // geometry). The tilesets ARE loaded for this recipe
    // (bendRoutes is absent from the tileset-skip chain): the
    // routes thread the real fabric. The stage tick drives the
    // group emphasis through handle.ref.setEmphasis().
    try {
      view.registerMesh("bendRoutes", BendRoutesDesc as any);
      bendMesh = view.addMesh({
        geodetic: { lng: BEND_META.anchorLng, lat: BEND_META.anchorLat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        bendRoutes: { heightM: recipe.performance.bendRoutes.heightM, widthM: recipe.performance.bendRoutes.widthM, routeBase: recipe.performance.bendRoutes.routeBase, ghostBase: recipe.performance.bendRoutes.ghostBase, taperM: recipe.performance.bendRoutes.taperM, tint: recipe.performance.bendRoutes.tint },
      } as any);
    } catch (error) { console.warn("bend routes unavailable", error); }
  }
  if (stage && recipe.performance?.pocketRoutes) {
    // EXP-081: the piece. Register the PocketRoutesDesc (the 12
    // hero pocket routes + their derived ghosts,
    // src/pocketRoutes.ts) and add it at the dataset's own
    // anchor — the EXP-080 gate's field centre (POCKET_META),
    // NOT the camera target: the geometry's ENU offsets are
    // relative to that anchor, so every route lands on its real
    // streets wherever the camera goes. Terrain-referenced at
    // height 0 (the ribbons' float is the recipe's heightM
    // inside the geometry). The tilesets ARE loaded for this
    // recipe (pocketRoutes is absent from the tileset-skip
    // chain): where the stage has fabric, the routes thread it.
    // The stage tick drives the group emphasis through
    // handle.ref.setEmphasis().
    try {
      view.registerMesh("pocketRoutes", PocketRoutesDesc as any);
      pocketMesh = view.addMesh({
        geodetic: { lng: POCKET_META.anchorLng, lat: POCKET_META.anchorLat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        pocketRoutes: { heightM: recipe.performance.pocketRoutes.heightM, widthM: recipe.performance.pocketRoutes.widthM, routeBase: recipe.performance.pocketRoutes.routeBase, ghostBase: recipe.performance.pocketRoutes.ghostBase, taperM: recipe.performance.pocketRoutes.taperM, stationBase: recipe.performance.pocketRoutes.stationBase, tint: recipe.performance.pocketRoutes.tint },
      } as any);
    } catch (error) { console.warn("pocket routes unavailable", error); }
  }
  if (stage && recipe.performance?.flightRoutes) {
    // EXP-085: the piece. Register the FlightRoutesDesc (the
    // four baked destination routes, src/flightRoutes.ts) and
    // add it at the dataset's own anchor — Tokyo Station, every
    // route's start (FLIGHT_META), NOT the camera target: the
    // geometry's ENU offsets are relative to that anchor, so
    // every route lands on its real streets wherever the camera
    // goes. Terrain-referenced at height 0 (each ribbon's flight
    // profile is the dataset's hs inside the geometry). The
    // tilesets ARE loaded for this recipe (flightRoutes is
    // absent from the tileset-skip chain): the routes thread
    // the real fabric, and the flight streams the real PLATEAU
    // buildings below. The stage tick drives the selection
    // through handle.ref.setFlight().
    try {
      view.registerMesh("flightRoutes", FlightRoutesDesc as any);
      flightMesh = view.addMesh({
        geodetic: { lng: FLIGHT_META.anchorLng, lat: FLIGHT_META.anchorLat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        flightRoutes: { widthM: recipe.performance.flightRoutes.widthM, menuBase: recipe.performance.flightRoutes.menuBase, dimBase: recipe.performance.flightRoutes.dimBase, pathBase: recipe.performance.flightRoutes.pathBase, tint: recipe.performance.flightRoutes.tint },
      } as any);
    } catch (error) { console.warn("flight routes unavailable", error); }
  }
  if (stage && recipe.performance?.raceRoutes) {
    // EXP-086: the piece. Register the RaceRoutesDesc (the
    // three baked pairs, src/raceRoutes.ts) and add it at the
    // dataset's own anchor — the six routes' bbox centre
    // (RACE_META), NOT the camera target: the geometry's ENU
    // offsets are relative to that anchor, so every route lands
    // on its real streets wherever the camera goes.
    // Terrain-referenced at height 0 (each pair's plane is the
    // dataset's planeM inside the geometry). The tilesets ARE
    // loaded for this recipe (raceRoutes is absent from the
    // tileset-skip chain): the Shinjuku pair races through the
    // real fabric; the other two pairs run over the photo
    // basemap where the stage has no tileset (recorded in
    // EXP-086.md). The stage tick drives the selection through
    // handle.ref.setRace().
    try {
      view.registerMesh("raceRoutes", RaceRoutesDesc as any);
      raceMesh = view.addMesh({
        geodetic: { lng: RACE_META.anchorLng, lat: RACE_META.anchorLat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        raceRoutes: { widthM: recipe.performance.raceRoutes.widthM, menuBase: recipe.performance.raceRoutes.menuBase, dimBase: recipe.performance.raceRoutes.dimBase, pathBase: recipe.performance.raceRoutes.pathBase, walkTint: recipe.performance.raceRoutes.walkTint, carTint: recipe.performance.raceRoutes.carTint },
      } as any);
    } catch (error) { console.warn("race routes unavailable", error); }
  }
  if (stage && recipe.performance?.layerPeel) {
    // EXP-091: anchor the baked land-use map at its own origin.
    // The tilesets remain drawn above it; setPeel drives the fade.
    try {
      view.registerMesh("peelLayers", PeelLayersDesc as any);
      peelMesh = view.addMesh({
        geodetic: { lng: PEEL_META.anchor.lng, lat: PEEL_META.anchor.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        peelLayers: { heightM: recipe.performance.layerPeel.heightM, tints: recipe.performance.layerPeel.tints },
      } as any);
    } catch (error) { console.warn("peel layers unavailable", error); }
  }
  if (stage && recipe.performance?.priceEvolution) {
    try {
      view.registerMesh("priceColumns", PriceColumnsDesc as any);
      priceMesh = view.addMesh({
        geodetic: { lng: PRICE_META.anchor.lng, lat: PRICE_META.anchor.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        priceColumns: { columnM: recipe.performance.priceEvolution.columnM },
      } as any);
    } catch (error) { console.warn("price columns unavailable", error); }
  }
  if (stage && recipe.performance?.farRoute) {
    // EXP-088: the piece. Register the FarRouteDesc (the one
    // baked flagship drive route + its ghost, src/farRoute.ts)
    // and add it at the dataset's own anchor — Tokyo Station
    // (FAR_META), NOT the camera target: the geometry's ENU
    // offsets are relative to that anchor, so the route lands
    // on its real roads wherever the camera goes.
    // Terrain-referenced at height 0 (each strip's staging
    // profile is the dataset's hs inside the geometry). The
    // tilesets ARE loaded for this recipe (farRoute is absent
    // from the tileset-skip chain): the departure runs over
    // the real PLATEAU fabric before the route leaves the
    // tileset wards for the photo basemap. The stage tick
    // drives the drawing through handle.ref.setDraw().
    try {
      view.registerMesh("farRoute", FarRouteDesc as any);
      farMesh = view.addMesh({
        geodetic: { lng: FAR_META.anchorLng, lat: FAR_META.anchorLat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        farRoute: { widthM: recipe.performance.farRoute.widthM, ghostWidthM: recipe.performance.farRoute.ghostWidthM, ghostBase: recipe.performance.farRoute.ghostBase, startDiscM: recipe.performance.farRoute.startDiscM, destDiscM: recipe.performance.farRoute.destDiscM, tint: recipe.performance.farRoute.tint, ghostTint: recipe.performance.farRoute.ghostTint },
      } as any);
    } catch (error) { console.warn("far route unavailable", error); }
  }
  if (stage && recipe.performance?.editSparks) {
    // EXP-073: the piece. Register the EditSparksDesc (the
    // year's human edits as decaying sparks, src/editSparks.ts)
    // and add it at the dataset's own anchor — the field centre
    // (EDIT_SPARK_META), NOT the camera target: the geometry's
    // ENU offsets are relative to that anchor, so every spark
    // lands on its edit's real position wherever the camera
    // goes. Terrain-referenced at height 0 (the spark layer's
    // float is the recipe's heightM inside the geometry). The
    // tilesets ARE loaded for this recipe (editSparks is absent
    // from the tileset-skip chain): the sparks flash over the
    // real fabric. The stage tick drives the replay through
    // handle.ref.setTime().
    try {
      view.registerMesh("editSparks", EditSparksDesc as any);
      sparkMesh = view.addMesh({
        geodetic: { lng: EDIT_SPARK_META.anchorLng, lat: EDIT_SPARK_META.anchorLat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        editSparks: { heightM: recipe.performance.editSparks.heightM, sizeM: recipe.performance.editSparks.sizeM, tauSec: recipe.performance.editSparks.tauSec, peak: recipe.performance.editSparks.peak, tint: recipe.performance.editSparks.tint },
      } as any);
    } catch (error) { console.warn("edit sparks unavailable", error); }
  }
  if (stage && recipe.performance?.storeysRidge) {
    // EXP-044: the second quantity. Register the StoreysRidgeDesc
    // (EXP-039's desc subclassed on the single ridgeCells() hook —
    // the same merged prism field, shaders and flip, fed by
    // src/storeysCells.ts) and add it at the recipe target,
    // terrain-referenced, riding the same ccl-bloom effect. The
    // stage tick drives the flip through handle.ref.setExtrude().
    try {
      view.registerMesh("storeysRidge", StoreysRidgeDesc as any);
      storeysMesh = view.addMesh({
        geodetic: { lng: camera.lng, lat: camera.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        storeysRidge: {},
      } as any);
    } catch (error) { console.warn("storeys ridge unavailable", error); }
  }
  if (stage && recipe.performance?.storeysMap) {
    // EXP-050: the flat channel. Register the StoreysMapDesc
    // (EXP-039's desc subclassed on the EXP-050 hooks — the same
    // merged cell field, its own flat shaders, fed by
    // src/storeysCells.ts) and add it at the recipe target,
    // terrain-referenced, riding the same ccl-bloom effect. The
    // recipe's class thresholds/shades go to the desc as config
    // (the recipe is the single source: the caption table below
    // is computed from the same values). The stage tick drives
    // the assembly through handle.ref.setReveal().
    // EXP-055: the field extension — when the recipe's
    // storeysMap.field is "shinjuku", the SAME registration
    // carries ShinjukuStoreysMapDesc (EXP-050's desc with only
    // the cell source overridden) and the caption table + the
    // caption's counts come from the Shinjuku aggregation. The
    // mesh name, the config key and the tick are untouched, so
    // EXP-050's path below is byte-identical in behaviour.
    // EXP-056: the quantity extension — when field is
    // "tallest", the SAME registration carries TallestMapDesc
    // and the caption table + counts come from the max-height
    // aggregation (TALLEST_CELLS / TALLEST_META, kept in their
    // own state because a max publishes counts and a named
    // maximum, never a sum). The else path below is EXP-050/
    // 055's, unchanged.
    // EXP-062: the field-and-quantity extension — when field
    // is "shinjuku-tallest", the SAME registration carries
    // ShinjukuTallestMapDesc and the caption table + counts
    // come from the Shinjuku max-height aggregation
    // (SHINJUKU_TALLEST_CELLS / SHINJUKU_TALLEST_META), held in
    // the same tallest state. The other paths are unchanged.
    try {
      const smCfg = recipe.performance.storeysMap;
      const smTallest = smCfg.field === "tallest";
      const smShinjukuTallest = smCfg.field === "shinjuku-tallest";
      const smShinjuku = smCfg.field === "shinjuku";
      const smCells = smShinjuku ? SHINJUKU_STOREYS_CELLS : STOREYS_CELLS;
      storeysMapMeta = smShinjuku ? SHINJUKU_STOREYS_META : STOREYS_RIDGE_META;
      if (smShinjukuTallest) view.registerMesh("storeysMap", ShinjukuTallestMapDesc as any);
      else if (smTallest) view.registerMesh("storeysMap", TallestMapDesc as any);
      else if (smShinjuku) view.registerMesh("storeysMap", ShinjukuStoreysMapDesc as any);
      else view.registerMesh("storeysMap", StoreysMapDesc as any);
      storeysMapMesh = view.addMesh({
        geodetic: { lng: camera.lng, lat: camera.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        storeysMap: { thresholds: recipe.performance.storeysMap.thresholds, shades: recipe.performance.storeysMap.shades, flashSec: recipe.performance.storeysMap.flashSec },
      } as any);
      if (smShinjukuTallest) {
        tallestMapMeta = SHINJUKU_TALLEST_META;
        tallestMapTable = [];
        for (let step = 1; step <= smCfg.classCount; step++) {
          const entering = smCfg.classCount - step;
          let cumCells = 0;
          for (const cell of SHINJUKU_TALLEST_CELLS) {
            if (cell.dark === 1) continue;
            if (storeysClassOf(cell.m, smCfg.thresholds) >= entering) cumCells++;
          }
          tallestMapTable.push({ minHeight: entering === 0 ? 0 : smCfg.thresholds[entering - 1], cumCells });
        }
      } else if (smTallest) {
        tallestMapMeta = TALLEST_META;
        tallestMapTable = [];
        for (let step = 1; step <= smCfg.classCount; step++) {
          const entering = smCfg.classCount - step;
          let cumCells = 0;
          for (const cell of TALLEST_CELLS) {
            if (cell.dark === 1) continue;
            if (storeysClassOf(cell.m, smCfg.thresholds) >= entering) cumCells++;
          }
          tallestMapTable.push({ minHeight: entering === 0 ? 0 : smCfg.thresholds[entering - 1], cumCells });
        }
      } else {
        storeysMapTable = [];
        for (let step = 1; step <= smCfg.classCount; step++) {
          const entering = smCfg.classCount - step;
          let cumCells = 0;
          let cumStoreys = 0;
          for (const cell of smCells) {
            if (cell.dark === 1) continue;
            if (storeysClassOf(cell.s, smCfg.thresholds) >= entering) { cumCells++; cumStoreys += cell.s; }
          }
          storeysMapTable.push({ minStoreys: entering === 0 ? 0 : smCfg.thresholds[entering - 1], cumCells, cumStoreys });
        }
      }
    } catch (error) { console.warn("storeys map unavailable", error); }
  }
  if (stage && recipe.performance?.townMap) {
    // EXP-075: the town map. Register the TownMapDesc (the flat
    // class map on the field's REAL 町丁目 polygons, fed by
    // src/townAreas.ts — the EXP-075 gate census) and add it at
    // the recipe target, terrain-referenced, riding the same
    // ccl-bloom effect. The tilesets ARE loaded for this recipe
    // (townMap is absent from the tileset skip list above): the
    // towns lie under their own real buildings. The recipe's
    // class thresholds/shades go to the desc as config (the
    // recipe is the single source: the caption table below is
    // computed from the same values). The stage tick drives the
    // assembly through handle.ref.setReveal().
    try {
      const tmCfg = recipe.performance.townMap;
      view.registerMesh("townMap", TownMapDesc as any);
      townMapMesh = view.addMesh({
        geodetic: { lng: camera.lng, lat: camera.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        townMap: { thresholds: tmCfg.thresholds, shades: tmCfg.shades, flashSec: tmCfg.flashSec },
      } as any);
      townMapTable = [];
      for (let step = 1; step <= tmCfg.classCount; step++) {
        const entering = tmCfg.classCount - step;
        let cumAreas = 0;
        let cumVol = 0;
        let cumPop = 0;
        for (const area of TOWN_AREAS) {
          if (area.dark === 1) continue;
          if (townClassOf(area.pop, area.vpr, tmCfg.thresholds) >= entering) { cumAreas++; cumVol += area.vol; cumPop += area.pop; }
        }
        townMapTable.push({ cumAreas, cumVol, cumPop });
      }
    } catch (error) { console.warn("town map unavailable", error); }
  }
  if (stage && recipe.performance?.townRelief) {
    // EXP-078: the town relief — EXP-075's re-draw. Register the
    // TownReliefDesc (the same real-町丁目 polygons, each town a
    // mesa at its class's relief height, fed by src/townAreas.ts)
    // and add it at the recipe target, terrain-referenced, riding
    // the same ccl-bloom effect. The tilesets ARE loaded for this
    // recipe (townRelief is absent from the tileset skip list
    // above): the buildings keep their true bases and pierce
    // their mesas. The recipe's thresholds/shades/heights go to
    // the desc as config (the recipe is the single source: the
    // caption table below is computed from the same values). The
    // stage tick drives the assembly through handle.ref.setReveal().
    try {
      const trCfg = recipe.performance.townRelief;
      view.registerMesh("townRelief", TownReliefDesc as any);
      townReliefMesh = view.addMesh({
        geodetic: { lng: camera.lng, lat: camera.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        townRelief: { thresholds: trCfg.thresholds, shades: trCfg.shades, heights: trCfg.heights, flashSec: trCfg.flashSec },
      } as any);
      townReliefTable = [];
      for (let step = 1; step <= trCfg.classCount; step++) {
        const entering = trCfg.classCount - step;
        let cumAreas = 0;
        let cumVol = 0;
        let cumPop = 0;
        for (const area of TOWN_AREAS) {
          if (area.dark === 1) continue;
          if (townClassOf(area.pop, area.vpr, trCfg.thresholds) >= entering) { cumAreas++; cumVol += area.vol; cumPop += area.pop; }
        }
        townReliefTable.push({ cumAreas, cumVol, cumPop });
      }
    } catch (error) { console.warn("town relief unavailable", error); }
  }
  if (stage && recipe.performance?.usageRidge) {
    // EXP-051: the usage ridge. Register the UsageRidgeDesc
    // (EXP-039's desc subclassed on the EXP-050 hooks plus its
    // own per-usage attributes — the same merged prism field,
    // fed by src/usageCells.ts: each cell's volume split by
    // usage) and add it at the recipe target, terrain-
    // referenced, riding the same ccl-bloom effect. The stage
    // tick drives it through handle.ref.setUsage() +
    // setExtrude() from stage.ts's usageRidgeAt.
    try {
      view.registerMesh("usageRidge", UsageRidgeDesc as any);
      usageRidgeMesh = view.addMesh({
        geodetic: { lng: camera.lng, lat: camera.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        usageRidge: {},
      } as any);
    } catch (error) { console.warn("usage ridge unavailable", error); }
  }
  if (stage && recipe.performance?.radiusRidge) {
    // EXP-052: the radius-gated ridge. Register the
    // RadiusRidgeDesc (EXP-039's desc subclassed: the same
    // merged prism field, plus a per-cell radius gate in the
    // vertex shader) and add it terrain-referenced, riding
    // the same ccl-bloom effect. PLACEMENT: at the PLACE
    // target (Tokyo Station — the aggregation anchor the
    // baked cell coordinates are relative to), named
    // explicitly here as for every ridge recipe; since
    // session 2 the recipe's effective camera IS the anchor
    // (EXP-039's wide), so the two coincide again — it is
    // the GATE ROUTE that travels elsewhere, and its centre
    // reaches the mesh only as the converted rrCenter. The
    // stage tick drives it through handle.ref.setGateCenter()
    // + setExtrude(1) from stage.ts's published rrCenter —
    // there is no flip clock.
    try {
      view.registerMesh("radiusRidge", RadiusRidgeDesc as any);
      radiusRidgeMesh = view.addMesh({
        geodetic: { lng: place.camera.lng, lat: place.camera.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        radiusRidge: { radiusM: recipe.performance.radiusRidge.radiusM, bandM: recipe.performance.radiusRidge.bandM },
      } as any);
    } catch (error) { console.warn("radius ridge unavailable", error); }
  }
  if (stage && recipe.performance?.lensRidge) {
    // EXP-059: the lens ridge. Register the LensRidgeDesc
    // (EXP-052's RadiusRidgeDesc subclassed: the same merged
    // prism field and per-cell centres, plus a SECOND gate
    // centre in the vertex shader — the gate factor is the
    // minimum of the two walkers' factors) and add it at the
    // PLACE target (the aggregation anchor, as for EXP-052),
    // terrain-referenced, riding the same ccl-bloom effect.
    // The stage tick drives it through
    // handle.ref.setGateCenters() + setExtrude(1) from
    // stage.ts's published lensCenters — there is no flip
    // clock; the lens alone decides.
    try {
      view.registerMesh("lensRidge", LensRidgeDesc as any);
      lensRidgeMesh = view.addMesh({
        geodetic: { lng: place.camera.lng, lat: place.camera.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        lensRidge: { radiusM: recipe.performance.lensRidge.radiusM, bandM: recipe.performance.lensRidge.bandM },
      } as any);
    } catch (error) { console.warn("lens ridge unavailable", error); }
  }
  if (stage && recipe.performance?.calendarRidge) {
    // EXP-058: the calendar ridge. Register the
    // CalendarRidgeDesc (EXP-039's desc subclassed: the same
    // merged prism field, plus a per-class extrusion factor
    // in the vertex shader) and add it at the recipe target
    // (the aggregation anchor, as for every ridge recipe),
    // terrain-referenced, riding the same ccl-bloom effect.
    // The recipe's class thresholds go to the desc as config
    // (the recipe is the single source: the caption table
    // below is computed from the same values). The stage tick
    // drives it through handle.ref.setClassFactors() +
    // setExtrude(1). The caption's per-kind standing counts
    // are computed here, once, from the aggregation itself:
    // a cell stands on a 粋 day iff it is not coverage-dark;
    // on a 雅 day iff it is not coverage-dark AND its volume
    // class (stage.ts's volumeClassOf on the recipe's
    // thresholds) is the top class. The month's day-type
    // counts come from the baked table itself.
    try {
      view.registerMesh("calendarRidge", CalendarRidgeDesc as any);
      calendarRidgeMesh = view.addMesh({
        geodetic: { lng: camera.lng, lat: camera.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        calendarRidge: { thresholds: recipe.performance.calendarRidge.volThresholds },
      } as any);
      const crThresholds = recipe.performance.calendarRidge.volThresholds;
      const topClass058 = crThresholds.length;
      calendarRidgeStand = { iki: { cells: 0, volume: 0 }, miyabi: { cells: 0, volume: 0 } };
      for (const cell of VOLUME_CELLS) {
        if (cell.dark === 1) continue;
        calendarRidgeStand.iki.cells++;
        calendarRidgeStand.iki.volume += cell.v;
        if (volumeClassOf(cell.v, crThresholds) === topClass058) {
          calendarRidgeStand.miyabi.cells++;
          calendarRidgeStand.miyabi.volume += cell.v;
        }
      }
      calendarRidgeCounts = { iki: 0, miyabi: 0, nobori: 0, special: 0 };
      for (const day of LIGHTING_CALENDAR_2026_10) {
        if (day.kind === "iki") calendarRidgeCounts.iki++;
        else if (day.kind === "miyabi") calendarRidgeCounts.miyabi++;
        else if (day.name === "幟") calendarRidgeCounts.nobori++;
        else calendarRidgeCounts.special++;
      }
    } catch (error) { console.warn("calendar ridge unavailable", error); }
  }
  if (stage && recipe.performance?.frontRing) {
    // EXP-048 (spike exp048-spike-ring + piece exp048-front-ring):
    // register the FrontRingDesc (EXP-039's proven mechanism
    // class: custom MeshDesc + shader uniform + selective bloom)
    // and add the ring at the recipe target — the strike point,
    // the same centre the front style measures building distances
    // from — terrain-referenced at the recipe's float height. The
    // stage tick drives it through handle.ref.setRadius() with
    // the front's own published radius. bandScale passes through
    // (undefined on the spike = the desc's fixed-band default).
    // EXP-049: when the recipe's front names a second strike
    // center, a SECOND instance of the same desc is added at that
    // center with the same config (the SDK creates one descriptor
    // instance per addMesh call), and the tick drives both rings
    // with the one radius — the strikes are simultaneous.
    try {
      view.registerMesh("frontRing", FrontRingDesc as any);
      ringMesh = view.addMesh({
        geodetic: { lng: camera.lng, lat: camera.lat, height: recipe.performance.frontRing.height, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        frontRing: { bandWidth: recipe.performance.frontRing.bandWidth, bandScale: recipe.performance.frontRing.bandScale },
      } as any);
      const strikeCenters = recipe.performance.front?.centers;
      if (strikeCenters && strikeCenters.length > 1) {
        ringMeshB = view.addMesh({
          geodetic: { lng: strikeCenters[1].lng, lat: strikeCenters[1].lat, height: recipe.performance.frontRing.height, heightReference: "terrain" },
          effectIds: ["ccl-bloom"],
          frontRing: { bandWidth: recipe.performance.frontRing.bandWidth, bandScale: recipe.performance.frontRing.bandScale },
        } as any);
        // EXP-049 session 2: the intersection markers, one per
        // intersection point (east, west), anchored at the recipe
        // target like ring A and floating at the same height, so a
        // marker lies in ring A's plane at the crossing. They
        // start hidden (the desc's initial intensity is 0) and the
        // tick places them from the published frontIntersections —
        // driven by front.centers' presence, no new recipe field.
        view.registerMesh("frontIntersection", FrontIntersectionDesc as any);
        for (let i = 0; i < 2; i++) {
          intersectionMeshes.push(view.addMesh({
            geodetic: { lng: camera.lng, lat: camera.lat, height: recipe.performance.frontRing.height, heightReference: "terrain" },
            effectIds: ["ccl-bloom"],
            frontIntersection: {},
          } as any));
        }
      }
    } catch (error) { console.warn("front ring unavailable", error); }
  }
  if (stage && recipe.performance?.skytreeBand) {
    // EXP-066: the piece. Register the SkytreePointsDesc (the
    // proven mechanism class extended to points — see
    // skytreePointsMesh.ts for the one override that needed)
    // and add it at the TOWER's own position (SKYTREE_META —
    // the dataset's origin, not the camera target: the data has
    // an absolute anchor), terrain-referenced at height 0, so
    // the foot's geoid height (~0.28 m; the -36.7 m correction
    // in SKYTREE_META) is absorbed by the terrain reference and
    // point z stays the dataset's relative height. No tilesets
    // are loaded for this recipe (the chain above): the point
    // tower over the photo ground is the whole picture. The
    // stage tick drives the climb through handle.ref.setBand().
    try {
      view.registerMesh("skytreePoints", SkytreePointsDesc as any);
      skytreeMesh = view.addMesh({
        geodetic: { lng: SKYTREE_META.lon, lat: SKYTREE_META.lat, height: 0, heightReference: "terrain" },
        effectIds: ["ccl-bloom"],
        skytreePoints: { bandHalfM: recipe.performance.skytreeBand.bandHalfM, featherM: recipe.performance.skytreeBand.featherM, peak: recipe.performance.skytreeBand.peak, sizeM: recipe.performance.skytreeBand.sizeM, floor: recipe.performance.skytreeBand.floor, residueSizeM: recipe.performance.skytreeBand.residueSizeM },
      } as any);
    } catch (error) { console.warn("skytree points unavailable", error); }
  }
  if (fixedProgress !== undefined) { progress = fixedProgress; refresh(); }
  try {
    (view as any).on("idle", () => {
      (window as any).__idle = true;
      if (stage && stageReady && !stageStarted) beginStage();
      status("読み込み完了（idle検知）");
      // Enable capture here as well: a mid-setup error can abort the tail of
      // setup (where the button is normally enabled) while this handler,
      // registered earlier, still runs — capture only needs view + canvas.
      (document.getElementById("capture") as HTMLButtonElement).disabled = false;
    });
    // Loading can resume after an idle (further tile streaming): readiness
    // must reflect the CURRENT state, so clear __idle on any loading signal.
    for (const ev of ["loading", "tile-loading", "rendering"]) {
      try { (view as any).on(ev, () => { (window as any).__idle = false; }); } catch { /* event may not exist */ }
    }
    // NOTE: no status-text fallback here — report() legitimately overwrites
    // the status after setup ("設定完了" etc.), which would wedge readiness.
  } catch (error) { console.warn("idle event unavailable", error); }
  view.setCamera(camera);
  const showCamera = () => {
    const camera = view.camera;
    const p = camera.positionGeographic, o = camera.orientation;
    document.getElementById("cam")!.textContent = `cam ${p.lng.toFixed(5)}, ${p.lat.toFixed(5)} / h ${Math.round(p.height)}m / heading ${o.heading.toFixed(1)}° / pitch ${o.pitch.toFixed(1)}°`;
  };
  const stop = () => { if (timer !== undefined) clearInterval(timer); timer = undefined; play.textContent = "⏵ 再生"; play.setAttribute("aria-pressed", "false"); };
  const report = () => status(`${recipe.mode === "growth" ? progress >= 1 ? "完了" : progress < 0 ? "再生待ち" : `成長 ${Math.round(progress * 100)}%` : recipe.mode === "lift" ? timer === undefined ? "周回停止" : "周回中" : "設定完了"}。タイルは順次読み込み（描画完了は未確認）。`);
  const start = () => {
    stop(); startedAt = performance.now(); lastTick = startedAt;
    if (recipe.mode === "growth") { progress = -1; refresh(); }
    play.textContent = "⏸ 停止"; play.setAttribute("aria-pressed", "true");
    timer = setInterval(() => {
      const now = performance.now();
      if (recipe.mode === "growth") {
        progress = clamp((now - startedAt) / 12000); refresh();
        if (progress >= 1) stop();
      } else {
        const dt = now - lastTick; orbitElapsed += dt;
        orbit.heading = (orbit.heading + 0.02 * dt / (1000 / 60)) % 360;
        orbit.distance = camera.distance * (1 + 0.025 * Math.sin(orbitElapsed / 6000));
        view.setCamera({ ...orbit });
      }
      lastTick = now; report();
    }, 50);
    report();
  };
  // EXP-016/017/018 luminance probe. v3 is diagnostic-first: a plain 1s
  // interval heartbeat rewrites the element unconditionally, a bare counter
  // handler tells whether postRender reaches us at all, and the sampler
  // records either values or the error name. One screenshot after a few
  // seconds of playback separates every failure mode.
  const probeCanvas = document.createElement("canvas"); probeCanvas.width = 48; probeCanvas.height = 27;
  const probeCtx = probeCanvas.getContext("2d", { willReadFrequently: true });
  const probeState = { frames: 0, samples: 0, text: "init" };
  const sampleProbe = () => {
    try {
      const canvas = container.querySelector("canvas"); if (!canvas || !probeCtx) { probeState.text = "no-canvas"; return; }
      probeCtx.drawImage(canvas as HTMLCanvasElement, 0, 0, 48, 27);
      const data = probeCtx.getImageData(0, 0, 48, 27).data;
      const n = 48 * 27; let sum = 0, black = 0, groundSum = 0;
      for (let i = 0; i < n; i++) {
        const lum = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
        sum += lum; if (lum < 0.05) black++;
        if (i >= n / 2) groundSum += lum;
      }
      const probe = { mean: +(sum / n).toFixed(3), blackFrac: +(black / n).toFixed(3), groundMean: +(groundSum / (n / 2)).toFixed(3) };
      (stageState as any).probe = probe;
      probeState.samples++;
      probeState.text = `shot ${stageState.shotIndex + 1} mean ${probe.mean} ground ${probe.groundMean} black ${Math.round(probe.blackFrac * 100)}%`;
    } catch (error) {
      (stageState as any).probeError = String((error as any)?.name ?? error);
      probeState.text = `err ${(error as any)?.name ?? "unknown"}`;
    }
  };
  const probeHandler = () => { probeState.frames++; if (probeState.frames % 30 === 0) sampleProbe(); };
  // EXP-030 session 2: the probe element's text composition lives in
  // one function so the stage tick can repaint it in the SAME tick a
  // readout label changes (the EXP-030 caption switch). Before this,
  // the caption — rewritten by the 50 ms tick — switched up to a full
  // second ahead of the probe element, which only repainted on this
  // 1 s interval (EXP-030 CHECK 1 observed the headline naming the
  // incoming look while the probe still named the outgoing one). Both
  // now render from the same stageState values at the same moment;
  // the interval remains the regular repaint cadence.
  let probeSecs = 0;
  const renderProbeText = () => {
    const el = document.getElementById("stage-probe");
    if (el) el.textContent = `probe ${probeSecs}s f${probeState.frames} ${stageStarted ? "run" : "wait"} · ${probeState.text}${(stageState as any).waterLevel !== undefined ? ` · w${((stageState as any).waterLevel as number).toFixed(1)}` : ""}${(stageState as any).bandHeight !== undefined ? ` · band${Math.round((stageState as any).bandHeight as number)}m` : ""}${(stageState as any).frontRadius !== undefined ? ` · front${Math.round((stageState as any).frontRadius as number)}m${(stageState as any).frontPlace ? ` ${(stageState as any).frontPlace}` : ""}` : ""}${(stageState as any).auditLabel !== undefined ? ` · audit ${(stageState as any).auditLabel} · 消去 用途${(stageState as any).auditVanishedCounts?.[1] ?? 0} 高さ${(stageState as any).auditVanishedCounts?.[3] ?? 0} 詳細${(stageState as any).auditVanishedCounts?.[4] ?? 0}` : ""}${(stageState as any).lookLabel !== undefined ? ` · look ${(stageState as any).lookLabel}` : ""}${(stageState as any).dropElapsed !== undefined ? ` · drop ${((stageState as any).dropElapsed as number).toFixed(1)}s landed ${(stageState as any).dropLanded ?? 0}` : ""}${(stageState as any).corridorPhase !== undefined ? ` · corridor p${(stageState as any).corridorPhase} blockers ${(stageState as any).corridorBlockers ?? 0} hidden ${(stageState as any).corridorHidden ?? 0}` : ""}${(stageState as any).recordElapsed !== undefined ? ` · record ${((stageState as any).recordElapsed as number).toFixed(1)}s 完全${(stageState as any).recordCounts?.[0] ?? 0} 部分${(stageState as any).recordCounts?.[1] ?? 0} 詳細なし${(stageState as any).recordCounts?.[2] ?? 0}` : ""}${(stageState as any).floorsElapsed !== undefined ? ` · floors ${(stageState as any).floorsAxis ?? ""} ${((stageState as any).floorsElapsed as number).toFixed(1)}s lit ${(stageState as any).floorsLit ?? 0}` : ""}${(stageState as any).radiusElapsed !== undefined ? ` · radius ${((stageState as any).radiusElapsed as number).toFixed(1)}s lit ${(stageState as any).radiusLit ?? 0}` : ""}${(stageState as any).usageCategory !== undefined ? ` · usage ${(stageState as any).usageCategory} ${((stageState as any).usageElapsed as number).toFixed(1)}s lit ${(stageState as any).usageLit ?? 0}` : ""}${(stageState as any).ruCategory !== undefined ? ` · ru ${(stageState as any).ruCategory} ${((stageState as any).ruPhaseElapsed as number).toFixed(1)}s lit ${(stageState as any).ruLit ?? 0}` : ""}${(stageState as any).rimElapsed !== undefined ? ` · rim ${((stageState as any).rimElapsed as number).toFixed(1)}s lit ${(stageState as any).rimLit ?? 0}` : ""}${(stageState as any).skylineThreshold !== undefined ? ` · skyline ${Math.round((stageState as any).skylineThreshold as number)}m lit ${(stageState as any).skylineLit ?? 0}` : ""}${(stageState as any).volumeLabel !== undefined ? ` · volume ${(stageState as any).volumeLabel} w${((stageState as any).volumeWeight as number).toFixed(2)} pop ${(stageState as any).volumePop ?? 0}` : ""}${(stageState as any).volumeClassLabel !== undefined ? ` · vclass ${(stageState as any).volumeClassLabel} pop ${(stageState as any).vclassPop ?? 0}` : ""}${(stageState as any).calendarKind !== undefined ? ` · calendar ${(stageState as any).calendarDate} ${(stageState as any).calendarKind} lit ${(stageState as any).calendarLit ?? 0}` : ""}${(stageState as any).tochoKind !== undefined ? ` · tocho ${(stageState as any).tochoDate} ${(stageState as any).tochoKind} lit ${(stageState as any).tochoLit ?? 0}` : ""}${(stageState as any).calendarRidgeKind !== undefined ? ` · calridge ${(stageState as any).calendarRidgeDate} ${(stageState as any).calendarRidgeKind} f${((stageState as any).calendarRidgeFactors ?? []).map((f: number) => f.toFixed(1)).join("/")}` : ""}${(stageState as any).shadowDiag ? ` · shadowdiag viewers ${(stageState as any).shadowViewerCount ?? "?"} enabled ${(stageState as any).shadowViewersEnabled ? "on" : "off"}` : ""}${(stageState as any).apInscatter !== undefined ? ` · apinscatter ${(stageState as any).apInscatter}` : ""}${(stageState as any).shadowTest ? ` · shadowtest ${(stageState as any).shadowTest}${(stageState as any).shadowTest === "depthfix" ? ` patched ${(stageState as any).shadowPatched ?? 0}` : ""}` : ""}${(stageState as any).tintSpike ? ` · tintspike ${(stageState as any).tintSpike} n${(stageState as any).tintSpikeEvals ?? 0} last ${(stageState as any).tintSpikeLast ? `#${((stageState as any).tintSpikeLast.hex as number).toString(16).padStart(6, "0")} rgb ${((stageState as any).tintSpikeLast.rgb as number[]).map((v: number) => v.toFixed(3)).join("/")}` : "-"}` : ""}${(stageState as any).tintStep !== undefined ? ` · tintstep ${(stageState as any).tintStep} n${(stageState as any).tintStepEvals ?? 0} last ${(stageState as any).tintStepLast ? `#${((stageState as any).tintStepLast.hex as number).toString(16).padStart(6, "0")} rgb ${((stageState as any).tintStepLast.rgb as number[]).map((v: number) => v.toFixed(3)).join("/")}` : "-"}` : ""}${(stageState as any).gazeBand !== undefined ? ` · gaze ${Math.round((stageState as any).gazeBand as number)}m ${(stageState as any).gazeBandPhase ?? ""}${(stageState as any).gazeTargetM !== undefined ? ` target ${Math.round((stageState as any).gazeTargetM as number)}m` : ""}` : ""}${(stageState as any).breathPhase !== undefined ? ` · breath ${(stageState as any).breathPhase} ${(((stageState as any).breathFactor as number) ?? 0).toFixed(2)}` : ""}${(stageState as any).townMapPhase !== undefined ? ` · town ${(stageState as any).townMapPhase} step ${(stageState as any).townMapStep ?? 0} minclass ${(stageState as any).townMapMinClass ?? "-"}` : ""}${(stageState as any).townReliefPhase !== undefined ? ` · relief ${(stageState as any).townReliefPhase} step ${(stageState as any).townReliefStep ?? 0} minclass ${(stageState as any).townReliefMinClass ?? "-"}` : ""}${(stageState as any).linePulseHead !== undefined ? ` · line head ${Math.round((stageState as any).linePulseHead as number)}m ${(stageState as any).lineStation ?? ""}` : ""}${(stageState as any).bendPhase !== undefined ? ` · bend ${(stageState as any).bendPhase} routes ${BEND_META.routeCount} e${(((stageState as any).bendEmphasis ?? []) as number[]).map((v: number) => v.toFixed(2)).join("/")}` : ""}${(stageState as any).pocketPhase !== undefined ? ` · pocket ${(stageState as any).pocketPhase} routes ${POCKET_META.routeCount} e${(((stageState as any).pocketEmphasis ?? []) as number[]).map((v: number) => v.toFixed(2)).join("/")}` : ""}${(stageState as any).flightPhase !== undefined ? ` · flight ${(stageState as any).flightDest ?? "menu"} ${(stageState as any).flightPhase} ${Math.round((stageState as any).flightHeadM as number)}m` : ""}${(stageState as any).racePhase !== undefined ? ` · race ${(stageState as any).racePair ?? "menu"} ${(stageState as any).racePhase} w${Math.round(((stageState as any).raceWalkHeadM as number) ?? 0)}m c${Math.round(((stageState as any).raceCarHeadM as number) ?? 0)}m` : ""}${(stageState as any).sparkDate !== undefined ? ` · spark ${(stageState as any).sparkDate}` : ""}`;
  };
  if (stage) {
    try { (view as any).on("postRender", probeHandler); } catch (error) { probeState.text = `on-err ${(error as any)?.name ?? "unknown"}`; }
    setInterval(() => {
      probeSecs++;
      // EXP-019/020 watchdog: idle can take very long on heavy LOD2 tilesets
      // (continuous streaming), which left performances stuck on the static
      // first frame. Start on a bounded wait instead; tiles keep refining
      // during the show. EXP-020: the EXP-019 condition depended on a
      // setup-completion timestamp that not every start path sets (probe
      // showed wait at 26s), so the watchdog now counts this interval's own
      // ticks — the heartbeat that provably runs.
      if (!stageStarted && probeSecs >= 5) beginStage();
      if (recipe.performance?.shadowDiag) {
        // D1 diagnostic: refresh the shadow-viewer readback each second
        // and surface the live cascade-viewer count. The count reads
        // the SDK's internal viewers array (view.shadowMapViewers —
        // not part of the public .d.ts surface), so it is read
        // defensively: if a future bundle renames the internal, the
        // field simply stays undefined and the on-screen thumbnails
        // remain the primary evidence (see EXP-026.md appendix).
        try {
          (stageState as any).shadowViewersEnabled = !!(view as any).shadowMapViewersEnabled;
          const viewers = (view as any).shadowMapViewers?.viewers;
          if (Array.isArray(viewers)) (stageState as any).shadowViewerCount = viewers.length;
        } catch (error) { /* diagnostic readback only; never break the probe */ }
      }
      renderProbeText();
    }, 1000);
  }
  beginStage = () => {
    stop(); stageStarted = true; startedAt = performance.now();
    document.getElementById("stage-caption")?.classList.add("playing");
    const tick = () => {
      const frame = stageFrame(recipe, (performance.now() - startedAt) / 1000);
      Object.assign(stageState, { playing: frame.playing, shotIndex: frame.shotIndex, progress: frame.progress });
      view.setCamera(frame.camera);
      if (frame.sunDate) {
        // EXP-026: the stage timeline drives the atmosphere date (the
        // SDK Atmosphere.date setter — the same mechanism humo's Day 17
        // uses), so sun, sky and shadows all follow the one stage clock.
        // Only sunSweep recipes produce a sunDate; all others keep the
        // preset's fixed instant.
        // EXP-026 shadowtest: with ?shadowtest present the sweep is
        // frozen at SHADOW_TEST_SUN_ISO instead, so all conditions
        // share one fixed sun. Unflagged runs take frame.sunDate
        // exactly as before.
        (stageState as any).sunDate = shadowTest ? SHADOW_TEST_SUN_ISO : frame.sunDate;
        try { (view as any).atmosphere.date = new Date(shadowTest ? SHADOW_TEST_SUN_ISO : frame.sunDate); }
        catch (error) { console.warn("atmosphere date update unavailable", error); }
      }
      if (recipe.mode === "growth") { progress = frame.progress; refresh(); }
      if (recipe.performance?.water) {
        // EXP-022: same per-frame pattern as growth — publish the level,
        // move the plane, and re-evaluate feature styles against it.
        waterLevel = frame.waterLevel;
        (stageState as any).waterLevel = frame.waterLevel;
        if (waterPlane && Math.abs(waterLevel - waterPlaneLevel) > 0.001) {
          waterPlaneLevel = waterLevel;
          try { waterPlane.update({ geodetic: { height: WATER_GROUND_DATUM + waterLevel } } as any); }
          catch (error) { console.warn("water plane update unavailable", error); }
        }
        refresh();
      }
      if (frame.bandHeight !== undefined) {
        // EXP-027: same per-frame pattern as water — publish the band
        // height and re-evaluate feature styles against it.
        bandLevel = frame.bandHeight;
        (stageState as any).bandHeight = frame.bandHeight;
        refresh();
      }
      if (frame.frontRadius !== undefined) {
        // EXP-028: same per-frame pattern as water/band — publish the
        // front radius and the readout's current place name, and
        // re-evaluate feature styles against it.
        frontRadius = frame.frontRadius;
        (stageState as any).frontRadius = frame.frontRadius;
        (stageState as any).frontPlace = frame.frontPlace;
        // EXP-049: the strike centers are published in the same
        // assignment, before refresh(), so the style's min-distance
        // and the rings never see a radius from one frame with
        // centers from another.
        frontCentersNow = frame.frontCenters;
        (stageState as any).frontCenters = frame.frontCenters;
        // EXP-048: the ring rides the SAME published radius
        // in the SAME tick — coincidence with the ignition wave is
        // structural, not tuned. ringMesh exists only for the
        // frontRing recipes; every other front recipe skips this.
        if (ringMesh) {
          try { ringMesh.ref.setRadius(frame.frontRadius); }
          catch (error) { console.warn("front ring radius unavailable", error); }
        }
        // EXP-049: the second strike's ring rides the same radius
        // in the same tick — simultaneous strikes, one clock.
        if (ringMeshB) {
          try { ringMeshB.ref.setRadius(frame.frontRadius); }
          catch (error) { console.warn("front ring B radius unavailable", error); }
        }
        // EXP-049 session 2: the intersection markers ride the
        // SAME tick's published points — each marker is placed at
        // its intersection (converted from lng/lat into the
        // anchor's tangent frame with frontDistanceAt's constants:
        // x = West = -east, z = North) or hidden when that
        // intersection does not exist this tick (before the rings
        // touch, frontIntersections is []). The markers never see
        // points from a different frame than the rings' radius.
        frontIntersectionsNow = frame.frontIntersections;
        (stageState as any).frontIntersections = frame.frontIntersections;
        if (intersectionMeshes.length) {
          const kx = 111320 * Math.cos(camera.lat * Math.PI / 180);
          for (let i = 0; i < intersectionMeshes.length; i++) {
            const p = frame.frontIntersections?.[i];
            try {
              if (p) intersectionMeshes[i].ref.setPoint(-(p.lng - camera.lng) * kx, (p.lat - camera.lat) * 110540, true);
              else intersectionMeshes[i].ref.setPoint(0, 0, false);
            } catch (error) { console.warn("front intersection marker unavailable", error); }
          }
        }
        refresh();
        if (tintSpike) {
          // EXP-067: publish the spike probe AFTER refresh() — the
          // count and samples are what THIS frame's style
          // evaluations actually returned (the EXP-031 drop
          // discipline: publish post-refresh values, not
          // intentions). The samples ride on window.__stage for
          // the record; the probe line carries the count and the
          // most recent return.
          (stageState as any).tintSpikeEvals = tintSpikeEvalCount;
          (stageState as any).tintSpikeSamples = tintSpikeSamples;
          (stageState as any).tintSpikeLast = tintSpikeLast;
        }
        if (tintStep !== undefined) {
          // EXP-069: same post-refresh publication as the spike —
          // the count and samples are what THIS frame's style
          // evaluations actually returned at the forced beta.
          (stageState as any).tintStepEvals = tintStepEvalCount;
          (stageState as any).tintStepSamples = tintStepSamples;
          (stageState as any).tintStepLast = tintStepLast;
        }
      }
      if (frame.dropElapsed !== undefined) {
        // EXP-031: same per-frame pattern as water/band/front/audit —
        // publish the drop clock, reset the landed count at the cycle
        // boundary BEFORE refresh() re-registers the new cycle's
        // landings, re-evaluate feature styles, then publish the
        // count the style evaluations actually produced and compose
        // the caption readout (elapsed seconds of the current drop +
        // landed count — the numbers are the piece's title made
        // visible). The caption is rewritten only when the composed
        // text changes, and the probe repaints in the same tick
        // (EXP-030 session-2 sync discipline).
        dropElapsedNow = frame.dropElapsed;
        if (frame.dropCycle !== undefined && frame.dropCycle !== dropCycleNow) {
          dropCycleNow = frame.dropCycle;
          dropLandedSet.clear();
        }
        (stageState as any).dropElapsed = frame.dropElapsed;
        (stageState as any).dropCycle = frame.dropCycle;
        refresh();
        (stageState as any).dropLanded = dropLandedSet.size;
        const captionText = `${recipe.title} / 落下 ${frame.dropElapsed.toFixed(1)}秒 · 着地 ${dropLandedSet.size}棟（高さ不明の棟は着地しない）`;
        if (captionText !== dropCaptionShown) {
          dropCaptionShown = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.corridorPhase !== undefined) {
        // EXP-032: publish the corridor phase from stage.ts's pure
        // state and refresh so the style re-evaluates under the new
        // phase (same pattern as the audit/front/drop ticks).
        // Captions are composed here and rewritten only when the
        // text changes (the EXP-030 discipline); the probe line is
        // repainted in the same tick so it cannot lag the caption.
        // Loop boundary (the EXP-031 drop-cycle discipline): when
        // the phase wraps back to 0, clear the hidden set BEFORE
        // refresh() — otherwise, from loop 2 onward, phases 0/1
        // would publish last loop's final hidden count in the probe
        // and the phase-2 caption would start from a stale total.
        // (The pageshow reset also clears it, but that only runs on
        // navigation.) First loop is unaffected: corridorPhaseNow
        // starts at 0, so no wrap is detected.
        if (frame.corridorPhase !== corridorPhaseNow && (frame.corridorPhase === 0 || frame.corridorPhase < corridorPhaseNow)) {
          corridorHiddenSet.clear();
        }
        corridorPhaseNow = frame.corridorPhase;
        corridorProgressNow = frame.corridorProgress ?? 0;
        (stageState as any).corridorPhase = frame.corridorPhase;
        refresh();
        (stageState as any).corridorBlockers = corridorBlockerSet.size;
        (stageState as any).corridorHidden = corridorHiddenSet.size;
        const total032 = corridorBlockerSet.size;
        const hidden032 = corridorHiddenSet.size;
        const phaseText032 = [
          `視線を遮る ${total032}棟 — 東京駅は見えない`,
          `遮る棟を照らす — ${total032}棟`,
          `回廊が開く — 消去 ${hidden032}/${total032}棟`,
          `東京駅 — 遮っていた ${total032}棟が消えた`,
        ][frame.corridorPhase];
        const captionText = `${recipe.title} / ${phaseText032}`;
        if (captionText !== corridorCaptionShown) {
          corridorCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.querySelector("#stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.recordElapsed !== undefined) {
        // EXP-033: same per-frame pattern as the drop tick —
        // publish the record clock, reset the per-class counts at
        // the cycle boundary BEFORE refresh() re-registers the new
        // cycle's evaluations, re-evaluate feature styles, then
        // publish the counts the style evaluations actually
        // produced and compose the caption readout. The caption
        // follows the staging: the rule before anything lights,
        // then each class's honest count as its phase arrives, and
        // in the hold the NONE count — the dark remainder is the
        // portrait's subject. Rewritten only when the composed
        // text changes; the probe repaints in the same tick
        // (EXP-030 session-2 sync discipline).
        recordElapsedNow = frame.recordElapsed;
        if (frame.recordCycle !== undefined && frame.recordCycle !== recordCycleNow) {
          recordCycleNow = frame.recordCycle;
          for (const s of recordClassSets) s.clear();
        }
        (stageState as any).recordElapsed = frame.recordElapsed;
        (stageState as any).recordCycle = frame.recordCycle;
        refresh();
        (stageState as any).recordCounts = recordClassSets.map((s) => s.size);
        const rec033 = recipe.performance!.record!;
        const counts033 = recordClassSets.map((s) => s.size);
        const phaseText033 = frame.recordElapsed < rec033.fullFromSec
          ? "完全な記録を持つ建物だけが灯る"
          : frame.recordElapsed < rec033.partialFromSec
            ? `完全な記録 ${counts033[0]}棟 — 灯る`
            : frame.recordElapsed < rec033.holdFromSec
              ? `部分的な記録 ${counts033[1]}棟 — 半透明`
              : `詳細記録なし ${counts033[2]}棟 — 暗いまま（地区最高の塔を含む）`;
        const captionText = `${recipe.title} / ${phaseText033}`;
        if (captionText !== recordCaptionShown) {
          recordCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.floorsElapsed !== undefined) {
        // EXP-034: same per-frame pattern as the drop tick —
        // publish the floors clock and the cycle's ruler, reset the
        // lit count at the cycle boundary BEFORE refresh()
        // re-registers the new cycle's ignitions, re-evaluate
        // feature styles, then publish the count the style
        // evaluations actually produced and compose the caption
        // readout (the ruler's name + elapsed seconds + lit count
        // — the caption names the axis so the audience knows which
        // ruler is blind to what). The caption is rewritten only
        // when the composed text changes, and the probe repaints
        // in the same tick (EXP-030 session-2 sync discipline).
        floorsElapsedNow = frame.floorsElapsed;
        floorsAxisNow = frame.floorsAxis ?? "storeys";
        if (frame.floorsCycle !== undefined && frame.floorsCycle !== floorsCycleNow) {
          floorsCycleNow = frame.floorsCycle;
          floorsLitSet.clear();
        }
        (stageState as any).floorsElapsed = frame.floorsElapsed;
        (stageState as any).floorsCycle = frame.floorsCycle;
        (stageState as any).floorsAxis = frame.floorsAxis;
        refresh();
        (stageState as any).floorsLit = floorsLitSet.size;
        const captionText = frame.floorsAxis === "height"
          ? `${recipe.title} / 高さで読み直す ${frame.floorsElapsed.toFixed(1)}秒 · 点火 ${floorsLitSet.size}棟（高さ不明の棟は光らない）`
          : `${recipe.title} / 階数で読む ${frame.floorsElapsed.toFixed(1)}秒 · 点火 ${floorsLitSet.size}棟（階数不明の棟は光らない）`;
        if (captionText !== floorsCaptionShown) {
          floorsCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.radiusCenter !== undefined) {
        // EXP-035: same per-frame pattern as the drop tick —
        // publish the gate centre (the stage camera's ground point,
        // derived in stage.ts from the interpolated camera) and the
        // loop clock, clear the lit set BEFORE refresh() so the
        // count describes the current tick's evaluations, then
        // publish the count the style evaluations actually produced
        // and compose the caption (the rule + the radius + the
        // honest lit count). The caption is rewritten only when the
        // composed text changes, and the probe repaints in the same
        // tick (EXP-030 session-2 sync discipline).
        radiusCenterNow = frame.radiusCenter;
        radiusElapsedNow = frame.radiusElapsed ?? 0;
        (stageState as any).radiusElapsed = frame.radiusElapsed;
        radiusLitSet.clear();
        refresh();
        (stageState as any).radiusLit = radiusLitSet.size;
        const captionText = `${recipe.title} / 灯りはカメラから半径 ${recipe.performance!.radius!.radiusM}m まで · 点灯 ${radiusLitSet.size}棟`;
        if (captionText !== radiusCaptionShown) {
          radiusCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.usageCategory !== undefined) {
        // EXP-036: same per-frame pattern as the drop tick —
        // publish the active category and the phase clock, reset
        // the lit count when the phase index changes BEFORE
        // refresh() re-registers the new phase's evaluations,
        // re-evaluate feature styles, then publish the count the
        // style evaluations actually produced and compose the
        // caption readout (the category's name + its honest count;
        // the final phase's caption also names the omission — the
        // six categories this piece does not show, and the
        // buildings with no usage record, never light). The
        // caption is rewritten only when the composed text
        // changes, and the probe repaints in the same tick
        // (EXP-030 session-2 sync discipline).
        usageCategoryNow = frame.usageCategory;
        usageElapsedNow = frame.usageElapsed ?? 0;
        if (frame.usageIndex !== undefined && frame.usageIndex !== usageIndexNow) {
          usageIndexNow = frame.usageIndex;
          usageLitSet.clear();
        }
        (stageState as any).usageIndex = frame.usageIndex;
        (stageState as any).usageElapsed = frame.usageElapsed;
        (stageState as any).usageCategory = frame.usageCategory;
        refresh();
        (stageState as any).usageLit = usageLitSet.size;
        const usg036 = recipe.performance!.usage!;
        const isLast036 = frame.usageIndex === usg036.categories.length - 1;
        const captionText = isLast036
          ? `${recipe.title} / ${frame.usageCategory} ${usageLitSet.size}棟（東京駅を含む）— 残り6用途と、用途の記録がない棟は光らない`
          : `${recipe.title} / ${frame.usageCategory} ${usageLitSet.size}棟`;
        if (captionText !== usageCaptionShown) {
          usageCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.ruCategory !== undefined) {
        // EXP-042: same per-frame pattern as radius/usage — publish
        // the combined state, re-evaluate feature styles against
        // it, then publish the count the style evaluations
        // actually produced. ruLitSet is cleared BEFORE refresh,
        // the EXP-035 current-state pattern: the published count
        // is the number of distinct features lit in this tick,
        // never a phase accumulation (the disc moves). The caption
        // names the one rule (radius + the active usage + the
        // count); the FINAL phase's caption also names the
        // omission — the six unshown categories and the buildings
        // with no usage record never light — the EXP-036 honesty
        // pattern. The DOM is rewritten only when the composed
        // caption actually changes (the count changes every tick).
        ruElapsedNow = frame.ruElapsed ?? -1;
        ruCenterNow = frame.ruCenter;
        ruIndexNow = frame.ruIndex ?? -1;
        ruPhaseElapsedNow = frame.ruPhaseElapsed ?? -1;
        ruCategoryNow = frame.ruCategory;
        (stageState as any).ruElapsed = frame.ruElapsed;
        (stageState as any).ruCenter = frame.ruCenter;
        (stageState as any).ruIndex = frame.ruIndex;
        (stageState as any).ruPhaseElapsed = frame.ruPhaseElapsed;
        (stageState as any).ruCategory = frame.ruCategory;
        ruLitSet.clear();
        refresh();
        (stageState as any).ruLit = ruLitSet.size;
        const ru = recipe.performance!.radiusUsage!;
        const lastPhase = ruIndexNow === ru.categories.length - 1;
        const captionText = lastPhase
          ? `${recipe.title} / 半径 ${ru.radiusM}mの中で光るのは ${frame.ruCategory} ${ruLitSet.size}棟 — 円の外と、残り6用途と、用途の記録がない棟は光らない`
          : `${recipe.title} / 半径 ${ru.radiusM}mの中で光るのは ${frame.ruCategory} ${ruLitSet.size}棟`;
        if (captionText !== ruCaptionShown) {
          ruCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.rimCenter !== undefined) {
        // EXP-063: same per-frame pattern as radius — publish
        // the walking point and the loop clock, re-evaluate
        // feature styles against them, then publish the count
        // the style evaluations actually produced. rimLitSet
        // is cleared BEFORE refresh, the EXP-035 current-state
        // pattern: the published count is the number of
        // distinct features on the rim in this tick. The
        // caption narrates the rim's life by leg (the stage
        // shot index IS the route leg: 0 = A -> B, 1 = B -> C,
        // 2 = C -> A): the arc leaving Tsukiji, the break over
        // the Imperial Palace void named as a break (the
        // terrain's own record — at B the band holds 145
        // buildings on the city side only), and the
        // near-complete ring at Marunouchi returning. The DOM
        // is rewritten only when the composed caption actually
        // changes (the count changes every tick).
        rimElapsedNow = frame.rimElapsed ?? -1;
        rimCenterNow = frame.rimCenter;
        rimLegNow = frame.shotIndex;
        (stageState as any).rimElapsed = frame.rimElapsed;
        (stageState as any).rimCenter = frame.rimCenter;
        rimLitSet.clear();
        refresh();
        (stageState as any).rimLit = rimLitSet.size;
        const rim = recipe.performance!.rimBand!;
        const legText = rimLegNow === 0
          ? "縁は築地から皇居へ"
          : rimLegNow === 1
            ? "皇居の空白で縁は途切れ、丸の内で輪に戻る"
            : "丸の内の輪は築地へ戻る";
        const captionText = `${recipe.title} / ${legText} — 縁の帯（${rim.innerM}–${rim.outerM}m）に ${rimLitSet.size}棟`;
        if (captionText !== rimCaptionShown) {
          rimCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.skylineThreshold !== undefined) {
        // EXP-037: same per-frame pattern as the drop tick —
        // publish the step's threshold and the step clock, reset
        // the lit count when the step index changes BEFORE
        // refresh() re-registers the new step's evaluations,
        // re-evaluate feature styles, then publish the count the
        // style evaluations actually produced and compose the
        // caption readout (the current threshold + the cumulative
        // lit count — the ridge's thickness as a number). The
        // caption is rewritten only when the composed text
        // changes, and the probe repaints in the same tick
        // (EXP-030 session-2 sync discipline).
        skylineThresholdNow = frame.skylineThreshold;
        skylineElapsedNow = frame.skylineElapsed ?? 0;
        if (frame.skylineIndex !== undefined && frame.skylineIndex !== skylineIndexNow) {
          skylineIndexNow = frame.skylineIndex;
          skylineLitSet.clear();
        }
        (stageState as any).skylineIndex = frame.skylineIndex;
        (stageState as any).skylineElapsed = frame.skylineElapsed;
        (stageState as any).skylineThreshold = frame.skylineThreshold;
        refresh();
        (stageState as any).skylineLit = skylineLitSet.size;
        const captionText = `${recipe.title} / 稜線 — ${frame.skylineThreshold}m以上 ${skylineLitSet.size}棟`;
        if (captionText !== skylineCaptionShown) {
          skylineCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.volumeLabel !== undefined) {
        // EXP-038: same per-frame pattern as the looks tick —
        // publish the reading weight and the dominant reading's
        // name, re-evaluate feature styles against them (the
        // intensity field crossfades continuously through the
        // fade windows), then publish the population the style
        // evaluations actually produced and compose the caption
        // readout (the current measure's name + the fixed
        // population — the caption names which ruler is being
        // read, and how many buildings have a volume to read).
        // The caption is rewritten only when the composed text
        // changes, and the probe repaints in the same tick
        // (EXP-030 session-2 sync discipline).
        volumeWeightNow = frame.volumeWeight;
        volumeLabelNow = frame.volumeLabel;
        (stageState as any).volumeCycle = frame.volumeCycle;
        (stageState as any).volumeWeight = frame.volumeWeight;
        (stageState as any).volumeLabel = frame.volumeLabel;
        refresh();
        (stageState as any).volumePop = volumePopSet.size;
        const captionText = frame.volumeLabel === "高さ"
          ? `${recipe.title} / 明るさ ＝ 高さ · 体積の分かる ${volumePopSet.size}棟で読み直す`
          : `${recipe.title} / 明るさ ＝ 体積（屋根面積 × 高さ）· ${volumePopSet.size}棟`;
        if (captionText !== volumeCaptionShown) {
          volumeCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.volumeClassLabel !== undefined) {
        // EXP-041: same per-frame pattern as the volume tick —
        // publish the cycle in force and the re-sort clock,
        // re-evaluate feature styles against them (the re-sort
        // is HARD: styles snap to the new reading's classes at
        // the boundary, with the movers flashing through the
        // flash window), then publish the population and the
        // active reading's per-class counts the style
        // evaluations actually produced and compose the caption
        // readout (the current measure's name + the counts per
        // class, top class first — the caption names which
        // ruler is being read and how the city stacks under
        // it). The caption is rewritten only when the composed
        // text changes, and the probe repaints in the same tick
        // (EXP-030 session-2 sync discipline).
        volumeClassCycleNow = frame.volumeClassCycle;
        volumeClassElapsedNow = frame.volumeClassElapsed ?? 0;
        (stageState as any).volumeClassCycle = frame.volumeClassCycle;
        (stageState as any).volumeClassElapsed = frame.volumeClassElapsed;
        (stageState as any).volumeClassLabel = frame.volumeClassLabel;
        refresh();
        (stageState as any).vclassPop = vclassPopSet.size;
        const classSets = frame.volumeClassCycle === 0 ? volClassSets : heightClassSets;
        const countsTopDown = [4, 3, 2, 1, 0].map(i => classSets[i].size).join("/");
        const captionText = frame.volumeClassCycle === 0
          ? `${recipe.title} / 明るさ ＝ 体積の級 · 上の級から ${countsTopDown}棟`
          : `${recipe.title} / 明るさ ＝ 高さの級 · 体積の分かる ${vclassPopSet.size}棟で読み直す · 上の級から ${countsTopDown}棟`;
        if (captionText !== volumeClassCaptionShown) {
          volumeClassCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.ridgeExtrude !== undefined) {
        // EXP-039: the flip — publish the global extrusion factor
        // and hand it to the ridge mesh's shader (one factor for
        // every prism, so the field rises as one body; the desc
        // is reached through the handle's ref, the SDK's direct
        // descriptor access). There are no feature evaluators to
        // refresh for this recipe (no tilesets are loaded): the
        // mesh IS the stage picture. The caption names the phase
        // and publishes the aggregation's own counts — the
        // buildings folded into cells, and the buildings with no
        // volume record, which are never counted (EXP-039.md
        // CHECK 4). Rewritten only when the composed text
        // changes; the probe repaints in the same tick (the
        // EXP-030 session-2 sync discipline).
        (stageState as any).ridgeExtrude = frame.ridgeExtrude;
        (stageState as any).ridgePhase = frame.ridgePhase;
        if (ridgeMesh) {
          try { ridgeMesh.ref.setExtrude(frame.ridgeExtrude); }
          catch (error) { console.warn("ridge extrude unavailable", error); }
        }
        const phaseText039 = frame.ridgePhase === "rise" ? "隆起 — 高さは体積だけが決める"
          : frame.ridgePhase === "hold" ? "稜線 — 柱の高さは実体積"
          : frame.ridgePhase === "fall" ? "沈降 — 地図に戻る"
          : "平らな地図 — 体積の濃淡";
        const captionText = `${recipe.title} / ${phaseText039} · 集約 ${VOLUME_RIDGE_META.aggregatedBuildings}棟 · 体積の記録がない ${VOLUME_RIDGE_META.excludedNoVolume}棟は数えない`;
        if (captionText !== ridgeCaptionShown) {
          ridgeCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.breathFactor !== undefined) {
        // EXP-074: the breath — publish the global day->night
        // factor and hand it to the breath mesh's shader (one
        // factor for every pillar; each pillar interpolates
        // between its OWN two real heights in the vertex
        // shader, so the field's sinking is the census's
        // uneven sinking). The tilesets ARE loaded for this
        // recipe: the pillars stand in the real fabric, and
        // there are no feature evaluators to refresh — the
        // mesh's clock is the only moving part besides the
        // camera. The caption names the phase and, at the two
        // held states, the census's emblem numbers (BREATH_META
        // — asserted against the EXP-071 gate record by the
        // build script): the night caption carries the piece's
        // honesty — every mesh in this field empties at night;
        // no mesh in range gains. Rewritten only when the
        // composed text changes; the probe repaints in the same
        // tick (the EXP-039 caption discipline).
        (stageState as any).breathFactor = frame.breathFactor;
        (stageState as any).breathPhase = frame.breathPhase;
        if (breathMesh) {
          try { breathMesh.ref.setBreath(frame.breathFactor); }
          catch (error) { console.warn("breath factor unavailable", error); }
        }
        const em = BREATH_META.emblems;
        const phaseText074 = frame.breathPhase === "day" ? `昼の滞在 — 全${BREATH_META.meshCount}メッシュが満ちる · 東京駅 ${em.tokyoStation.day}人 · 大手町 ${em.otemachi.day}人 · 月島 ${em.tsukishima.day}人`
          : frame.breathPhase === "sink" ? "沈降 — 中心ほど深く空になっていく"
          : frame.breathPhase === "night" ? `深夜の滞在 — 東京駅 ${em.tokyoStation.night}人（昼の1/${em.tokyoStation.ratio}）· 大手町 ${em.otemachi.night}人（1/${em.otemachi.ratio}）· 月島 ${em.tsukishima.night}人（1/${em.tsukishima.ratio}）· 夜に増えるメッシュはこの範囲にない`
          : "隆起 — 満ち方は中心ほど急である";
        const captionText = `${recipe.title} / ${phaseText074} · 2021年12月・平日の滞在人口（国土交通省「全国の人流オープンデータ」）`;
        if (captionText !== breathCaptionShown) {
          breathCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.linePulsePhase !== undefined) {
        // EXP-072: the running line — publish the pulse comb's
        // phase and hand it to the line desc's shader (one
        // number per tick; the geometry never changes). The
        // caption names the last real station direction A's
        // head #0 has passed (the baked station table — the
        // outer loop's travel order), and always carries the
        // data's attribution in its source line: the line data
        // is OpenStreetMap (ODbL) and the pulses are a
        // schematic flow, not a timetable — the honesty terms
        // ride every frame, not a credits page. Rewritten only
        // when the composed text changes; the probe repaints in
        // the same tick (the EXP-039 caption discipline).
        (stageState as any).linePulsePhase = frame.linePulsePhase;
        (stageState as any).linePulseHead = frame.linePulseHead;
        if (lineMesh) {
          try { lineMesh.ref.setPulse(frame.linePulsePhase); }
          catch (error) { console.warn("line pulse unavailable", error); }
        }
        // Session 2: the readout law is stage.ts's lineStationAt
        // (one designated head — direction A, #0 — tracked
        // continuously; the inline loop it replaces computed the
        // same table walk but stageFrame fed the clock
        // loop-reduced time, which is the defect CHECK 1 saw).
        const station072 = lineStationAt(frame.linePulseHead ?? 0, YAMANOTE_STATIONS);
        (stageState as any).lineStation = station072;
        const captionText = `${recipe.title} / 外回りのパルスは${station072}を過ぎた · 線路データ © OpenStreetMap contributors（ODbL）· 建物 PLATEAU`;
        if (captionText !== lineCaptionShown) {
          lineCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.bendPhase !== undefined) {
        // EXP-077: the bend portrait — publish the staging beat
        // and hand the per-group emphasis to the bend desc's
        // shader (one triple per tick; the geometry never
        // changes). The caption narrates the beat: during the
        // assemble it names the arriving group with its emblem
        // route's gate figures (the dataset's own — BEND_ROUTES
        // via scripts/build_bend_routes.py's asserts against
        // the EXP-076 record), and in the acts it names the
        // barrier in focus. The palace act ALSO carries its
        // emblem figures (session 2, CHECK 1 D1): the assemble
        // window is 3.3 s against the act's 10 s dwell, and
        // CHECK 1's sampling caught the palace beat only in
        // its generic act form. The source line rides every frame:
        // the routes are OpenStreetMap data (ODbL) fetched via
        // Re:Earth Whereabouts — the toolbox's attribution rule
        // for route data. Rewritten only when the composed text
        // changes; the probe repaints in the same tick (the
        // EXP-039 caption discipline).
        (stageState as any).bendPhase = frame.bendPhase;
        (stageState as any).bendEmphasis = frame.bendEmphasis;
        if (bendMesh) {
          try { bendMesh.ref.setEmphasis(frame.bendEmphasis); }
          catch (error) { console.warn("bend emphasis unavailable", error); }
        }
        const bendSrc = "経路 © OpenStreetMap contributors（ODbL）· Re:Earth Whereabouts · 建物 PLATEAU";
        const phaseText077 = frame.bendPhase === "assemble-palace" ? "皇居の濠 — 実経路が姿を現す · 最大の屈曲555m（皇居・東御苑発 直線1,897m→徒歩3,008m）"
          : frame.bendPhase === "assemble-north" ? "駅北の線路スロート — 大手門前発 直線949m→徒歩1,698m（1.79倍）"
          : frame.bendPhase === "assemble-south" ? "駅南の高架 — 丸の内1丁目発 直線300m→徒歩471m（1.57倍）"
          : frame.bendPhase === "palace" ? "皇居 — 敷地と濠が直線を拒む · 皇居・東御苑発 直線1,897m→徒歩3,008m（1.59倍）· 明るいのが実経路、暗いのが直線の幽霊"
          : "東京駅 — 線路のマッスが直線を曲げる · 駅北4本＋駅南3本";
        const captionText = `${recipe.title} / ${phaseText077} · ${bendSrc}`;
        if (captionText !== bendCaptionShown) {
          bendCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.pocketPhase !== undefined) {
        // EXP-081: the pocket portrait — publish the staging
        // beat and hand the per-group emphasis (six groups) to
        // the pocket desc's shader (one six-tuple per tick; the
        // geometry never changes). The caption narrates the
        // beat: during the assemble it names the arriving pocket
        // with its emblem route's gate figures (the dataset's
        // own — POCKET_ROUTES via scripts/build_pocket_routes.py's
        // asserts against the EXP-080 record), and in the acts
        // it names the barriers in focus. Session 2: the
        // extremes caption and the Ueno micro beat's caption
        // both carry Ueno's full figures (直線89m→徒歩566m
        // （6.33倍）) — CHECK 1 found the extremes caption
        // named only the 89 m straight line, so the 6.33x
        // punchline never reached the screen in the acts. The Ryogoku caption
        // states the punchline the gate measured: the forced
        // crossing is Ryogoku Bridge itself (the route geometry
        // crosses the Sumida 3 m from the bridge). The source
        // line rides every frame: the routes are OpenStreetMap
        // data (ODbL) fetched via Re:Earth Whereabouts — the
        // toolbox's attribution rule for route data. Rewritten
        // only when the composed text changes; the probe
        // repaints in the same tick (the EXP-039 discipline).
        (stageState as any).pocketPhase = frame.pocketPhase;
        (stageState as any).pocketEmphasis = frame.pocketEmphasis;
        if (pocketMesh) {
          try { pocketMesh.ref.setEmphasis(frame.pocketEmphasis); }
          catch (error) { console.warn("pocket emphasis unavailable", error); }
        }
        const pocketSrc = "経路 © OpenStreetMap contributors（ODbL）· Re:Earth Whereabouts · 建物 PLATEAU";
        const phaseText081 = frame.pocketPhase === "assemble-ryogoku" ? "両国橋 — 蔵前1丁目発 直線352m→徒歩1,171m（3.33倍）· 渡るのは両国橋そのもの"
          : frame.pocketPhase === "assemble-koto" ? "江東の運河網 — 木場1丁目発 直線526m→徒歩1,024m · 塩浜1丁目発 直線921m→徒歩1,406m"
          : frame.pocketPhase === "assemble-hamarikyu" ? "浜離宮の壁 — 浜離宮庭園発 直線489m→徒歩1,126m（2.31倍）"
          : frame.pocketPhase === "assemble-palace-south" ? "皇居の南縁 — 霞が関2丁目発 直線338m→徒歩886m（2.62倍）"
          : frame.pocketPhase === "assemble-throat" ? "駅北の線路スロート — 大手町北発 直線423m→徒歩920m（2.18倍）"
          : frame.pocketPhase === "assemble-ueno" ? "上野の駅マッス — 上野7丁目発 直線89m→徒歩566m（6.33倍）"
          : frame.pocketPhase === "act-east" ? "隅田川と運河 — 見える対岸・見える駅が、橋の場所まで歩かせる"
          : frame.pocketPhase === "act-southwest" ? "壁と濠と線路 — 庭園の壁、皇居の南縁、駅北のスロート"
          : frame.pocketPhase === "act-extremes" ? "極端な二つ — 最も遠い両国橋（超過819m）と、最も近い上野（上野7丁目発 直線89m→徒歩566m（6.33倍））· 明るいのが実経路、暗いのが直線の幽霊"
          : "上野の駅マッス — 上野7丁目発 直線89m→徒歩566m（6.33倍）· 駅舎と線路ヤードが、89mを566mに伸ばす";
        const captionText = `${recipe.title} / ${phaseText081} · ${pocketSrc}`;
        if (captionText !== pocketCaptionShown) {
          pocketCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (recipe.performance?.flightRoutes) {
        // EXP-085: the flight — the one staging state that is
        // NOT stageFrame's (the selection is a click; see the
        // state declaration). Every tick: hand the selection to
        // the desc (setFlight — the menu state is active -1),
        // and while a flight runs, override the shot camera
        // with stage.ts's flightCameraAt on the flight clock
        // (the SAME headM / drawM go to the desc, so the
        // ribbon's flown band, its progressive frontier and
        // the viewpoint's nose never disagree).
        // The camera override is a second setCamera in the same
        // tick, after the shot camera — during a flight the
        // piece's camera IS the flight law; in the menu state
        // the recipe's shots hold the framing untouched. The
        // caption names the destination with the dataset's own
        // figures (FLIGHT_ROUTES: lengthM is the baked length;
        // the seconds are lengthM / speedMps at the true
        // 300 km/h — no adjusted figure exists in the piece).
        // The source line rides every frame (the routes are
        // ODbL). Rewritten only when the composed text changes
        // (the EXP-039 caption discipline); the remaining-seconds
        // readout changes once a second by construction.
        const cfg085 = recipe.performance.flightRoutes;
        const flightSrc = "経路 © OpenStreetMap contributors（ODbL）· Re:Earth Whereabouts · 建物 PLATEAU";
        let phaseText085: string;
        if (flightSel < 0) {
          (stageState as any).flightPhase = "menu";
          (stageState as any).flightDest = undefined;
          (stageState as any).flightHeadM = 0;
          if (flightMesh) {
            try { flightMesh.ref.setFlight(-1, 0, 0); }
            catch (error) { console.warn("flight selection unavailable", error); }
          }
          phaseText085 = `行き先を選んでください — ${FLIGHT_ROUTES.map((r) => `${r.name} ${(r.lengthM / 1000).toFixed(1)}km`).join(" · ")}（徒歩最短経路を時速300kmで飛ぶ）`;
        } else {
          const route085 = FLIGHT_ROUTES[flightSel];
          const t085 = (performance.now() - flightStartedAt) / 1000;
          const fc = flightCameraAt(PLACES[recipe.place].camera, { lng: FLIGHT_META.anchorLng, lat: FLIGHT_META.anchorLat }, route085, cfg085, t085);
          view.setCamera(fc.camera);
          (stageState as any).flightPhase = fc.phase;
          (stageState as any).flightDest = route085.name;
          (stageState as any).flightHeadM = fc.headM;
          if (flightMesh) {
            try { flightMesh.ref.setFlight(flightSel, fc.headM, fc.drawM); }
            catch (error) { console.warn("flight selection unavailable", error); }
          }
          const km085 = (route085.lengthM / 1000).toFixed(1);
          phaseText085 = fc.phase === "fly"
            ? `東京駅 → ${route085.name} · ${km085}km を時速300kmで飛行中 · 残り約${Math.max(0, Math.ceil(fc.flySec - t085))}秒`
            : `到着 — ${route085.name} · ${km085}km を ${Math.round(fc.flySec)}秒（時速300km）`;
        }
        const captionText = `${recipe.title} / ${phaseText085} · ${flightSrc}`;
        if (captionText !== flightCaptionShown) {
          flightCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (recipe.performance?.farRoute) {
        // EXP-088: the farthest drive — an auto-playing cycle
        // (no selection; the clock starts on the first tick).
        // Every tick: ask stage.ts's farCameraAt for the
        // camera and override the shot camera with it (a
        // second setCamera in the same tick, the flight's
        // pattern — while this piece runs, its camera IS the
        // far law), and hand the same drawM to the desc's
        // setDraw, so the ribbon's frontier, the ghost's
        // demotion and the viewpoint never disagree. The
        // caption carries the gate's figures only (FAR_META —
        // the build script asserted them against the EXP-088
        // gate record): distances and the ratio, the drawn
        // kilometres as a whole-number readout (it changes
        // once a second by construction, the flight's
        // remaining-seconds precedent), and the router's
        // seconds exactly once, marked 名目 (free-flow —
        // EXP-086's lesson). The climax caption's remainder
        // is the bake's remainingAtGhostM, rounded to the
        // gate's 約118km. The source line rides every frame
        // (the route is ODbL). Rewritten only when the
        // composed text changes (the EXP-039 discipline).
        const cfg088 = recipe.performance.farRoute;
        if (farStartedAt === 0) farStartedAt = performance.now();
        const t088 = (performance.now() - farStartedAt) / 1000;
        const fc088 = farCameraAt(PLACES[recipe.place].camera, { lng: FAR_META.anchorLng, lat: FAR_META.anchorLat }, FAR_ROUTE, { totalM: FAR_ROUTE.lengthM, ghostM: FAR_META.ghostM, finalCamLng: FAR_META.finalCamLng, finalCamLat: FAR_META.finalCamLat }, cfg088, t088);
        view.setCamera(fc088.camera);
        (stageState as any).farPhase = fc088.phase;
        (stageState as any).farDrawM = fc088.drawM;
        if (farMesh) {
          try { farMesh.ref.setDraw(fc088.drawM, fc088.ghostDim, fc088.beat); }
          catch (error) { console.warn("far draw unavailable", error); }
        }
        const farSrc = "経路 © OpenStreetMap contributors（ODbL）· Re:Earth Whereabouts · 建物 PLATEAU · 地形 Re:Earth Terrain · 写真 地理院タイル";
        const drawnKm = Math.floor(fc088.drawM / 1000);
        const phaseText088 = fc088.phase === "draw"
          ? `東京駅 → ${FAR_META.destName} · 直線なら ${(FAR_META.gateStraightM / 1000).toFixed(1)}km の場所へ、実経路を描いています（${drawnKm}km 地点）`
          : fc088.phase === "beat"
            ? `直線は、ここで終わる — ${(FAR_META.gateStraightM / 1000).toFixed(1)}km 分の道のりを描いた。まだ約${Math.round(FAR_META.remainingAtGhostM / 1000)}km ある`
            : fc088.phase === "draw2"
              ? `幽霊はもう着いている距離を、まだ山の中で巻いている（${drawnKm}km 地点 / ${(FAR_META.apiM / 1000).toFixed(1)}km）`
              : `到着 — ${FAR_META.destName} · 車 ${(FAR_META.apiM / 1000).toFixed(1)}km / 直線 ${(FAR_META.gateStraightM / 1000).toFixed(1)}km / ${FAR_META.gateRatio.toFixed(2)}倍 / 名目 ${Math.floor(FAR_META.apiSec / 3600)}時間${Math.round((FAR_META.apiSec % 3600) / 60)}分 · 関東の実測格子（約5km間隔）での極値`;
        const captionText = `${recipe.title} / ${phaseText088} · ${farSrc}`;
        if (captionText !== farCaptionShown) {
          farCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (recipe.performance?.raceRoutes) {
        // EXP-086: the distance race — viewer-owned selection
        // state like the flight's (see the state declaration).
        // Every tick: hand the selection to the desc (setRace —
        // the menu state is active -1), and while a race runs,
        // set the camera to the pair's baked framing (a cut on
        // selection, the flight's precedent — a second setCamera
        // in the same tick, after the shot camera) and drive
        // both markers with stage.ts's raceHeadsAt on the race
        // clock: ONE shared ground speed (the walk leg takes
        // raceSec by construction), so the pedestrian arrives
        // first purely because the car's measured route is
        // longer — the ribbons draw themselves behind the
        // markers and the length difference becomes time the
        // viewer can feel. The caption carries the dataset's
        // own figures (RACE_PAIRS — asserted by the build
        // script against the EXP-086 gate record), the plain
        // rule, and the car's detour cause; NO travel time is
        // ever stated (the gate rejected the time race: the
        // router's car seconds are free-flow). The attribution
        // line rides every frame (the routes are ODbL).
        // Rewritten only when the composed text changes (the
        // EXP-039 caption discipline); the probe repaints every
        // tick while a race runs (the heads move continuously).
        const cfg086 = recipe.performance.raceRoutes;
        const raceSrc = "経路： 徒歩 © OpenStreetMap contributors / 車 © Overture Maps + OpenStreetMap（ODbL）· Re:Earth Whereabouts · 建物 PLATEAU";
        let captionText: string;
        if (raceSel < 0) {
          (stageState as any).racePhase = "menu";
          (stageState as any).racePair = undefined;
          (stageState as any).raceWalkHeadM = 0;
          (stageState as any).raceCarHeadM = 0;
          if (raceMesh) {
            try { raceMesh.ref.setRace(-1, 0, 0); }
            catch (error) { console.warn("race selection unavailable", error); }
          }
          captionText = `${recipe.title} / 車は2倍走らされる — 徒歩と車、駅のこちら側から向こう側へ、同じ速さで同時に出発する競走です。下のボタンで駅を選んでください（徒歩と車の経路の長さは実測値）\n${raceSrc}`;
        } else {
          const pair086 = RACE_PAIRS[raceSel];
          view.setCamera({ lng: pair086.camLng, lat: pair086.camLat, distance: pair086.camDistanceM, heading: pair086.camHeadingDeg, pitch: -pair086.camPitchDeg });
          const t086 = (performance.now() - raceStartedAt) / 1000;
          const heads086 = raceHeadsAt(pair086, cfg086, t086);
          (stageState as any).racePhase = heads086.phase;
          (stageState as any).racePair = pair086.id;
          (stageState as any).raceWalkHeadM = heads086.walkHeadM;
          (stageState as any).raceCarHeadM = heads086.carHeadM;
          if (raceMesh) {
            try { raceMesh.ref.setRace(raceSel, heads086.walkHeadM, heads086.carHeadM); }
            catch (error) { console.warn("race drive unavailable", error); }
          }
          const headLine086 = `${pair086.name} ${pair086.startName}→${pair086.goalName} — 徒歩 ${pair086.walkApiM.toLocaleString("ja-JP")}m / 車 ${pair086.driveApiM.toLocaleString("ja-JP")}m（車の経路は徒歩の${pair086.ratio.toFixed(2)}倍） · 同じ速さで同時に出発`;
          const body086 = !heads086.walkDone
            ? "両者、走行中 — 先に着くのはどちらでしょう"
            : !heads086.carDone
              ? `徒歩、到着 — 車はまだ走っている（あと約 ${Math.round(heads086.carRemainingM / 10) * 10}m）`
              : `車も到着 — 同じ速さでも、車は ${(pair086.driveApiM - pair086.walkApiM).toLocaleString("ja-JP")}m 余分に走った`;
          captionText = `${headLine086}\n${body086}\n車の迂回： ${pair086.cause}\n${raceSrc}`;
          renderProbeText();
        }
        if (captionText !== raceCaptionShown) {
          raceCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (recipe.performance?.layerPeel) {
        // EXP-091: the same phase drives polygons, buildings and text.
        const cfg = recipe.performance.layerPeel;
        if (peelStartedAt === 0) peelStartedAt = performance.now();
        const t = (performance.now() - peelStartedAt) / 1000;
        const ph = peelPhaseAt({ introSec: cfg.introSec, stepSec: cfg.stepSec, fadeSec: cfg.fadeSec, finalSec: cfg.finalSec, stepCount: 7 }, t);
        peelUpeelNow = ph.uPeel;
        if (peelMesh) {
          try { peelMesh.ref.setPeel(ph.uPeel); }
          catch (error) { console.warn("peel drive unavailable", error); }
        }
        const gone = Math.min(7, Math.floor(ph.uPeel + 1e-9));
        if (gone !== peelGoneCountNow) {
          peelGoneCountNow = gone;
          refresh();
        }
        (stageState as any).peelUpeel = ph.uPeel;
        (stageState as any).peelStep = ph.step;
        const src091 = "土地利用： 東京都土地利用現況調査 令和3年（東京都オープンデータカタログ）· 建物： PLATEAU（国土交通省）· 建物の表示はPLATEAUの用途属性による主題対応";
        let captionText: string;
        if (ph.step === -1) {
          captionText = `${recipe.title} / 東京の真ん中、千代田区と中央区の ${PEEL_META.totalKm2.toFixed(1)} km² は何でできているか — レイヤーを1枚ずつ剥がします\n${src091}`;
        } else if (ph.step < 7) {
          const g = PEEL_META.groups[ph.step];
          const remaining = 100 - PEEL_META.groups.slice(0, ph.step + 1).reduce((sum, group) => sum + group.sharePct, 0);
          // The remaining share is the END-of-step state (the fade
          // runs during this step), so the caption says を剥がすと.
          // Step 6 also carries the design doc's disclosure: the
          // buildings that vanish there are the ones with NO usage
          // record (the style callback's fall-through group), and
          // 3.7% is the ground layer's share, not theirs.
          captionText = ph.step === 6
            ? `${g.name} — ${g.sharePct.toFixed(1)}% を剥がすと、残り ${remaining.toFixed(1)}%（建物は、用途の記録がないものがここで消える）\n${src091}`
            : `${g.name} — ${g.sharePct.toFixed(1)}% を剥がすと、残り ${remaining.toFixed(1)}%\n${src091}`;
        } else {
          captionText = `残ったのは家 — 土地全体の ${PEEL_META.groups[7].sharePct.toFixed(1)}%\n事務所の土地はその2倍ある。この街は、住む場所より働く場所でできている\n${src091}`;
        }
        if (captionText !== peelCaptionShown) {
          peelCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (recipe.performance?.priceEvolution) {
        const cfg = recipe.performance.priceEvolution;
        if (priceStartedAt === 0) priceStartedAt = performance.now();
        const t = (performance.now() - priceStartedAt) / 1000;
        const tl = priceTimelineAt(cfg, t);
        const year = priceManualYear ?? tl.year;
        if (priceMesh) {
          try { priceMesh.ref.setYear(year); }
          catch (error) { console.warn("price drive unavailable", error); }
        }
        (stageState as any).priceYear = year;
        // While the slider holds the year, the published phase
        // describes the DISPLAYED year, not the background clock.
        (stageState as any).pricePhase = priceManualYear != null
          ? (year >= 2025 ? 3 : year === 1991 ? 1 : year < 1991 ? 0 : 2)
          : tl.phase;
        (stageState as any).priceManual = priceManualYear != null;
        if (priceManualYear == null && priceYearSlider && priceYearLabel) {
          priceYearSlider.value = String(year);
          priceYearLabel.textContent = `${Math.floor(year)}年`;
        }
        const src092 = "地価： 国土交通省 地価公示 · 建物： PLATEAU（国土交通省）· 高さは価格の対数スケール · 地点は各年の公示地点（入れ替わりを含む）";
        const stats = PRICE_META.yearStats;
        const st = stats[Math.max(0, Math.min(stats.length - 1, Math.floor(year) - 1983))];
        let captionText: string;
        if (priceManualYear == null && tl.phase === -1) {
          captionText = `${recipe.title} / 1983年 — バブル前夜。都心の地価はまだ静かだった\n${src092}`;
        } else if (year === 1991) {
          captionText = `1991年 — 絶頂。日本一は銀座と西新宿、1㎡ 3,850万円。1,000万円を超える地点が都心の${Math.round(st.share10mPct)}%を占めた\n${src092}`;
        } else if (year >= 2025) {
          const ginza = PRICE_META.heroes["中央区銀座4丁目103番1外"];
          captionText = `2025年 — 銀座の地点は${(ginza.p2025 / 10000).toLocaleString("ja-JP")}万円まで戻した。でも都心5区の同じ${PRICE_META.panelCount}地点で比べた中央値はいまもピークの${PRICE_META.panelIndex[2025]}%。戻ったのは頂点だけだった\n${src092}`;
        } else {
          captionText = `${Math.floor(year)}年 — 中央値 1㎡ ${st.medianMan.toLocaleString("ja-JP")}万円 · 1,000万円超の地点 ${st.share10mPct.toFixed(1)}%\n${src092}`;
        }
        if (captionText !== priceCaptionShown) {
          priceCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) {
            captionEl.textContent = captionText;
            priceYearSlider?.parentElement?.style.setProperty("--price-caption-height", `${captionEl.offsetHeight}px`);
          }
          renderProbeText();
        }
      }
      if (frame.sparkTime !== undefined) {
        // EXP-073: the edit sparks — publish the replay time
        // and hand it to the spark desc's shader (one number
        // per tick; the geometry never changes). The caption
        // names the real calendar day the replay has reached
        // and states the time mapping (the loop plays the year
        // in loopSec seconds: 1 second = about 10 days), and
        // always carries the data's attribution plus the
        // gate-mandated disclosure: this year's largest edit
        // event in the field was the PLATEAU import itself,
        // and its in-field edits are EXCLUDED from the sparks
        // (the field is human edits only), as are the relation
        // edits that carry no position in the data. The counts
        // are the dataset's own (EDIT_SPARK_META — asserted by
        // the build script against the gate record), never a
        // runtime estimate. Rewritten only when the composed
        // text changes; the probe repaints in the same tick
        // (the EXP-039 caption discipline).
        (stageState as any).sparkTime = frame.sparkTime;
        (stageState as any).sparkDate = frame.sparkDate;
        if (sparkMesh) {
          try { sparkMesh.ref.setTime(frame.sparkTime); }
          catch (error) { console.warn("spark time unavailable", error); }
          // Session 2: the frame's view values (stage.ts's
          // sparkViewAt on the interpolated camera distance) —
          // the close shot's smaller, bloom-free sparks.
          try { sparkMesh.ref.setView(frame.sparkSizeM, frame.sparkPeak); }
          catch (error) { console.warn("spark view unavailable", error); }
        }
        const captionText = `${recipe.title} / ${frame.sparkDateLabel} · 1秒＝約12日で1年を再生 · 人の編集 ${EDIT_SPARK_META.count}件 · 編集データ © OpenStreetMap contributors（ODbL）· PLATEAUインポート ${EDIT_SPARK_META.importInField}件・位置のないリレーション ${EDIT_SPARK_META.relationsHumanExcluded}件は除く · 建物 PLATEAU`;
        if (captionText !== sparkCaptionShown) {
          sparkCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.gazeBand !== undefined) {
        // EXP-066: the climb — publish the band centre and hand
        // it to the point desc's shader (one number per tick;
        // the geometry never changes). There are no feature
        // evaluators to refresh for this recipe (no tilesets
        // are loaded): the point tower IS the stage picture.
        // The caption narrates the band's height from the SAME
        // published centre (a 10 m readout), names the held
        // dark above the top, and — while the band dwells at
        // an observation deck (session 2) — names the deck it
        // rests at. It always carries the dataset's
        // provenance count. Rewritten only when the composed
        // text changes; the probe repaints in the same tick
        // (the EXP-039 caption discipline).
        (stageState as any).gazeBand = frame.gazeBand;
        (stageState as any).gazeBandPhase = frame.gazeBandPhase;
        (stageState as any).gazeBandDeck = frame.gazeBandDeck;
        // EXP-070: with the tracking camera armed, the frame
        // camera's target elevation IS the tracked height —
        // publish it so the CHECK can read the camera law's
        // output next to the band centre it follows.
        if (recipe.performance?.skytreeBand?.trackCamera) (stageState as any).gazeTargetM = (frame.camera as any).height;
        if (skytreeMesh) {
          try { skytreeMesh.ref.setBand(frame.gazeBand); }
          catch (error) { console.warn("skytree band unavailable", error); }
        }
        let bandText066: string;
        // EXP-070: a recipe with a residue floor never goes
        // fully dark — the held dark keeps the tower's ghost,
        // and the caption must not claim otherwise. EXP-066
        // (no floor) keeps its original wording verbatim.
        if (frame.gazeBandPhase === "dark") bandText066 = recipe.performance?.skytreeBand?.floor ? "帯は頂上を過ぎた — 塔は残光のゴーストとして残り、次の登行を待つ" : "帯は頂上を過ぎた — 塔は暗く、次の登行を待つ";
        else if (frame.gazeBandPhase === "dwell") {
          const deckName066 = frame.gazeBandDeck === 350 ? "天望デッキ" : frame.gazeBandDeck === 450 ? "天望回廊" : "展望デッキ";
          bandText066 = `帯は${deckName066}（標高 ${frame.gazeBandDeck} m）に留まる — 視線はデッキの高さで止まる`;
        }
        else if (frame.gazeBand < SKYTREE_META.minZM) bandText066 = `帯は足元へ近づく — 最初の点は標高 ${Math.round(SKYTREE_META.minZM * 10) / 10} m`;
        else if (frame.gazeBand > SKYTREE_META.maxZM) bandText066 = "帯は頂上を過ぎる";
        else bandText066 = `帯は標高 ${Math.round(frame.gazeBand / 10) * 10} m を登る`;
        const captionText = `${recipe.title} / ${bandText066} · 点 ${SKYTREE_META.count}（実メッシュの壁面から）`;
        if (captionText !== skytreeCaptionShown) {
          skytreeCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.storeysExtrude !== undefined) {
        // EXP-044: the second quantity's flip — the same pattern
        // as the ridge's (one global factor handed to the mesh's
        // shader; no feature evaluators exist for this recipe).
        // The caption names the phase and publishes the
        // aggregation's own counts: the buildings folded into
        // cells, the buildings with no storeys record (never
        // counted), and the field's recorded storeys total —
        // the piece's quantity, as a number. Rewritten only when
        // the composed text changes; the probe repaints in the
        // same tick.
        (stageState as any).storeysExtrude = frame.storeysExtrude;
        (stageState as any).storeysPhase = frame.storeysPhase;
        if (storeysMesh) {
          try { storeysMesh.ref.setExtrude(frame.storeysExtrude); }
          catch (error) { console.warn("storeys extrude unavailable", error); }
        }
        const phaseText044 = frame.storeysPhase === "rise" ? "隆起 — 高さは階数の合計だけが決める"
          : frame.storeysPhase === "hold" ? "地形 — 柱の高さは実階数の合計"
          : frame.storeysPhase === "fall" ? "沈降 — 地図に戻る"
          : "平らな地図 — 階数の濃淡";
        const captionText = `${recipe.title} / ${phaseText044} · 集約 ${STOREYS_RIDGE_META.aggregatedBuildings}棟 · 階数の記録がない ${STOREYS_RIDGE_META.excludedNoStoreys}棟は数えない · 合計 ${STOREYS_RIDGE_META.totalStoreys}階`;
        if (captionText !== storeysCaptionShown) {
          storeysCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.storeysMapStep !== undefined) {
        // EXP-050: the assembly — publish the reveal state and
        // hand it to the map mesh's shader (the gate class, the
        // flashing class, the step's age; the mesh IS the stage
        // picture, no feature evaluators exist for this recipe).
        // The caption names the entering class by its real
        // threshold and the cumulative cells / storeys the
        // setup computed from the aggregation, and always
        // carries the standing honesty line: the field's counts
        // and the coverage-dark cells that never take colour.
        // The bottom class is named by its below-threshold
        // bound and gets its own entry step (session 2).
        // Rewritten only when the composed text changes; the
        // probe repaints in the same tick.
        (stageState as any).storeysMapStep = frame.storeysMapStep;
        (stageState as any).storeysMapPhase = frame.storeysMapPhase;
        (stageState as any).storeysMapMinClass = frame.storeysMapMinClass;
        (stageState as any).storeysMapFlashClass = frame.storeysMapFlashClass;
        if (storeysMapMesh) {
          try { storeysMapMesh.ref.setReveal(frame.storeysMapMinClass, frame.storeysMapFlashClass, frame.storeysMapStepElapsed); }
          catch (error) { console.warn("storeys map reveal unavailable", error); }
        }
        if (tallestMapMeta) {
          // EXP-056: the max-height map's captions. The quantity
          // is a MAX, not a sum, and the texts say so: classes
          // are named by their real height threshold with
          // cumulative CELL counts only (no cumulative value —
          // a max has none), the top step names the field's
          // single tallest building, and the standing line
          // counts the buildings with no height record (never
          // counted — they simply never compete for a cell's
          // max) and the cells where no building carries a
          // height at all (dark in every phase). The bottom
          // class is named by its below-threshold bound, as in
          // EXP-050's session 2.
          // EXP-062: two field-dependent compositions, both
          // byte-identical for EXP-056. When the aggregation
          // names its tallest building (the Shinjuku field's
          // maximum is the Tocho itself, named in its census
          // record), the peak texts carry the name before the
          // measured height; EXP-056's meta has no name, so its
          // texts keep the bare height. And when the field has
          // NO no-record cell (EXP-062: every cell carries a
          // height record), the standing line says so instead
          // of counting zero dark cells.
          const peakName062 = (tallestMapMeta as { tallestBuildingName?: string }).tallestBuildingName;
          const peakText062 = peakName062 ? `${peakName062} ${tallestMapMeta.maxHeightM}m` : `${tallestMapMeta.maxHeightM}m`;
          const darkText062 = tallestMapMeta.cellsFlatDark > 0 ? `高さの記録のない ${tallestMapMeta.cellsFlatDark}セルは暗いまま` : "高さの記録のないセルはない";
          const row056 = frame.storeysMapStep > 0 ? tallestMapTable[frame.storeysMapStep - 1] : undefined;
          const phaseText056 = frame.storeysMapPhase === "empty" ? "組み上げ前 — 地図はまだ暗い"
            : frame.storeysMapPhase === "hold" && row056 ? `完成 — 全${recipe.performance!.storeysMap!.classCount}クラス · 色づくセル ${row056.cumCells} · 最も高い棟 ${peakText062}`
            : row056 && frame.storeysMapStep === 1 ? `${row056.minHeight}m以上のクラス — ここまで ${row056.cumCells}セル · 最も高い棟は ${peakText062}`
            : row056 && frame.storeysMapMinClass === 0 ? `${recipe.performance!.storeysMap!.thresholds[0]}m未満のクラス — ここまで ${row056.cumCells}セル`
            : row056 ? `${row056.minHeight}m以上のクラス — ここまで ${row056.cumCells}セル`
            : "";
          const captionText056 = `${recipe.title} / ${phaseText056} · 集約 ${tallestMapMeta.aggregatedBuildings}棟 · 高さの記録がない ${tallestMapMeta.excludedNoHeight}棟は数えない · ${darkText062}`;
          if (captionText056 !== storeysMapCaptionShown) {
            storeysMapCaptionShown = captionText056;
            (stageState as any).caption = captionText056;
            const captionEl = document.getElementById("stage-caption");
            if (captionEl) captionEl.textContent = captionText056;
            renderProbeText();
          }
        } else {
          const row050 = frame.storeysMapStep > 0 ? storeysMapTable[frame.storeysMapStep - 1] : undefined;
          // The bottom class's entry label is a "below the lowest
          // threshold" bound composed from thresholds[0], NOT the
          // table's minStoreys (which is 0 for the entering class 0
          // and would read as the nonsense "0-storeys-and-above
          // class"). Since session 2 the clock gives the bottom
          // class its own entry step, so this label is what shows
          // for a full stepSec before the completion caption.
          const phaseText050 = frame.storeysMapPhase === "empty" ? "組み上げ前 — 地図はまだ暗い"
            : frame.storeysMapPhase === "hold" && row050 ? `完成 — 全${recipe.performance!.storeysMap!.classCount}クラス · 色づくセル ${row050.cumCells} · ${row050.cumStoreys}階`
            : row050 && frame.storeysMapMinClass === 0 ? `${recipe.performance!.storeysMap!.thresholds[0]}階未満のクラス — ここまで ${row050.cumCells}セル · ${row050.cumStoreys}階`
            : row050 ? `${row050.minStoreys}階以上のクラス — ここまで ${row050.cumCells}セル · ${row050.cumStoreys}階`
            : "";
          const captionText = `${recipe.title} / ${phaseText050} · 集約 ${storeysMapMeta.aggregatedBuildings}棟 · 階数の記録がない ${storeysMapMeta.excludedNoStoreys}棟は数えない · 合計 ${storeysMapMeta.totalStoreys}階 · 記録の薄い ${storeysMapMeta.cellsFlatDark}セルは暗いまま`;
          if (captionText !== storeysMapCaptionShown) {
            storeysMapCaptionShown = captionText;
            (stageState as any).caption = captionText;
            const captionEl = document.getElementById("stage-caption");
            if (captionEl) captionEl.textContent = captionText;
            renderProbeText();
          }
        }
      }
      if (frame.townMapStep !== undefined) {
        // EXP-075: the town assembly — publish the reveal state
        // and hand it to the town mesh's shader (the gate class,
        // the flashing class, the step's age). The tilesets ARE
        // loaded for this recipe: the towns assemble under their
        // own real buildings, and there are no feature
        // evaluators to refresh. The caption names the entering
        // class by its real volume-per-resident bound and the
        // cumulative towns / volume share / resident population
        // the setup computed from the baked census; the hold
        // caption names the emblem pair and the hollow core's
        // aggregate (TOWN_META — asserted against the EXP-075
        // gate record by the build script); and every caption
        // carries the standing source line: the buildings are
        // PLATEAU (2023), the population is the 2020 census's
        // RESIDENT population （常住人口 — never daytime
        // presence; EXP-074 owns that story), the town join came
        // through Re:Earth Whereabouts, and the towns with no
        // building census and the rim-cut towns stay dark.
        // Rewritten only when the composed text changes; the
        // probe repaints in the same tick.
        (stageState as any).townMapStep = frame.townMapStep;
        (stageState as any).townMapPhase = frame.townMapPhase;
        (stageState as any).townMapMinClass = frame.townMapMinClass;
        (stageState as any).townMapFlashClass = frame.townMapFlashClass;
        if (townMapMesh) {
          try { townMapMesh.ref.setReveal(frame.townMapMinClass, frame.townMapFlashClass, frame.townMapStepElapsed); }
          catch (error) { console.warn("town map reveal unavailable", error); }
        }
        const tmCfg075 = recipe.performance!.townMap!;
        const row075 = frame.townMapStep > 0 ? townMapTable[frame.townMapStep - 1] : undefined;
        const em075 = TOWN_META.emblems;
        const nz075 = TOWN_META.nearZero;
        const phaseText075 = frame.townMapPhase === "empty" ? "組み上げ前 — 町丁目はまだ暗い"
          : frame.townMapPhase === "hold" && row075 ? `完成 — ${em075.marunouchi1.area} 建物${em075.marunouchi1.vol}m³・常住人口${em075.marunouchi1.pop}人 · ${em075.tsukuda2.area} 常住人口${em075.tsukuda2.pop}人・1人あたり${em075.tsukuda2.vpr}m³ · 住人${nz075.pop}人の${nz075.count}区域に建物量の${nz075.volSharePct}%`
          : row075 && frame.townMapMinClass === tmCfg075.classCount - 1 ? `住人1人あたり${tmCfg075.thresholds[tmCfg075.thresholds.length - 1]}m³以上の級（住人0の区域を含む）— ここまで ${row075.cumAreas}区域 · 建物量の${Math.round(1000 * row075.cumVol / TOWN_META.eligibleVolTotal) / 10}% · 常住人口 ${row075.cumPop}人`
          : row075 && frame.townMapMinClass === 0 ? `住人1人あたり${tmCfg075.thresholds[0]}m³未満の級 — 人の住む街 · ここまで ${row075.cumAreas}区域 · 常住人口 ${row075.cumPop}人`
          : row075 ? `住人1人あたり${tmCfg075.thresholds[frame.townMapMinClass - 1]}m³以上の級 — ここまで ${row075.cumAreas}区域 · 建物量の${Math.round(1000 * row075.cumVol / TOWN_META.eligibleVolTotal) / 10}% · 常住人口 ${row075.cumPop}人`
          : "";
        const captionText = `${recipe.title} / ${phaseText075} · 建物 PLATEAU（2023）· 常住人口 令和2年国勢調査 小地域（e-Stat）· 町丁目の結合 Re:Earth Whereabouts · 建物センサスのない区域と縁で切れる区域は暗いまま`;
        if (captionText !== townMapCaptionShown) {
          townMapCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.townReliefStep !== undefined) {
        // EXP-078: the town relief assembly — the re-draw of
        // EXP-075. Publish the reveal state and hand it to the
        // relief mesh's shader. The caption facts are EXP-075's,
        // unchanged (the same cumulative table over the same
        // baked census; the hold names the same emblem pair and
        // the hollow core's aggregate), with one addition: each
        // entering class is named with its mesa height — the
        // relief is the piece's own design parameter, stated as
        // such. The standing source line is EXP-075's, with the
        // dark-town clause extended: no-census and rim-cut towns
        // stay dark AND FLAT (they take no relief). Rewritten
        // only when the composed text changes; the probe
        // repaints in the same tick.
        (stageState as any).townReliefStep = frame.townReliefStep;
        (stageState as any).townReliefPhase = frame.townReliefPhase;
        (stageState as any).townReliefMinClass = frame.townReliefMinClass;
        (stageState as any).townReliefFlashClass = frame.townReliefFlashClass;
        if (townReliefMesh) {
          try { townReliefMesh.ref.setReveal(frame.townReliefMinClass, frame.townReliefFlashClass, frame.townReliefStepElapsed); }
          catch (error) { console.warn("town relief reveal unavailable", error); }
        }
        const trCfg078 = recipe.performance!.townRelief!;
        const row078 = frame.townReliefStep > 0 ? townReliefTable[frame.townReliefStep - 1] : undefined;
        const em078 = TOWN_META.emblems;
        const nz078 = TOWN_META.nearZero;
        const phaseText078 = frame.townReliefPhase === "empty" ? "組み上げ前 — 町丁目はまだ暗い"
          : frame.townReliefPhase === "hold" && row078 ? `完成 — ${em078.marunouchi1.area} 建物${em078.marunouchi1.vol}m³・常住人口${em078.marunouchi1.pop}人 · ${em078.tsukuda2.area} 常住人口${em078.tsukuda2.pop}人・1人あたり${em078.tsukuda2.vpr}m³ · 住人${nz078.pop}人の${nz078.count}区域に建物量の${nz078.volSharePct}%`
          : row078 && frame.townReliefMinClass === trCfg078.classCount - 1 ? `住人1人あたり${trCfg078.thresholds[trCfg078.thresholds.length - 1]}m³以上の級（住人0の区域を含む）— 台地${trCfg078.heights[frame.townReliefMinClass]}m · ここまで ${row078.cumAreas}区域 · 建物量の${Math.round(1000 * row078.cumVol / TOWN_META.eligibleVolTotal) / 10}% · 常住人口 ${row078.cumPop}人`
          : row078 && frame.townReliefMinClass === 0 ? `住人1人あたり${trCfg078.thresholds[0]}m³未満の級 — 人の住む街 · 台地${trCfg078.heights[0]}m · ここまで ${row078.cumAreas}区域 · 常住人口 ${row078.cumPop}人`
          : row078 ? `住人1人あたり${trCfg078.thresholds[frame.townReliefMinClass - 1]}m³以上の級 — 台地${trCfg078.heights[frame.townReliefMinClass]}m · ここまで ${row078.cumAreas}区域 · 建物量の${Math.round(1000 * row078.cumVol / TOWN_META.eligibleVolTotal) / 10}% · 常住人口 ${row078.cumPop}人`
          : "";
        const captionText = `${recipe.title} / ${phaseText078} · 建物 PLATEAU（2023）· 常住人口 令和2年国勢調査 小地域（e-Stat）· 町丁目の結合 Re:Earth Whereabouts · 建物センサスのない区域と縁で切れる区域は暗く平らなまま`;
        if (captionText !== townReliefCaptionShown) {
          townReliefCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.usageRidgeIndex !== undefined) {
        // EXP-051: the usage ridge — publish the beat state and
        // hand it to the mesh (the usage index and the one
        // global extrusion factor; the mesh IS the stage
        // picture, no feature evaluators exist for this
        // recipe). The clock switches the usage only at
        // extrusion 0, so setUsage here can never tear a risen
        // field. The caption names the phase and the ACTIVE
        // usage, publishes that usage's own aggregation counts
        // on its hold (buildings with a volume, total volume),
        // and carries the standing honesty lines: the field's
        // counts, the coverage-dark cells that stay dark in
        // every phase, and — through the final usage's beat —
        // the omission of every other usage (EXP-036's
        // discipline). Rewritten only when the composed text
        // changes; the probe repaints in the same tick.
        (stageState as any).usageRidgeIndex = frame.usageRidgeIndex;
        (stageState as any).usageRidgePhase = frame.usageRidgePhase;
        (stageState as any).usageRidgeExtrude = frame.usageRidgeExtrude;
        if (usageRidgeMesh) {
          try {
            usageRidgeMesh.ref.setUsage(frame.usageRidgeIndex);
            usageRidgeMesh.ref.setExtrude(frame.usageRidgeExtrude);
          } catch (error) { console.warn("usage ridge drive unavailable", error); }
        }
        const usage051 = USAGE_RIDGE_META.usages[frame.usageRidgeIndex];
        const phaseText051 = frame.usageRidgePhase === "rise" ? `隆起 — 高さは${usage051.usage}の体積だけが決める`
          : frame.usageRidgePhase === "hold" ? `稜線 — ${usage051.usage}の街 · 体積のある棟 ${usage051.volumeBuildings}棟 · 総体積 ${usage051.totalVolumeM3} m³`
          : frame.usageRidgePhase === "fall" ? "沈降 — 次の用途へ"
          : `平らな地図 — ${usage051.usage}の濃淡`;
        const omit051 = frame.usageRidgeIndex === USAGE_RIDGE_META.usages.length - 1 ? " · 示すのは4つの用途だけ — 他の用途と用途の記録がない棟は数えない" : "";
        const captionText = `${recipe.title} / ${phaseText051} · 集約 ${USAGE_RIDGE_META.aggregatedBuildings}棟 · 体積の記録がない ${USAGE_RIDGE_META.excludedNoVolume}棟は数えない · 記録の薄い ${USAGE_RIDGE_META.cellsFlatDark}セルは暗いまま${omit051}`;
        if (captionText !== usageRidgeCaptionShown) {
          usageRidgeCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.rrCenter !== undefined) {
        // EXP-052: the travelling gate. Publish the centre and
        // hand it to the ridge mesh's shader, converted from
        // lng/lat into the mesh's tangent frame at the anchor
        // (the aggregation's own constants —
        // scripts/aggregate_volume_cells.py: x = -east,
        // z = +north relative to the place target). The mesh's
        // per-cell gate (radiusGateFactor's law, evaluated in
        // the vertex shader) does the rest: there is no flip
        // clock, so the global extrusion is driven to 1 and
        // the gate alone decides every prism's height. The
        // caption states the rule and keeps the two flat
        // states apart, explicitly: dark = the record is thin
        // (a dark cell never stands, gate or not), flat = the
        // cell is outside the radius (it stands when the disc
        // arrives). Rewritten only when the composed text
        // changes (it never does mid-piece — the caption is
        // the standing rule statement); the probe repaints in
        // the same tick.
        (stageState as any).rrCenter = frame.rrCenter;
        if (radiusRidgeMesh) {
          try {
            const kx052 = 111320 * Math.cos(place.camera.lat * Math.PI / 180);
            const gx052 = -(frame.rrCenter.lng - place.camera.lng) * kx052;
            const gz052 = (frame.rrCenter.lat - place.camera.lat) * 110540;
            radiusRidgeMesh.ref.setGateCenter(gx052, gz052);
            radiusRidgeMesh.ref.setExtrude(1);
          } catch (error) { console.warn("radius ridge gate unavailable", error); }
        }
        const captionText = `${recipe.title} · 集約 ${VOLUME_RIDGE_META.aggregatedBuildings}棟 · 体積の記録がない ${VOLUME_RIDGE_META.excludedNoVolume}棟は数えない · 記録の薄い ${VOLUME_RIDGE_META.cellsFlatDark}セルは暗いまま — 平らなセルは円盤の外、柱が立つのは歩く点の周り半径${recipe.performance?.radiusRidge?.radiusM ?? 800}mの中だけ`;
        if (captionText !== radiusRidgeCaptionShown) {
          radiusRidgeCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.lensCenters !== undefined) {
        // EXP-059: the lens. Publish the two centres and hand
        // them to the ridge mesh's shader, each converted from
        // lng/lat into the mesh's tangent frame at the anchor
        // (the same conversion as EXP-052's, applied twice).
        // The mesh's per-cell lens gate (lensGateFactorAt's
        // law, evaluated in the vertex shader as the minimum
        // of the two walkers' factors) does the rest: there
        // is no flip clock, so the global extrusion is driven
        // to 1 and the lens alone decides every prism's
        // height. The caption NARRATES the lens's life from
        // stage.ts's measured phase (lensPhaseAt): the two
        // meetings named by their districts (Marunouchi at
        // the opening coincidence, the Yurakucho side at the
        // mid-loop crossing), the deaths stated as the
        // overlap disappearing with their measured empty
        // seconds, and the return across the seam. The phase
        // facts are the route gate's measured profile
        // (EXP-059.md), recomputed through the shipped
        // functions in the test suite — not runtime estimates.
        (stageState as any).lensCenters = frame.lensCenters;
        (stageState as any).lensPhase = frame.lensPhase;
        if (lensRidgeMesh) {
          try {
            const kx059 = 111320 * Math.cos(place.camera.lat * Math.PI / 180);
            const gx1 = -(frame.lensCenters[0].lng - place.camera.lng) * kx059;
            const gz1 = (frame.lensCenters[0].lat - place.camera.lat) * 110540;
            const gx2 = -(frame.lensCenters[1].lng - place.camera.lng) * kx059;
            const gz2 = (frame.lensCenters[1].lat - place.camera.lat) * 110540;
            lensRidgeMesh.ref.setGateCenters(gx1, gz1, gx2, gz2);
            lensRidgeMesh.ref.setExtrude(1);
          } catch (error) { console.warn("lens ridge gate unavailable", error); }
        }
        const phaseText059 = frame.lensPhase === 0 ? "丸の内 — 2つの歩く点が重なり合い、大手町の峰（219.6m）を含む重なりが立つ"
          : frame.lensPhase === 1 ? "重なりが消える — 2つの円盤はもう触れていない（この空は約6.8秒つづく）"
          : frame.lensPhase === 2 ? "有楽町側 — 離れた2つの点がすれ違い、重なりが生まれる（最大85セル · 峰 137.8m）"
          : frame.lensPhase === 3 ? "重なりが消える — 2つの円盤はもう触れていない（この空は約6.8秒つづく）"
          : "丸の内へ — 2つの点が近づき、重なりが生まれ直す";
        const captionText = `${recipe.title} / ${phaseText059} · 集約 ${VOLUME_RIDGE_META.aggregatedBuildings}棟 · 体積の記録がない ${VOLUME_RIDGE_META.excludedNoVolume}棟は数えない · 記録の薄い ${VOLUME_RIDGE_META.cellsFlatDark}セルは暗いまま — 柱が立つのは、2つの歩く点の周り半径${recipe.performance?.lensRidge?.radiusM ?? 800}mが重なる所だけ`;
        if (captionText !== lensRidgeCaptionShown) {
          lensRidgeCaptionShown = captionText;
          (stageState as any).caption = captionText;
          const captionEl = document.getElementById("stage-caption");
          if (captionEl) captionEl.textContent = captionText;
          renderProbeText();
        }
      }
      if (frame.calendarIndex !== undefined) {
        // EXP-040: same per-frame pattern as the usage tick —
        // resolve the day entry from the baked table (the table
        // is the piece's claim; the tick reads it, never
        // re-derives it), reset the lit count when the day index
        // changes BEFORE refresh() re-registers the new day's
        // evaluations, re-evaluate feature styles, then publish
        // the count the style evaluations actually produced and
        // compose the caption readout. The caption always shows
        // the advancing date and the day's classification; on
        // 幟 / special days it names that day's REAL lighting
        // and states that the piece draws it dark — the honesty
        // the design's criterion (ii) pins — and every caption
        // carries the standing subtitle naming the calendar and
        // the two-colour rule. The caption is rewritten only
        // when the composed text changes, and the probe repaints
        // in the same tick (EXP-030 session-2 sync discipline).
        const day040 = LIGHTING_CALENDAR_2026_10[frame.calendarIndex];
        if (frame.calendarIndex !== calendarIndexNow) {
          calendarIndexNow = frame.calendarIndex;
          calendarLitSet.clear();
        }
        calendarKindNow = day040?.kind;
        (stageState as any).calendarIndex = frame.calendarIndex;
        (stageState as any).calendarElapsed = frame.calendarElapsed;
        (stageState as any).calendarDate = day040?.date;
        (stageState as any).calendarKind = day040?.kind;
        (stageState as any).calendarName = day040?.name;
        refresh();
        (stageState as any).calendarLit = calendarLitSet.size;
        if (day040) {
          const dateLabel = `${LIGHTING_CALENDAR_META.month}月${frame.calendarIndex + 1}日`;
          const stateText = day040.kind === "iki"
            ? `${dateLabel} — 粋（スカイツリー通常ライティング）· 全棟が灯る ${calendarLitSet.size}棟`
            : day040.kind === "miyabi"
              ? `${dateLabel} — 雅（スカイツリー通常ライティング）· ${recipe.performance!.calendar!.towerThresholdM}m以上の塔層だけが灯る ${calendarLitSet.size}棟`
              : `${dateLabel} — 『${day040.name}』の日。本作は二色だけのため消灯で描く`;
          const captionText = `${recipe.title} / ${stateText} ／ 東京スカイツリー ライティング暦 ${LIGHTING_CALENDAR_META.year}年${LIGHTING_CALENDAR_META.month}月 — 色は磁器と闇の2色だけ`;
          if (captionText !== calendarCaptionShown) {
            calendarCaptionShown = captionText;
            (stageState as any).caption = captionText;
            const captionEl = document.getElementById("stage-caption");
            if (captionEl) captionEl.textContent = captionText;
            renderProbeText();
          }
        }
      }
      if (frame.tochoIndex !== undefined) {
        // EXP-045: same per-frame pattern as the EXP-040 calendar
        // tick above — resolve the day entry from the baked table
        // (src/tochoCalendar.ts; the table is the piece's claim,
        // the tick reads it, never re-derives it), reset the lit
        // count when the day index changes BEFORE refresh()
        // re-registers the new day's evaluations, re-evaluate
        // feature styles, then publish the count the style
        // evaluations actually produced and compose the caption
        // readout. The caption always shows the advancing date;
        // on a special day it names that day's REAL programme(s)
        // and their published colours — as words — and the
        // measured lit count; on a no-record day it says the
        // diary carries no programme and the stratum stays dark,
        // which is a statement about the record, never a claim
        // that the real building is unlit (EXP-045.md). Every
        // caption carries the standing subtitle naming the
        // calendar and the rule. The caption is rewritten only
        // when the composed text changes, and the probe repaints
        // in the same tick (EXP-030 session-2 sync discipline).
        const day045 = TOCHO_CALENDAR_2025_10[frame.tochoIndex];
        if (frame.tochoIndex !== tochoIndexNow) {
          tochoIndexNow = frame.tochoIndex;
          tochoLitSet.clear();
        }
        tochoKindNow = day045?.kind;
        (stageState as any).tochoIndex = frame.tochoIndex;
        (stageState as any).tochoElapsed = frame.tochoElapsed;
        (stageState as any).tochoDate = day045?.date;
        (stageState as any).tochoKind = day045?.kind;
        (stageState as any).tochoProgrammes = day045?.programmes?.map(pr => pr.name);
        refresh();
        (stageState as any).tochoLit = tochoLitSet.size;
        if (day045) {
          const dateLabel = `${TOCHO_CALENDAR_META.month}月${frame.tochoIndex + 1}日`;
          const stateText = day045.kind === "special"
            ? `${dateLabel} — 都庁第一本庁舎ライトアップ ${day045.programmes!.map(pr => `『${pr.name}』（${pr.colour}）`).join("・")} の日 · ${recipe.performance!.tochoCalendar!.towerThresholdM}m以上の塔層が灯る ${tochoLitSet.size}棟`
            : `${dateLabel} — 特別ライトアップの記録がない日 · 塔層は灯らない`;
          const captionText = `${recipe.title} / ${stateText} ／ 都庁舎ライトアップ暦 ${TOCHO_CALENDAR_META.year}年${TOCHO_CALENDAR_META.month}月 — 街は都庁が色づく日にだけ塔層が灯る`;
          if (captionText !== tochoCaptionShown) {
            tochoCaptionShown = captionText;
            (stageState as any).caption = captionText;
            const captionEl = document.getElementById("stage-caption");
            if (captionEl) captionEl.textContent = captionText;
            renderProbeText();
          }
        }
      }
      if (frame.calendarRidgeIndex !== undefined) {
        // EXP-058: the calendar ridge — resolve the day entry
        // and its predecessor from the baked table (the table
        // is the piece's claim; the tick reads it, never
        // re-derives it; the predecessor wraps, so Oct 1's
        // factors start from Oct 31's standing set and the
        // loop seam is exact), compute the per-class factors
        // with stage.ts's pure law, publish them and hand them
        // to the mesh (the global extrusion is driven to 1 —
        // the class factors alone decide every prism's
        // height, the EXP-052 gate pattern). There are no
        // feature evaluators to refresh for this recipe (no
        // tilesets are loaded): the mesh IS the stage picture.
        // The caption names the date, the day's kind and what
        // stands (cells + summed real volume on 粋 / 雅 days;
        // on 幟 / special days it names the day's real
        // lighting and says the ridge is gone), and every
        // caption carries the standing summary of the month's
        // day types, counted from the table at setup.
        // Rewritten only when the composed text changes; the
        // probe repaints in the same tick.
        const day058 = LIGHTING_CALENDAR_2026_10[frame.calendarRidgeIndex];
        const prev058 = LIGHTING_CALENDAR_2026_10[(frame.calendarRidgeIndex + LIGHTING_CALENDAR_2026_10.length - 1) % LIGHTING_CALENDAR_2026_10.length];
        const factors058 = calendarRidgeFactorsAt(prev058?.kind, day058?.kind ?? "other", frame.calendarRidgeElapsed ?? 0, recipe.performance!.calendarRidge!.transitionSec, recipe.performance!.calendarRidge!.volThresholds.length + 1);
        (stageState as any).calendarRidgeIndex = frame.calendarRidgeIndex;
        (stageState as any).calendarRidgeElapsed = frame.calendarRidgeElapsed;
        (stageState as any).calendarRidgeDate = day058?.date;
        (stageState as any).calendarRidgeKind = day058?.kind;
        (stageState as any).calendarRidgeName = day058?.name;
        (stageState as any).calendarRidgeFactors = factors058;
        if (calendarRidgeMesh) {
          try {
            calendarRidgeMesh.ref.setExtrude(1);
            calendarRidgeMesh.ref.setClassFactors(factors058);
          } catch (error) { console.warn("calendar ridge drive unavailable", error); }
        }
        if (day058) {
          const dateLabel = `${LIGHTING_CALENDAR_META.month}月${frame.calendarRidgeIndex + 1}日`;
          const stateText = day058.kind === "iki"
            ? `${dateLabel} — 粋の日 · 全5クラスが立つ · ${calendarRidgeStand.iki.cells}セル · 体積 ${calendarRidgeStand.iki.volume} m³`
            : day058.kind === "miyabi"
              ? `${dateLabel} — 雅の日 · 最上級だけが立つ · ${calendarRidgeStand.miyabi.cells}セル · 体積 ${calendarRidgeStand.miyabi.volume} m³`
              : day058.name === "幟"
                ? `${dateLabel} — 幟の日 · 稜線は消える — 全クラスが平ら`
                : `${dateLabel} — 『${day058.name}』の日 · 稜線は消える — 全クラスが平ら`;
          const captionText = `${recipe.title} / ${stateText} ／ 東京スカイツリー ライティング暦 ${LIGHTING_CALENDAR_META.year}年${LIGHTING_CALENDAR_META.month}月 — 粋 ${calendarRidgeCounts.iki}日 · 雅 ${calendarRidgeCounts.miyabi}日 · 幟 ${calendarRidgeCounts.nobori}日 · 特別 ${calendarRidgeCounts.special}日`;
          if (captionText !== calendarRidgeCaptionShown) {
            calendarRidgeCaptionShown = captionText;
            (stageState as any).caption = captionText;
            const captionEl = document.getElementById("stage-caption");
            if (captionEl) captionEl.textContent = captionText;
            renderProbeText();
          }
        }
      }
      if (frame.auditStep !== undefined) {
        // EXP-029: same per-frame pattern as water/band/front —
        // publish the audit step state, re-evaluate feature styles
        // against it, then publish the counts the style evaluations
        // actually produced (per-class distinct-feature sets).
        auditStepNow = frame.auditStep;
        auditGoneThrough = frame.auditGoneThrough ?? 0;
        (stageState as any).auditStep = frame.auditStep;
        (stageState as any).auditGoneThrough = frame.auditGoneThrough;
        (stageState as any).auditLabel = frame.auditLabel;
        refresh();
        (stageState as any).auditCounts = auditClassSets.map((s) => s.size);
        // Vanished counts publish per CLASS, gated on the classes the
        // applied steps actually name (step.cls) — not on class index
        // vs step count, which would never publish class 4 now that
        // the audit has 3 steps for classes 1/3/4.
        const goneClsSet = new Set(recipe.performance!.audit!.steps.slice(0, auditGoneThrough).map((s) => s.cls));
        (stageState as any).auditVanishedCounts = auditClassSets.map((s, k) => (goneClsSet.has(k) ? s.size : 0));
        (stageState as any).auditVanished = auditClassSets.reduce((sum, s, k) => sum + (goneClsSet.has(k) ? s.size : 0), 0);
      }
      if (frame.lookIndex !== undefined) {
        // EXP-030: same per-frame pattern as water/band/front/audit —
        // publish the look state and re-evaluate feature styles
        // against it. The on-screen caption names the current
        // interpretation; it is rewritten only when the dominant
        // look changes (blend midpoint), not every tick.
        lookIndexNow = frame.lookIndex;
        lookBlendNow = frame.lookBlend ?? 0;
        (stageState as any).lookIndex = frame.lookIndex;
        (stageState as any).lookBlend = frame.lookBlend;
        (stageState as any).lookLabel = frame.lookLabel;
        (stageState as any).lookLine = frame.lookLine;
        if (frame.lookLabel && frame.lookLabel !== lookLabelShown) {
          lookLabelShown = frame.lookLabel;
          const captionEl = document.getElementById("stage-caption");
          // EXP-047: a structural look's caption names the
          // interpretation AND its one-line structural definition
          // (frame.lookLine — published by stage.ts only for
          // structural cycles; EXP-030's MATERIALS captions are
          // unchanged).
          if (captionEl) captionEl.textContent = frame.lookLine ? `${recipe.title} / 解釈: ${frame.lookLabel} — ${frame.lookLine}` : `${recipe.title} / 解釈: ${frame.lookLabel}`;
          // EXP-030 session 2: repaint the probe in the same tick, so
          // its `look` segment names the same interpretation as the
          // caption (both read stageState.lookLabel, set just above).
          renderProbeText();
        }
        refresh();
      }
      if (!frame.playing) stop();
    };
    timer = setInterval(tick, 50); tick();
  };
  play.addEventListener("click", () => { if (timer !== undefined) { stop(); report(); } else start(); });
  reset.addEventListener("click", () => {
    stop(); progress = -1; orbitElapsed = 0; Object.assign(orbit, camera);
    view.setCamera(camera); refresh(); showCamera(); report();
  });
  container.addEventListener("pointerdown", () => { if (!stage && recipe.mode === "lift") { stop(); report(); } });
  document.getElementById("capture")!.addEventListener("click", () => {
    try {
      view.forceUpdate();
      const captureFrame = () => {
        view.off("postRender", captureFrame);
        try {
          const canvas = container.querySelector("canvas"); if (!canvas) throw new Error("Canvas unavailable");
          const a = document.createElement("a"); a.href = canvas.toDataURL("image/png");
          a.download = `${recipe.id}-seed${recipe.seed}-v${recipe.codeVersion}-${Math.round(progress * 100)}.png`; a.click();
          status("キャプチャをダウンロードしました");
        } catch (error) { status(`キャプチャ失敗: ${error}`); }
      };
      view.on("postRender", captureFrame);
      view.forceUpdate();
    } catch (error) { status(`キャプチャ失敗: ${error}`); }
  });
  window.addEventListener("pagehide", () => { stop(); if (stage) { stageState.playing = false; stageStarted = false; stageReady = false; } if (cameraTimer !== undefined) clearInterval(cameraTimer); cameraTimer = undefined; });
  window.addEventListener("pageshow", () => {
    progress = fixedProgress ?? -1;
    if (stage) {
      stop(); stageStarted = false; stageReady = true;
      Object.assign(stageState, { playing: false, shotIndex: 0, progress: 0 });
      document.getElementById("stage-caption")?.classList.remove("playing");
      view.setCamera(camera); progress = -1; waterLevel = 0; bandLevel = 100000; frontRadius = -1; frontCentersNow = undefined; frontIntersectionsNow = undefined; auditStepNow = 0; auditGoneThrough = 0; for (const s of auditClassSets) s.clear(); lookIndexNow = 0; lookBlendNow = 0; lookLabelShown = ""; dropElapsedNow = -1; dropCycleNow = 0; dropLandedSet.clear(); dropCaptionShown = ""; corridorPhaseNow = 0; corridorProgressNow = 0; corridorBlockerSet.clear(); corridorHiddenSet.clear(); corridorCaptionShown = ""; recordElapsedNow = -1; recordCycleNow = 0; for (const s of recordClassSets) s.clear(); recordCaptionShown = ""; floorsElapsedNow = -1; floorsCycleNow = 0; floorsAxisNow = "storeys"; floorsLitSet.clear(); floorsCaptionShown = ""; radiusElapsedNow = -1; radiusCenterNow = undefined; radiusLitSet.clear(); radiusEnteredMap.clear(); radiusCaptionShown = ""; usageIndexNow = -1; usageElapsedNow = -1; usageCategoryNow = undefined; usageLitSet.clear(); usageCaptionShown = ""; ruElapsedNow = -1; ruCenterNow = undefined; ruIndexNow = -1; ruPhaseElapsedNow = -1; ruCategoryNow = undefined; ruLitSet.clear(); ruEnteredMap.clear(); ruCaptionShown = ""; rimElapsedNow = -1; rimCenterNow = undefined; rimLegNow = -1; rimLitSet.clear(); rimEnteredMap.clear(); rimCaptionShown = ""; skylineIndexNow = -1; skylineElapsedNow = -1; skylineThresholdNow = undefined; skylineLitSet.clear(); skylineCaptionShown = ""; volumeWeightNow = undefined; volumeLabelNow = undefined; volumePopSet.clear(); volumeCaptionShown = ""; volumeClassCycleNow = undefined; volumeClassElapsedNow = 0; for (const s of volClassSets) s.clear(); for (const s of heightClassSets) s.clear(); vclassPopSet.clear(); volumeClassCaptionShown = ""; calendarIndexNow = -1; calendarKindNow = undefined; calendarLitSet.clear(); calendarCaptionShown = ""; tochoIndexNow = -1; tochoKindNow = undefined; tochoLitSet.clear(); tochoCaptionShown = ""; calendarRidgeCaptionShown = ""; lensRidgeCaptionShown = "";
      // EXP-086: a restored page (bfcache) returns the race to
      // the menu state — the race clock is wall-clock since the
      // click, so a preserved selection would resume mid-cycle
      // at an arbitrary phase. (The EXP-085 flight state has the
      // same latent behaviour and is not reset here; recorded in
      // EXP-086.md as an observed, out-of-scope item.)
      // EXP-091: restore the intro and its full-map visibility together.
      peelStartedAt = 0; peelGoneCountNow = 0; peelUpeelNow = 0; peelCaptionShown = "";
      priceStartedAt = 0; priceManualYear = null; priceCaptionShown = "";
      if (priceMesh) {
        try { priceMesh.ref.setYear(1983); }
        catch (error) { console.warn("price reset unavailable", error); }
      }
      if (priceYearSlider && priceYearLabel) {
        priceYearSlider.value = "1983";
        priceYearLabel.textContent = "1983年";
      }
      if (peelMesh) {
        try { peelMesh.ref.setPeel(0); }
        catch (error) { console.warn("peel reset unavailable", error); }
      }
      raceSel = -1; raceCaptionShown = "";
      raceButtons.forEach((b) => { b.style.background = ""; b.setAttribute("aria-current", "false"); });
      (stageState as any).racePhase = undefined;
      if (waterPlane) {
        waterPlaneLevel = 0;
        try { waterPlane.update({ geodetic: { height: WATER_GROUND_DATUM } } as any); }
        catch (error) { console.warn("water plane reset unavailable", error); }
      }
      if (ringMesh) {
        // EXP-048 SPIKE: hide the ring until the restarted stage's
        // tick publishes the front radius again (frontRadius = -1
        // in the reset chain above is the same state on the
        // buildings' side).
        try { ringMesh.ref.setRadius(-1); }
        catch (error) { console.warn("front ring reset unavailable", error); }
      }
      if (ringMeshB) {
        // EXP-049: the second strike's ring hides with the first.
        try { ringMeshB.ref.setRadius(-1); }
        catch (error) { console.warn("front ring B reset unavailable", error); }
      }
      if (skytreeMesh) {
        // EXP-066: the band hides until the restarted stage's
        // tick publishes the centre again (-1000 = below the
        // foot, the desc's pre-stage dark state).
        try { skytreeMesh.ref.setBand(-1000); }
        catch (error) { console.warn("skytree band reset unavailable", error); }
      }
      for (const m of intersectionMeshes) {
        // EXP-049 session 2: the intersection markers hide until
        // the restarted stage's tick publishes points again.
        try { m.ref.setPoint(0, 0, false); }
        catch (error) { console.warn("front intersection marker reset unavailable", error); }
      }
      refresh();
      if ((window as any).__idle) beginStage();
      return;
    }
    stop(); progress = fixedProgress ?? -1; orbitElapsed = 0; Object.assign(orbit, camera);
    view.setCamera(camera); refresh(); showCamera();
    if (cameraTimer !== undefined) clearInterval(cameraTimer);
    cameraTimer = setInterval(showCamera, 2000);
    status("復帰しました。アニメーションはリセット済み。再生できます（描画は未確認）。");
  });
  cameraTimer = setInterval(showCamera, 2000); showCamera();
  play.disabled = reset.disabled = recipe.mode !== "growth" && recipe.mode !== "lift";
  (document.getElementById("capture") as HTMLButtonElement).disabled = false;
  if (stage) {
    stageReady = true; stageReadyAt = performance.now();
    if ((window as any).__idle) beginStage(); else report();
  } else if (recipe.mode === "lift") start(); else report();
}
main().catch(error => { console.error(error); status(`エラー: ${error?.message ?? error}`); });
