// EXP-073 — the EditSparksDesc: 『編集の火花』draws its year.
//
// The piece (queue 8, draw 3): one year of OpenStreetMap edits
// in the EXP-039 field (Tokyo Station centre, radius 2,800 m)
// replayed over the real PLATEAU fabric — each edit a spark
// that flashes at its real position and decays. The rule is
// the gate's one line: 光るのは、地図が書き換えられた場所だけ
// (only the places where the map was rewritten light up). The
// sparks are the gate's saved augmented-diff extracts baked by
// scripts/build_edit_sparks.py (src/editSparks.ts): 25,949
// HUMAN edits — the dedicated PLATEAU import account's 15,627
// in-field edits are excluded by the bake and disclosed in
// the caption (the gate's binding condition; an unseparated
// piece would claim a human geography that is 37.6% machine
// import). Relation edits (1,527 human) carry no position in
// the saved extracts and are likewise excluded, counted in
// EDIT_SPARK_META.
//
// The mechanism is EXP-066's, extended the same way: a
// THREE.Points hosted by MeshDescWithSelectiveEffect, the
// selective-bloom wiring verbatim, and the base class's
// documented override point used for the effect-ids mask (a
// Points object would otherwise keep mask 0). What the tick
// drives is ONE number — the replay time (stage.ts's
// sparkClockAt) — through setTime(); each point's birth is a
// baked attribute (aBirth, the edit's real timestamp mapped
// linearly: the year -> the loop's 30 s), and the vertex
// shader's whole law is age = uTime - aBirth, intensity =
// exp(-age / uTau) for age >= 0. Nothing else moves.
//
// Type is NOT encoded. create / modify / delete wear the same
// spark: the lab's rule is that interpretations separate by
// structure, never by hue families, and a second structural
// channel (size, shape) for edit kind would make the flash
// carry a legend the piece does not need — its claim is
// WHERE and WHEN the map is written, not what kind of edit
// wrote it. The type split is published in EDIT_SPARK_META
// and the experiment record instead.
//
// Placement: the points float at the recipe's uniform heightM
// (60 m) over their real ground positions — a schematisation
// of exactly the EXP-072 kind (the data carries no height for
// an edit; the height is the piece's display layer). 60 m
// clears the field's typical fabric so a spark sits just over
// its own rooftop; the Marunouchi towers still cut sparks
// honestly at grazing angles (depth test ON — EXP-072 CHECK 2
// counted that occlusion a proof, not a defect). Depth write
// OFF (points never occlude each other). Additive blending:
// black adds nothing, so the field between flashes is the
// real night city, untouched.
//
// Colour: ONE warm amber, designed DISPLAYED-first through
// B1's chain C (the EXP-072 session-2 method; emissive path,
// g = 1, exposure 2.125). The written tint (1.2, 0.22, 0) at
// the recipe's peak 1.5 writes luminance 0.619 — just over
// the ccl-bloom threshold 0.55, so a fresh spark's core
// blooms lightly and displays hot pale gold (251, 198, 153);
// as the disc falloff and the decay multiply it down, the
// SAME written colour displays through amber (218, 144, 91
// at x0.45) to deep burnt orange (158, 81, 31 at x0.12) —
// the chain grades core -> fringe -> tail, no second colour
// is authored. Derivation: ~/workspace/.tmp/exp073s1/
// solve_spark_color.py + scan2.py.
//
// Session 2 (CHECK 1's blob): the sprite size and the peak
// are no longer fixed at the authored values — the tick also
// hands the desc the frame's VIEW values (setView), computed
// by stage.ts's sparkViewAt from the camera distance. At the
// wide distance the view values ARE the authored ones; in
// the station close shot the sprite shrinks in proportion to
// distance (constant screen size, 45 m -> 16.1 m) and the
// peak drops to the recipe's closePeak (1.25, written
// luminance 0.495 — under the bloom threshold, core (247,
// 190, 143)), so the hotspot's sparks stay individuals with
// their decay contours instead of summing into one bloomed
// mass. The data, the clock and the wide shot are untouched.
//
// Sprites are soft discs sized in world metres through the
// calibrated camera (projCal: tanV = tan(22.5 deg) / 1.25 —
// the Skytree desc's uProjFactor discipline, verbatim).
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from "three";
import { EDIT_SPARK_META, SPARK_BIRTH, SPARK_POSITIONS } from "./editSparks";

type EditSparksOptions = {
  /** Uniform display height of the spark layer, metres. */
  heightM?: number;
  /** Sprite diameter in world metres. */
  sizeM?: number;
  /** Exponential decay constant, replay seconds. */
  tauSec?: number;
  /** Peak intensity multiplier at a spark's birth. */
  peak?: number;
  /** Written linear tint (solved displayed-first, chain C). */
  tint?: [number, number, number];
};
type Description = { editSparks?: EditSparksOptions };
export type EditSparksConfig = MeshConfigWithSelectiveEffect & Description;
type EditSparksUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_HEIGHT_M = 60;
const DEFAULT_SIZE_M = 45;
const DEFAULT_TAU_SEC = 0.6;
const DEFAULT_PEAK = 1.5;
const DEFAULT_TINT: [number, number, number] = [1.2, 0.22, 0];
/** projCal's calibrated tanV (EXP-054): tan(22.5 deg) / 1.25. */
const TAN_V_CAL = Math.tan((22.5 * Math.PI) / 180) / 1.25;

