// EXP-072 — the YamanoteLineDesc: 『走る線』draws its lines.
//
// The piece (queue 8, draw 2): over the night fabric of the
// real PLATEAU tilesets, the Yamanote loop is drawn as ONE
// luminous ribbon on its real centreline (src/yamanoteLine.ts —
// OpenStreetMap route relation 1972920, assembled by the gate's
// graph method, resampled to <= 25 m), with the Chuo segment
// (Tokyo -> Shinjuku, relation 9069258 — session 1's carried
// continuity check: 4 legs, 0 fails, 10.17 km) as its one
// radial. Nothing else lights. Pulses travel the lines in
// their real directions: on the ring, direction A is the baked
// travel order (the OUTER loop — Shinagawa -> Osaki -> ... ->
// Tokyo -> Shinagawa) and direction B its reverse (the INNER
// loop); on the Chuo segment A runs Tokyo -> Shinjuku and B
// Shinjuku -> Tokyo. The pulses are a schematic flow, not a
// timetable — the caption says so (the queue's honesty term).
//
// Form: a horizontal ribbon of constant width, floated at a
// constant height over the anchor's tangent plane. The gate
// left the height's placement to be verbalised: OSM ways carry
// no elevation and the real line mixes elevated, at-grade and
// cut sections, so a drape would be a lie of a different kind;
// the piece schematises — the ribbon holds the track's exact
// PLANAR position at one height. Session 1 floated it at 60 m
// (clearance measurement: every building within 25 m of the
// centreline tops at 39.3 m; 99% of buildings within 60 m are
// below 51.9 m — the lab's two censuses, exp032 + exp045).
// Session 2 lowers the piece to 45 m (the recipe's heightM):
// the lowest height that keeps the corridor guarantee — it
// still clears the 25 m band's 39.3 m maximum, with 5.7 m of
// margin — because CHECK 1's float read was dominated by the
// visible air gap over the mostly 10–35 m corridor fabric.
// Taller trackside towers still pierce or occlude the ribbon
// locally — honest geography, not a placement error (and, on
// the western plateau, terrain raises building tops relative
// to the anchor plane, so crossings there are more frequent —
// recorded in EXP-072.md, not hidden).
//
// Occlusion (session 2 diagnosis, from the SDK's source —
// @navaramap/three 0.2.1, CustomRenderPass.render): the pass
// renders the globe scene, then the MRT scene, then the opaque
// scene into ONE G-buffer target with the renderer's autoClear
// off, and under the stage's defaults the globe's depth is NOT
// cleared between them (globe.hideUnderground defaults true
// and globe.transparent is false, so the clearDepth branch is
// not taken). Model features — the tileset buildings — are
// routed into the SAME MRT scene as this mesh
// (event/feature.ts's overlayScene), are opaque there (they
// write depth in the opaque phase), and this ribbon is
// transparent-phase in that same render with depthTest: true:
// a foreground building DOES cut the ribbon. CHECK 1 saw no
// cut in 102 s because the corridor is open by geography —
// beside the track almost nothing reaches the ribbon's height,
// so screen-space crossings are rare, and at the wide framing
// they are sub-visible. The float was the gap and the colour,
// not a missing depth test; depthTest stays ON, depthWrite
// stays OFF (the ribbon never occludes itself at the seam or
// the Chuo crossing).
//
// Geometry: built once on the CPU from the baked centrelines.
// Each vertex pair straddles the centreline along the local
// horizontal perpendicular (aSide = -1 / +1), at the recipe's
// height; aArc carries the vertex's arc length along its line
// (the ring's seam vertex repeats the first point with
// aArc = the full ring length, so the pulse comb interpolates
// across the seam). The fragment shader carves everything:
// a soft cross-profile (full core, feathered shoulders — a
// hard-edged band would alias at the wide framing's ~4 px) and
// the pulse comb: gaussian heads every uSpacing metres,
// travelling with uPhase in BOTH directions (min-distance to
// the nearest head of each comb, so a head's glow wraps the
// comb boundary cleanly). On the open Chuo segment the comb is
// the same law — heads enter and leave at the terminal
// stations, which is where the segment's geometry ends.
//
// Colour — session 2 redesign, DISPLAYED-first (B1's chain C:
// written linear -> exposure 2.125 -> AgX -> sRGB; this shader
// is unlit, so the material gain g = 1 — EXP-069's g = 0.143
// was the lit tileset-tint path's, not this one). Session 1
// wrote the Yamanote green's own linear values (0.502, 0.761,
// 0.255) at base 0.62, trusting hue identity in the WRITTEN
// domain; chain C displays that thread as #bdc8a4 (189, 200,
// 164 — a pale sage-cream) and its head peak as #e5ebd5
// (229, 235, 213 — near-white): exactly CHECK 1's cream read,
// reproduced offline before any change was made. The piece's
// tint is now the colour SOLVED through the chain for a
// displayed target of the line's own green #80c241: written
// (0.023, 0.354, 0) displays as (127, 189, 88) — R/G on target;
// the displayed B sits at AgX's cross-talk floor (the outset
// rotation leaks G into B, and written B is already 0), which
// is recorded rather than chased. At base 1.0 the thread's
// written luminance is 0.26, well under the ccl-bloom
// threshold 0.55, so the thread stays crisp; the head adds
// pulse 1.4 (total x2.4: written luminance 0.62, just over
// the threshold) and displays as (172, 221, 134) — a brighter
// green (displayed G/R 1.7), NOT white: because the solved
// tint is nearly pure green, AgX's highlight desaturation has
// almost no R/B to lift. Robustness: at exposures 1.7–2.4 the
// thread displays (115–133, 180–194, 76–94) — always green.
// The derivation is reproducible:
// ~/workspace/.tmp/exp072s2/derive_color.py + solve_color.py.
// The spike recipe keeps session 1's written tint and levels
// explicitly — its cream display is that take's recorded form.
//
// Placement: the viewer's addMesh anchors the desc geodetically
// at the baked centroid (RAIL_META), terrain-referenced at
// height 0; the geometry's y is the recipe height above that
// tangent plane. Away from the anchor the real terrain varies
// (the western plateau stands ~30 m above the eastern lowland),
// so the ribbon's clearance varies with the city — recorded in
// EXP-072.md, not hidden.
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from "three";
import { CHUO_SEGMENT, YAMANOTE_RING } from "./yamanoteLine";

