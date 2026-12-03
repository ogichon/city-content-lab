// EXP-066 — the SkytreePointsDesc: R3『視線の帯』draws its tower.
//
// The piece (queue 6, draw 2): a band of light climbs the Tokyo
// Skytree's MEASURED heights, and only the LED points inside the
// band light. The points are the tower's real surface — 9,000
// points sampled area-uniformly from the real LOD3 mesh
// (src/skytreePoints.ts; PLATEAU 2025 Sumida LOD3, single
// feature, EXP-064's filter spec), so the lit slice at any
// moment is the tower's true cross-section at that height: the
// triangular lattice foot, the two observation decks' rings,
// the tapering shaft, the antenna. Swap the tower and the skin
// itself changes — that is the piece's PLATEAU necessity.
//
// EXP-064's question #1 — can the proven MeshDesc mechanism
// class host POINTS, or does a dedicated path have to be built?
// Answer (this file): the mechanism extends. createMesh()
// returns a THREE.Points (the SDK's factory contract names
// Points explicitly), the selective-bloom wiring is the ridge /
// front-ring form verbatim (MeshDescWithSelectiveEffect +
// setupMaterialForMRT, USE_SELECTIVE_EFFECT, the uEffectIdsMask
// / uEmissiveColor / uEmissiveIntensity uniforms), and the stage
// tick drives ONE number (the band's centre height, stage.ts's
// gazeBandAt) through setBand() — the ridge's setExtrude / the
// ring's setRadius pattern. Exactly ONE extension beyond the
// proven form was needed: the base class's updateEffectIdsMask
// gates on `instanceof Mesh` (SDK 0.2.1 source), so a Points
// object's material would keep mask 0 and the ccl-bloom pass
// would never select its pixels. The base class documents the
// override point ("Override this for non-standard mesh
// structures"); this desc overrides it to write the computed
// mask onto its own material regardless of object type.
//
// Geometry: built once on the CPU from the baked dataset. The
// dataset's ENU frame (x = east, y = north, z = up) is converted
// to the SDK geodetic tangent frame (+X = West, +Y = Up,
// +Z = North — the aggregation scripts' convention: x = -east,
// z = +north), and each point is lifted +0.4 m along its surface
// normal (humo Day 5's recorded offset, the dataset README's
// render-side instruction) so the skin floats just off the
// surface it was sampled from. aHeight carries the point's TRUE
// surface height (unlifted dataset z) — the band tests measured
// height, never the lifted position.
//
// Shading: a point lights only inside the band — full inside
// uBandHalf of the centre, feathering to zero across uFeather
// beyond it (a hard-edged band would alias against the ~2.9 m
// point spacing; the feather is the band's soft shoulder, the
// lit SET is still decided by height alone). Each point also
// fades by its surface normal's facing: the camera-side skin is
// full, the far side falls to 0.07 — the tower reads as a skin
// with a volume, not as a double-density cloud (the normals are
// the dataset's own, carried for exactly this). Sprites are
// soft discs (radial falloff in gl_PointCoord, discard outside),
// sized in world metres (uSizeM) through the lab's calibrated
// camera (projCal: tanV = tan(22.5 deg) / 1.25 — uProjFactor =
// drawingBufferHeight / (2 x tanV)); 3.6 m discs against the
// 2.87 m grid-equivalent spacing overlap slightly, so a lit
// slice reads as a continuous skin rather than dotted noise
// (EXP-064 question #2 is the Chrome CHECK's to settle).
//
// Colour: one cool LED white (0xd7e6ff), peak 1.2 —
// session 1 peaked at 1.9 (the front-ring order) and
// CHECK 1 found the band's core blown to solid white: at
// the session-1 distances the 3.6 m discs overlapped
// heavily in screen space, and additive stacking of
// several disc cores multiplied the peak locally until
// the slice's shape drowned. 1.2 keeps a single disc's
// core at ~2.2x the ccl-bloom threshold 0.55 (the halo
// stays tight) and leaves headroom for the deck zones'
// stacking, so individual discs stay distinguishable as
// a skin. Session 2's closer framing (the discs are
// ~1.4x larger on screen) does the rest. (EXP-027's
// failure was a whole emissive SURFACE; EXP-064 question
// #3 — points + bloom instead — is likewise the CHECK's
// to settle.) EXP-070 session 2 (its CHECK 1: the residue
// ghost did not read as a body at 230 m, the halo still
// ran 1.7-2.0x the core) lowers the peak again through the
// recipe (0.7) and the band sprite (2.6 m), raises the
// residue floor to 0.12 and gives the residue its own
// larger disc (residueSizeM 5.0 m) — all recipe-side
// opt-ins; this desc's defaults are untouched, so
// EXP-066's rendering is unchanged. Additive blending, depth test ON (the
// skin must sit into the terrain/photo ground honestly),
// depth write OFF (points never occlude each other; the
// facing fade does the skin's work).
//
// Placement: the viewer's addMesh anchors the desc geodetically
// at the tower's true position (SKYTREE_META lon/lat),
// terrain-referenced at height 0 — the foot's geoid height
// (~0.28 m; the -36.7 m ellipsoid->geoid correction is carried
// in SKYTREE_META and absorbed by the terrain reference, per
// the dataset README: the correction belongs to the origin's
// absolute height, never to point z). Sumida has NO viewer
// tileset: the composition is this point tower over the photo
// ground and terrain, nothing else (queue-6 constraint 5: no
// new elements beyond the point desc and the Sumida framing).
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from "three";
import { SKYTREE_META, SKYTREE_NORMALS, SKYTREE_POINTS } from "./skytreePoints";

