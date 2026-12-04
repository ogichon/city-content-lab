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
// PLANAR position at one height. Session 1's clearance
// measurement (the lab's two censuses, exp032 Chiyoda+Chuo and
// exp045 Shinjuku, per-building heights): every building within
// 25 m of the centreline tops at 39.3 m, and 99% of buildings
// within 60 m are below 51.9 m — the recipe's 60 m ribbon
// clears the corridor's own fabric, sits inside the trackside
// height band (median 12.5 m, p90 33.2 m) instead of above the
// tower skyline, and is pierced only where a genuinely taller
// trackside tower stands (a handful in the census fields) —
// honest geography, not a placement error. Depth test is ON:
// foreground fabric occludes the far arc exactly as the city
// occludes the real line, which is what keeps the raised
// ribbon from reading as a floating overlay (the spike's
// condition 2); depth write is OFF (the ribbon never occludes
// itself at the seam or the Chuo crossing).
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
// Colour: the Yamanote green (0x80c241, the line's own colour)
// — identity by hue, separated from the night fabric by value.
// The base intensity (recipe: 0.62) keeps the whole line lit
// as a continuous luminous thread BELOW the ccl-bloom
// threshold 0.55 in emissive luminance (~0.42), so the thread
// itself stays crisp; a pulse head adds up to 1.5, taking the
// head's emissive luminance to ~1.4 — the heads bloom, the
// thread does not. Values are the shader's written values; the
// displayed result is the CHECK's to judge (EXP-067's lesson:
// written != displayed — the criteria are registered in
// displayed terms in EXP-072.md).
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
const DEFAULT_BASE = 0.62;
const DEFAULT_PULSE = 1.5;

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
        uTint: { value: new Vector3(0.502, 0.761, 0.255) }, // 0x80c241, the Yamanote green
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