type YamanoteLineOptions = {
  /** Ribbon float height above the anchor tangent plane, metres. */
  heightM?: number;
  /** Ribbon width, metres. */
  widthM?: number;
  /** Pulse comb spacing, metres (heads per direction). */
  spacingM?: number;
  /** Pulse head glow sigma, metres of arc. */
  sigmaM?: number;
  /** Base thread intensity (whole line, always lit). */
  base?: number;
  /** Pulse head added intensity at its centre. */
  pulse?: number;
  /** Written linear tint (session 2: solved displayed-first
   *  through chain C — see the colour note above). */
  tint?: [number, number, number];
  /** Draw the Chuo segment as well as the ring. */
  chuo?: boolean;
};
type Description = { yamanoteLine?: YamanoteLineOptions };
export type YamanoteLineConfig = MeshConfigWithSelectiveEffect & Description;
type YamanoteLineUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_HEIGHT_M = 60;
const DEFAULT_WIDTH_M = 45;
const DEFAULT_SPACING_M = 4307; // ring length / 8 heads per direction
const DEFAULT_SIGMA_M = 260;
const DEFAULT_BASE = 1;
const DEFAULT_PULSE = 1.4;
// Session 2's solved tint (chain C inversion for a displayed
// #80c241; displays as (127, 189, 88)). Session 1's written
// tint — the linear of #80c241 — survives only as the spike
// recipe's explicit tint.
const DEFAULT_TINT: [number, number, number] = [0.023, 0.354, 0];

const vertexShader = /* glsl */ `
  attribute float aArc; // arc length along the line, metres
  attribute float aSide; // -1 / +1 across the ribbon
  varying float vArc;
  varying float vSide;
  varying vec3 vPosV;
  void main() {
    vArc = aArc;
    vSide = aSide;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vPosV = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

// setupMaterialForMRT appends the G-buffer writes before main()'s
// closing brace, so keep main() last (humo's discipline).
const fragmentShader = /* glsl */ `
  uniform float uPhase; // the pulse comb's travel, metres (0..uSpacing)
  uniform float uSpacing;
  uniform float uSigma;
  uniform float uBase;
  uniform float uPulse;
  uniform vec3 uTint;
  varying float vArc;
  varying float vSide;
  varying vec3 vPosV;
  // Distance from arc s to the nearest head of a comb travelling
  // in +arc (dir = +1) or -arc (dir = -1) direction.
  float headDist(float s, float dir) {
    float d = mod(s - dir * uPhase, uSpacing);
    return min(d, uSpacing - d);
  }
  void main() {
    // The MRT contract (EXP-048): a view-space normal variable
    // must exist for the injected G-buffer write; a flat ribbon
    // takes the derivative normal, as the front ring's disc does.
    vec3 normal = normalize(cross(dFdx(vPosV), dFdy(vPosV)));
    vec3 V = normalize(-vPosV);
    if (dot(normal, V) < 0.0) normal = -normal;
    // Cross-profile: full core, feathered shoulders.
    float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
    // The pulse comb, both directions: gaussian heads over the
    // arc, sigma in metres. The two combs are the line's two
    // real directions (outer / inner on the ring; down / up on
    // the Chuo segment).
    float gA = exp(-pow(headDist(vArc, 1.0) / uSigma, 2.0));
    float gB = exp(-pow(headDist(vArc, -1.0) / uSigma, 2.0));
    float intensity = (uBase + uPulse * (gA + gB)) * edge;
    // Additive blending: black adds nothing — but the base keeps
    // the whole thread lit, so nothing here is ever black by
    // design; the discard only skips the feather's zero tail.
    if (intensity <= 0.003) discard;
    gl_FragColor = vec4(uTint * intensity, 1.0);
  }