type SkytreePointsOptions = {
  /** Band half-thickness, metres of height (full light inside). */
  bandHalfM?: number;
  /** Band feather, metres beyond the half-thickness to zero. */
  featherM?: number;
  /** Peak intensity at a sprite's core (default PEAK). EXP-070
   *  lowers it to 0.9 — its bloom-suppression spec. */
  peak?: number;
  /** Sprite diameter in world metres (default POINT_SIZE_M).
   *  EXP-070 lowers it to 3.0 m — at its 230 m tracking
   *  distance the sprites then barely overlap, so additive
   *  stacking no longer inflates the band's core. */
  sizeM?: number;
  /** Whole-tower residue floor (default 0 = EXP-066's total
   *  darkness outside the band). EXP-070 sets 0.03: every
   *  point keeps at least this fraction of light (times the
   *  same facing fade), so the lit slice stays connected to
   *  a ghost of the body and the held dark keeps the ghost.
   *  0.03 sits far below the ccl-bloom threshold 0.55, so the
   *  residue never blooms — the threshold separates it from
   *  the band without any mask-side special case. */
  floor?: number;
  /** Sprite diameter for OUT-OF-BAND points only (default:
   *  the resolved sizeM, so the residue wears the band's own
   *  disc and behaviour is unchanged). EXP-070 session 2
   *  sets 5.0 m against the band's 2.6 m: at the 230 m
   *  tracking distance the residue discs (~33 px) overlap
   *  the ~19 px point spacing and the ghost reads as a
   *  continuous skin instead of isolated dots. The vertex
   *  shader mixes between the two sizes by the band factor,
   *  so the feather zone interpolates and the band's edge
   *  keeps a soft residue shoulder. */
  residueSizeM?: number;
};
type Description = { skytreePoints?: SkytreePointsOptions };
export type SkytreePointsConfig = MeshConfigWithSelectiveEffect & Description;
type SkytreePointsUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_BAND_HALF_M = 55;
const DEFAULT_FEATHER_M = 25;
/** Outward lift along the surface normal, metres (humo Day 5). */
const LIFT_M = 0.4;
/** Sprite diameter in world metres (dataset spacing ~2.87 m). */
const POINT_SIZE_M = 3.6;
/** Peak intensity at a sprite's core (session 2: 1.9 -> 1.2,
 *  CHECK 1's blown-white core; see the header). */
const PEAK = 1.2;
/** Far-side residue: the skin's volume stays faintly readable. */
const FAR_SIDE = 0.07;
/** projCal's calibrated tanV (EXP-054): tan(22.5 deg) / 1.25. */
const TAN_V_CAL = Math.tan((22.5 * Math.PI) / 180) / 1.25;