/** uProjFactor for the CURRENT drawing buffer (the Skytree
 *  desc's discipline, verbatim): gl_PointSize = sizeM x
 *  uProjFactor / depth gives a sprite of sizeM world metres
 *  under the calibrated camera. */
function currentProjFactor(): number {
  const h = (typeof window !== "undefined" ? window.innerHeight : 900) * (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  return h / (2 * TAN_V_CAL);
}

const vertexShader = /* glsl */ `
  attribute float aBirth; // the edit's timestamp as replay seconds in [0, loopSec)
  uniform float uTime; // the replay clock, seconds (stage.ts's sparkClockAt)
  uniform float uTau; // decay constant, seconds
  uniform float uSizeM;
  uniform float uProjFactor;
  varying float vIntensity;
  varying vec3 vNormalV;
  varying vec3 vPosV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vPosV = mv.xyz;
    // Sparks have no surface of their own: the MRT normal is
    // the world up, in view space (the fragment flips it to
    // the viewer, the Skytree desc's form).
    vNormalV = normalMatrix * vec3(0.0, 1.0, 0.0);
    // The whole law: a spark is born at its edit's real
    // timestamp and decays exponentially. Before its birth
    // (and after the loop wraps past it) it is dark.
    float age = uTime - aBirth;
    vIntensity = age >= 0.0 ? exp(-age / uTau) : 0.0;
    gl_PointSize = clamp(uSizeM * uProjFactor / max(1.0, -mv.z), 1.0, 64.0);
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
    // references a view-space "normal" — here the world up,
    // flipped to the viewer.
    vec3 normal = normalize(vNormalV);
    vec3 V = normalize(-vPosV);
    if (dot(normal, V) < 0.0) normal = -normal;
    // Soft disc: full at the core, gone at the rim; fragments
    // with nothing to add are discarded, so unborn and spent
    // sparks cost no blend and leave no square edge anywhere.
    vec2 pc = gl_PointCoord - vec2(0.5);
    float r2 = dot(pc, pc) * 4.0; // 0 at the centre, 1 at the rim
    float disc = 1.0 - smoothstep(0.55, 1.0, r2);
    float a = vIntensity * disc;
    if (a <= 0.003) discard;
    // Additive: black adds nothing, so the city between
    // flashes is the real fabric, untouched.
    gl_FragColor = vec4(uTint * (uPeak * a), 1.0);
  }
`;

export class EditSparksDesc extends MeshDescWithSelectiveEffect<EditSparksConfig, EditSparksUpdate, Points> {
  private config: EditSparksConfig;
  private time = { value: -1000 }; // before the year: dark until the tick publishes
  private sizeM = { value: DEFAULT_SIZE_M }; // createMesh seeds the authored value; setView rides it per tick
  private peak = { value: DEFAULT_PEAK };
  private projFactor = { value: currentProjFactor() };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: EditSparksConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The replay driver: the stage tick hands this the SAME
   *  replay seconds stage.ts's sparkClockAt publishes for the
   *  frame (the ridge's setExtrude / the line's setPulse
   *  pattern — one number per tick, the geometry never
   *  changes). */
  setTime(sec: number): void {
    this.time.value = sec;
  }

  /** The session-2 view driver: the frame's distance-aware
   *  sprite size and peak (stage.ts's sparkViewAt, published
   *  as frame.sparkSizeM / frame.sparkPeak). One pair of
   *  numbers per tick, like setTime; the geometry and the
   *  birth attribute never change. */
  setView(sizeM: number, peak: number): void {
    this.sizeM.value = sizeM;
    this.peak.value = peak;
  }

  /** The ONE extension beyond the ridge/ring form (EXP-066's
   *  finding): the base implementation writes the mask only
   *  when the raw object is a three Mesh; a Points object
   *  would keep mask 0 and ccl-bloom would never select its
   *  pixels. The mask computation itself is the base's own. */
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
    const o = this.config.editSparks ?? {};
    const heightM = o.heightM ?? DEFAULT_HEIGHT_M;
    const count = EDIT_SPARK_META.count;
    const position = new Float32Array(count * 3);
    const birth = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const e = SPARK_POSITIONS[i * 2], n = SPARK_POSITIONS[i * 2 + 1];
      // ENU -> the SDK tangent frame: x = -east, y = up, z = +north.
      position.set([-e, heightM, n], i * 3);
      birth[i] = SPARK_BIRTH[i];
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("aBirth", new BufferAttribute(birth, 1));

    const tint = o.tint ?? DEFAULT_TINT;
    this.sizeM.value = o.sizeM ?? DEFAULT_SIZE_M;
    this.peak.value = o.peak ?? DEFAULT_PEAK;
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: this.time,
        uTau: { value: o.tauSec ?? DEFAULT_TAU_SEC },
        uSizeM: this.sizeM,
        uProjFactor: this.projFactor,
        uTint: { value: new Vector3(tint[0], tint[1], tint[2]) },
        uPeak: this.peak,
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: true, // the layer sits into the fabric honestly; taller towers cut it (EXP-072's contract)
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
    // The field spans 5.6 km from the anchor: skip bounds
    // culling (the ridge's discipline).
    points.frustumCulled = false;
    // Draw late among transparents, over the fabric.
    points.renderOrder = 10;
    return points;
  }

  override onDestroy(): void {
    super.onDestroy();
    this.material?.dispose();
  }
}