`;

/** Append one line's ribbon strip to the geometry arrays.
 *  pts: flat ENU pairs relative to the anchor. closed: wrap the
 *  seam with a duplicated first vertex at arc = total length. */
function appendStrip(
  pts: number[], closed: boolean, heightM: number, halfWidthM: number,
  position: number[], arc: number[], side: number[], index: number[],
): void {
  const n = pts.length / 2;
  const base = position.length / 3;
  // Arc length at each source vertex.
  const cum = [0];
  for (let i = 1; i < n; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i * 2] - pts[(i - 1) * 2], pts[i * 2 + 1] - pts[(i - 1) * 2 + 1]));
  }
  if (closed) cum.push(cum[n - 1] + Math.hypot(pts[0] - pts[(n - 1) * 2], pts[1] - pts[(n - 1) * 2 + 1]));
  const rows = closed ? n + 1 : n;
  for (let r = 0; r < rows; r++) {
    const i = r % n;
    const pIdx = closed ? (i - 1 + n) % n : Math.max(0, i - 1);
    const nIdx = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    const dx = pts[nIdx * 2] - pts[pIdx * 2];
    const dz = pts[nIdx * 2 + 1] - pts[pIdx * 2 + 1];
    const len = Math.max(1e-9, Math.hypot(dx, dz));
    // Perpendicular in the ENU plane: (-dz, dx) — then ENU ->
    // the SDK tangent frame (x = -east, z = +north).
    const pe = -dz / len, pn = dx / len;
    const e = pts[i * 2], nn = pts[i * 2 + 1];
    for (const s of [-1, 1]) {
      const ee = e + pe * halfWidthM * s;
      const nnn = nn + pn * halfWidthM * s;
      position.push(-ee, heightM, nnn);
      arc.push(cum[r]);
      side.push(s);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    const a = base + r * 2, b = a + 1, c = a + 2, d = a + 3;
    index.push(a, b, c, b, d, c);
  }
}

export class YamanoteLineDesc extends MeshDescWithSelectiveEffect<YamanoteLineConfig, YamanoteLineUpdate, Mesh> {
  private config: YamanoteLineConfig;
  private phase = { value: 0 };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: YamanoteLineConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The pulse driver: the stage tick hands this the SAME comb
   *  phase stage.ts's linePulseAt publishes for the frame (the
   *  ridge's setExtrude pattern — one number per tick, the
   *  geometry never changes). */
  setPulse(phaseM: number): void {
    this.phase.value = phaseM;
  }

  createMesh() {
    const o = this.config.yamanoteLine ?? {};
    const heightM = o.heightM ?? DEFAULT_HEIGHT_M;
    const halfWidthM = (o.widthM ?? DEFAULT_WIDTH_M) / 2;
    const position: number[] = [];
    const arc: number[] = [];
    const side: number[] = [];
    const index: number[] = [];
    appendStrip(YAMANOTE_RING, true, heightM, halfWidthM, position, arc, side, index);
    if (o.chuo) appendStrip(CHUO_SEGMENT, false, heightM, halfWidthM, position, arc, side, index);

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute("aArc", new BufferAttribute(new Float32Array(arc), 1));
    geometry.setAttribute("aSide", new BufferAttribute(new Float32Array(side), 1));
    geometry.setIndex(index);

    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uPhase: this.phase,
        uSpacing: { value: o.spacingM ?? DEFAULT_SPACING_M },
        uSigma: { value: o.sigmaM ?? DEFAULT_SIGMA_M },
        uBase: { value: o.base ?? DEFAULT_BASE },
        uPulse: { value: o.pulse ?? DEFAULT_PULSE },
        uTint: { value: new Vector3(...(o.tint ?? DEFAULT_TINT)) }, // written tint (session 2: solved for the DISPLAYED Yamanote green — see the colour note)
      },
      side: DoubleSide,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: true, // the ribbon sits INTO the city: foreground fabric occludes it honestly
    });
    // Selective bloom: the ridge/ring wiring verbatim — the
    // shader's colour is written to the emissive buffer as-is,
    // so the pulse heads (over the 0.55 threshold) bloom while
    // the base thread (below it) stays crisp.
    material.defines.USE_SELECTIVE_EFFECT = 1;
    material.userData.uEffectIdsMask = { value: 0 };
    material.uniforms.uEffectIdsMask = material.userData.uEffectIdsMask;
    material.uniforms.uEmissiveColor = { value: new Vector3() };
    material.uniforms.uEmissiveIntensity = { value: 1 };
    setupMaterialForMRT(material);
    this.material = material;

    const mesh = new Mesh(geometry, material);
    // The ribbon spans 13.7 km from the anchor: skip bounds
    // culling (the ridge's discipline).
    mesh.frustumCulled = false;
    // Draw late among transparents, over the night fabric.
    mesh.renderOrder = 10;
    return mesh;
  }

  override onDestroy(): void {
    super.onDestroy();
    this.material?.dispose();
  }
}