/** uProjFactor for the CURRENT drawing buffer: gl_PointSize =
 *  sizeM x uProjFactor / depth gives a sprite of sizeM world
 *  metres under the calibrated camera. Read from the window at
 *  call time (the stage canvas is fullscreen); onResize simply
 *  re-reads it, so the desc never has to guess whether the
 *  callback's height is CSS or device pixels. */
function currentProjFactor(): number {
  const h = (typeof window !== "undefined" ? window.innerHeight : 900) * (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  return h / (2 * TAN_V_CAL);
}

const vertexShader = /* glsl */ `
  attribute float aHeight; // the point's true surface height, metres above the foot
  attribute vec3 aNormal; // dataset surface normal, SDK tangent frame
  uniform float uBandCenter; // the band's centre height, metres; off-tower = dark
  uniform float uBandHalf;
  uniform float uFeather;
  uniform float uFloor; // whole-tower residue floor (0 = EXP-066's total dark)
  uniform float uSizeM;
  uniform float uResidueSizeM; // sprite size outside the band (defaults to uSizeM)
  uniform float uProjFactor;
  varying float vIntensity;
  varying vec3 vNormalV;
  varying vec3 vPosV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vPosV = mv.xyz;
    vNormalV = normalMatrix * aNormal;
    // The band: full inside the half-thickness, feathered to
    // zero across the feather beyond it. Height alone decides.
    float d = abs(aHeight - uBandCenter);
    float inBand = 1.0 - smoothstep(uBandHalf, uBandHalf + uFeather, d);
    // The skin: camera-facing surface full, far side to a
    // residue — one tower, read as a surface, not a cloud.
    vec3 V = normalize(-mv.xyz);
    float facing = dot(normalize(vNormalV), V);
    float faceFade = mix(${FAR_SIDE.toFixed(2)}, 1.0, smoothstep(-0.15, 0.35, facing));
    // The residue floor (EXP-070): max(band, floor) x the
    // SAME facing fade — the ghost is the camera-side skin
    // only (the far side's floor x 0.07 falls under the
    // fragment discard, so the ghost never doubles into a
    // cloud). At floor 0 this is EXP-066's law unchanged.
    vIntensity = max(inBand, uFloor) * faceFade;
    // The residue wears its own (larger) disc: the size mixes
    // by the same band factor, so a point shrinks to the
    // band's crisp disc as the band reaches it and swells
    // back into the ghost's soft skin behind it. With
    // uResidueSizeM == uSizeM (every recipe before EXP-070
    // session 2) this is the old single-size law unchanged.
    float sizeHere = mix(uResidueSizeM, uSizeM, inBand);
    gl_PointSize = clamp(sizeHere * uProjFactor / max(1.0, -mv.z), 1.0, 64.0);
    gl_Position = projectionMatrix * mv;
  }
`;

// setupMaterialForMRT appends the G-buffer writes before main()'s
// closing brace, so keep main() last (humo's discipline).
const fragmentShader = /* glsl */ `
  uniform vec3 uTint;
  uniform float uPeak;
  varying float vIntensity;
  varying vec3 vNormalV;
  varying vec3 vPosV;
  void main() {
    // The MRT contract (EXP-048): the injected G-buffer write
    // references a view-space "normal" — here the point's own
    // dataset normal, flipped to the viewer (a truer surface
    // than any derivative over a sprite could give).
    vec3 normal = normalize(vNormalV);
    vec3 V = normalize(-vPosV);
    if (dot(normal, V) < 0.0) normal = -normal;
    // Soft disc: full at the core, gone at the rim; fragments
    // with nothing to add are discarded, so unlit points cost
    // no blend and leave no square edge anywhere.
    vec2 pc = gl_PointCoord - vec2(0.5);
    float r2 = dot(pc, pc) * 4.0; // 0 at the centre, 1 at the rim
    float disc = 1.0 - smoothstep(0.55, 1.0, r2);
    float a = vIntensity * disc;
    if (a <= 0.003) discard;
    // Additive: black adds nothing, so the tower outside the
    // band is invisible without any draw-side state.
    gl_FragColor = vec4(uTint * (uPeak * a), 1.0);
  }
`;

export class SkytreePointsDesc extends MeshDescWithSelectiveEffect<SkytreePointsConfig, SkytreePointsUpdate, Points> {
  private config: SkytreePointsConfig;
  private bandCenter = { value: -1000 }; // below the foot: dark until the tick publishes
  private projFactor = { value: currentProjFactor() };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: SkytreePointsConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The band driver: the stage tick hands this the SAME band
   *  centre stage.ts's gazeBandAt publishes for the frame (the
   *  ridge's setExtrude / the ring's setRadius pattern — one
   *  number per tick, the geometry never changes). A centre
   *  outside [minZ - half - feather, maxZ + half + feather]
   *  lights nothing: the pre-stage / reset state is -1000. */
  setBand(centerM: number): void {
    this.bandCenter.value = centerM;
  }

  /** The ONE extension beyond the ridge/ring form (see the
   *  header): the base implementation writes the mask only when
   *  the raw object is a three Mesh; a Points object would keep
   *  mask 0 and ccl-bloom would never select its pixels. The
   *  mask computation itself is the base's own (the context
   *  registry over this desc's effect ids). */
  protected override updateEffectIdsMask(): void {
    const registry = (this.ctx as any).selectiveEffectRegistry;
    if (!registry || !this.material) return;
    const mask = this._effectIds.length > 0 ? registry.computeMask(this._effectIds) : 0;
    const slot = this.material.userData.uEffectIdsMask as { value: number } | undefined;
    if (slot) slot.value = mask;
  }

  override onResize(_width: number, _height: number): void {
    this.projFactor.value = currentProjFactor();
  }

  createMesh() {
    const bandHalfM = this.config.skytreePoints?.bandHalfM ?? DEFAULT_BAND_HALF_M;
    const featherM = this.config.skytreePoints?.featherM ?? DEFAULT_FEATHER_M;
    const count = SKYTREE_META.count;
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const height = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const e = SKYTREE_POINTS[i * 3], n = SKYTREE_POINTS[i * 3 + 1], u = SKYTREE_POINTS[i * 3 + 2];
      const ne = SKYTREE_NORMALS[i * 3], nn = SKYTREE_NORMALS[i * 3 + 1], nu = SKYTREE_NORMALS[i * 3 + 2];
      // Lift +0.4 m along the normal (ENU), then ENU -> the SDK
      // tangent frame: x = -east, y = up, z = +north.
      position.set([-(e + LIFT_M * ne), u + LIFT_M * nu, n + LIFT_M * nn], i * 3);
      normal.set([-ne, nu, nn], i * 3);
      height[i] = u;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("aNormal", new BufferAttribute(normal, 3));
    geometry.setAttribute("aHeight", new BufferAttribute(height, 1));

    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uBandCenter: this.bandCenter,
        uBandHalf: { value: bandHalfM },
        uFeather: { value: featherM },
        uFloor: { value: this.config.skytreePoints?.floor ?? 0 },
        uSizeM: { value: this.config.skytreePoints?.sizeM ?? POINT_SIZE_M },
        uResidueSizeM: { value: this.config.skytreePoints?.residueSizeM ?? this.config.skytreePoints?.sizeM ?? POINT_SIZE_M },
        uProjFactor: this.projFactor,
        uTint: { value: new Vector3(0.843, 0.902, 1.0) }, // 0xd7e6ff, one cool LED white
        uPeak: { value: this.config.skytreePoints?.peak ?? PEAK },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: true, // the skin sits into the ground honestly; points never write (the facing fade does the skin's work)
    });
    // Selective bloom: the ridge/ring wiring verbatim — the
    // shader's colour is written to the emissive buffer as-is.
    material.defines.USE_SELECTIVE_EFFECT = 1;
    material.userData.uEffectIdsMask = { value: 0 };
    material.uniforms.uEffectIdsMask = material.userData.uEffectIdsMask;
    material.uniforms.uEmissiveColor = { value: new Vector3() };
    material.uniforms.uEmissiveIntensity = { value: 1 };
    setupMaterialForMRT(material);
    this.material = material;

    const points = new Points(geometry, material);
    // The skin spans 635 m from the anchor: skip bounds culling
    // (the ridge's discipline).
    points.frustumCulled = false;
    // Draw late among transparents, over the photo ground.
    points.renderOrder = 10;
    return points;
  }

  override onDestroy(): void {
    super.onDestroy();
    this.material?.dispose();
  }
}
