// EXP-088 — the FarRouteDesc: 『遠さの極地』draws its route.
//
// The piece (the EXP-088 gate's design, EXP-088.md): from
// Tokyo Station, the real DRIVE route to the farthest named
// place by road — Minamiaiki-mura Mikawa-Tachihara, 224.5 km
// of road against a 106.5 km straight line — is DRAWN at
// regional scale over the photo basemap, against the full
// straight-line GHOST that is laid down first. The ghost ends
// at the destination; the drawn route passes the ghost's
// whole length with ~118 km still to go (the climax, driven
// by stage.ts's farCameraAt / farTimelineAt), then keeps
// winding through the mountains to the same point.
//
// Form: two horizontal ribbons sharing one geometry — the
// route (aKind 0, warm gold, the EXP-077 solved tint) and the
// ghost (aKind 1, pale blue, faint) — plus two marker discs:
// the start (aKind 2, at the route's first vertex) and the
// destination (aKind 3, at its last). Every vertex rides the
// bake's staging profile (src/farRoute.ts's hs / ghostHs:
// terrain + 300 m clearance - the tangent frame's curvature
// drop, Lipschitz-smoothed), so the lines clear the real
// terrain the stage renders. depthTest ON (foreground fabric
// and terrain occlude honestly), depthWrite OFF.
//
// Staging (driven through setDraw by the viewer's tick): the
// ghost stands in full from the first frame at ghostBase.
// The route exists only up to the progressive frontier
// uDrawM — beyond it, nothing (the discard is the band's only
// hard edge and the head glow sits on it, the EXP-085
// discipline); behind the frontier the route reads full with
// a bright head band at the frontier itself. uGhostDim drops
// the ghost once the head has covered its length (the ghost
// has been beaten; it stays visible, demoted), and uBeat
// (0..1, the beat phase's pulse) swells the destination disc
// during the climax hold and the arrival hold.
//
// Colour — DISPLAYED-first (B1 chain C, the EXP-072 unlit
// path): the route tint is EXP-077's solved warm gold
// (written (1.0, 0.227, 0), displaying as (236, 179, 125));
// the ghost tint is a pale steel blue written for a low base,
// so at ghostBase it reads as a faint cool line against the
// gold. Written luminances keep both bases under the 0.55
// bloom threshold; only the head band's peak crosses it.
//
// Placement: the viewer's addMesh anchors the desc
// geodetically at the baked anchor (FAR_META — Tokyo
// Station), terrain-referenced at height 0; each vertex's y
// is its staging-profile height above that tangent plane.
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from "three";
import { FAR_ROUTE } from "./farRoute";

type FarRouteOptions = {
  /** Route ribbon width, metres. */
  widthM?: number;
  /** Ghost ribbon width, metres. */
  ghostWidthM?: number;
  /** Ghost intensity before the head covers its length. */
  ghostBase?: number;
  /** Start marker disc radius, metres. */
  startDiscM?: number;
  /** Destination marker disc radius, metres. */
  destDiscM?: number;
  /** Written linear tints (solved displayed-first — see the
   *  colour note above). */
  tint?: [number, number, number];
  ghostTint?: [number, number, number];
};
type Description = { farRoute?: FarRouteOptions };
export type FarRouteConfig = MeshConfigWithSelectiveEffect & Description;
type FarRouteUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_WIDTH_M = 700;
const DEFAULT_GHOST_WIDTH_M = 350;
const DEFAULT_GHOST_BASE = 0.16;
const DEFAULT_START_DISC_M = 150;
const DEFAULT_DEST_DISC_M = 2200;
// Solved through chain C for the displayed warm gold family
// (EXP-077's solution): displays as (236, 179, 125) at 1.0.
const DEFAULT_TINT: [number, number, number] = [1.0, 0.227, 0];
const DEFAULT_GHOST_TINT: [number, number, number] = [0.45, 0.58, 0.85];

const vertexShader = /* glsl */ `
  attribute float aSide; // -1 / +1 across a ribbon; 0 at a disc centre, 1 at its rim
  attribute float aKind; // 0 route / 1 ghost / 2 start disc / 3 destination disc
  attribute float aArc; // arc length along the strip, metres (-1 on discs)
  varying float vSide;
  varying float vKind;
  varying float vArc;
  varying vec3 vPosV;
  void main() {
    vSide = aSide;
    vKind = aKind;
    vArc = aArc;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vPosV = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

// setupMaterialForMRT appends the G-buffer writes before main()'s
// closing brace, so keep main() last (humo's discipline).
const fragmentShader = /* glsl */ `
  uniform float uDrawM; // the progressive-draw frontier on the route, arc metres
  uniform float uGhostM; // the ghost's whole length, arc metres
  uniform float uGhostDim; // 1 until the head covers the ghost, then 0.45
  uniform float uBeat; // the climax / arrival pulse, 0..1
  uniform float uGhostBase;
  uniform vec3 uTint;
  uniform vec3 uGhostTint;
  varying float vSide;
  varying float vKind;
  varying float vArc;
  varying vec3 vPosV;
  void main() {
    // The MRT contract (EXP-048): a view-space normal variable
    // must exist for the injected G-buffer write; a flat ribbon
    // takes the derivative normal, as the flight ribbons do.
    vec3 normal = normalize(cross(dFdx(vPosV), dFdy(vPosV)));
    vec3 V = normalize(-vPosV);
    if (dot(normal, V) < 0.0) normal = -normal;
    vec3 col;
    float intensity;
    if (vKind < 0.5) {
      // The route: beyond the frontier it does not exist yet.
      if (vArc > uDrawM) discard;
      float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
      float head = 1.0 - smoothstep(900.0, 2600.0, uDrawM - vArc);
      intensity = (1.0 + head * 0.7) * edge;
      col = uTint;
    } else if (vKind < 1.5) {
      // The ghost: full length from the first frame, faint;
      // its tip (the destination end) glows softly, and the
      // whole line is demoted once the head has beaten it.
      float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
      float tip = 1.0 - smoothstep(2500.0, 7000.0, uGhostM - vArc);
      intensity = uGhostBase * (1.0 + tip * 1.6) * uGhostDim * edge;
      col = uGhostTint;
    } else {
      // The marker discs: a soft radial falloff; the
      // destination disc carries the beat pulse.
      float fall = 1.0 - smoothstep(0.45, 1.0, abs(vSide));
      float pulse = vKind > 2.5 ? uBeat * 0.9 : 0.0;
      intensity = (0.85 + pulse) * fall;
      col = uTint;
    }
    if (intensity <= 0.003) discard;
    gl_FragColor = vec4(col * intensity, 1.0);
  }
`;

/** Append one ribbon strip to the geometry arrays. pts: flat
 *  ENU pairs relative to the anchor; hs: the strip's staging
 *  profile, one height per vertex; aArc carries each vertex's
 *  arc length along the strip (the shader's frontier). */
function appendStrip(
  pts: number[], hs: number[], kind: number, halfWidthM: number,
  position: number[], side: number[], knd: number[], arc: number[], index: number[],
): void {
  const n = pts.length / 2;
  const base = position.length / 3;
  const cum: number[] = [0];
  for (let r = 1; r < n; r++) {
    cum.push(cum[r - 1] + Math.hypot(pts[r * 2] - pts[(r - 1) * 2], pts[r * 2 + 1] - pts[(r - 1) * 2 + 1]));
  }
  for (let r = 0; r < n; r++) {
    const pIdx = Math.max(0, r - 1);
    const nIdx = Math.min(n - 1, r + 1);
    const dx = pts[nIdx * 2] - pts[pIdx * 2];
    const dz = pts[nIdx * 2 + 1] - pts[pIdx * 2 + 1];
    const len = Math.max(1e-9, Math.hypot(dx, dz));
    // Perpendicular in the ENU plane: (-dz, dx) — then ENU ->
    // the SDK tangent frame (x = -east, z = +north).
    const pe = -dz / len, pn = dx / len;
    const e = pts[r * 2], nn = pts[r * 2 + 1];
    for (const s of [-1, 1]) {
      position.push(-(e + pe * halfWidthM * s), hs[r], nn + pn * halfWidthM * s);
      side.push(s);
      knd.push(kind);
      arc.push(cum[r]);
    }
  }
  for (let r = 0; r < n - 1; r++) {
    const a = base + r * 2, b = a + 1, c = a + 2, d = a + 3;
    index.push(a, b, c, b, d, c);
  }
}

/** Append a marker disc (a 24-gon fan) at a strip endpoint.
 *  aSide runs 0 at the centre to 1 at the rim (the shader's
 *  radial falloff); aArc is the -1 sentinel (discs ignore the
 *  frontier). */
function appendDisc(
  e: number, n: number, h: number, radiusM: number, kind: number,
  position: number[], side: number[], knd: number[], arc: number[], index: number[],
): void {
  const SEGMENTS = 24;
  const base = position.length / 3;
  position.push(-e, h, n);
  side.push(0);
  knd.push(kind);
  arc.push(-1);
  for (let k = 0; k < SEGMENTS; k++) {
    const a = (k / SEGMENTS) * Math.PI * 2;
    position.push(-(e + Math.cos(a) * radiusM), h, n + Math.sin(a) * radiusM);
    side.push(1);
    knd.push(kind);
    arc.push(-1);
  }
  for (let k = 0; k < SEGMENTS; k++) {
    index.push(base, base + 1 + k, base + 1 + ((k + 1) % SEGMENTS));
  }
}

export class FarRouteDesc extends MeshDescWithSelectiveEffect<FarRouteConfig, FarRouteUpdate, Mesh> {
  private config: FarRouteConfig;
  private drawM = { value: 0 };
  private ghostDim = { value: 1 };
  private beat = { value: 0 };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: FarRouteConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The staging driver: the viewer hands this the drawing
   *  frontier (stage.ts's farCameraAt publishes the same drawM
   *  for the camera, so line and viewpoint never disagree),
   *  the ghost's demotion factor once its length is beaten,
   *  and the beat pulse for the destination disc. */
  setDraw(drawM: number, ghostDim: number, beat: number): void {
    this.drawM.value = drawM;
    this.ghostDim.value = ghostDim;
    this.beat.value = beat;
  }

  createMesh() {
    const o = this.config.farRoute ?? {};
    const position: number[] = [];
    const side: number[] = [];
    const knd: number[] = [];
    const arc: number[] = [];
    const index: number[] = [];
    appendStrip(FAR_ROUTE.pts, FAR_ROUTE.hs, 0, (o.widthM ?? DEFAULT_WIDTH_M) / 2, position, side, knd, arc, index);
    appendStrip(FAR_ROUTE.ghostPts, FAR_ROUTE.ghostHs, 1, (o.ghostWidthM ?? DEFAULT_GHOST_WIDTH_M) / 2, position, side, knd, arc, index);
    const nv = FAR_ROUTE.pts.length / 2;
    appendDisc(FAR_ROUTE.pts[0], FAR_ROUTE.pts[1], FAR_ROUTE.hs[0], o.startDiscM ?? DEFAULT_START_DISC_M, 2, position, side, knd, arc, index);
    appendDisc(FAR_ROUTE.pts[(nv - 1) * 2], FAR_ROUTE.pts[(nv - 1) * 2 + 1], FAR_ROUTE.hs[nv - 1], o.destDiscM ?? DEFAULT_DEST_DISC_M, 3, position, side, knd, arc, index);
    const ghostTotal = FAR_ROUTE.ghostPts.length / 2 > 1
      ? (() => { let t = 0; for (let r = 1; r < FAR_ROUTE.ghostPts.length / 2; r++) t += Math.hypot(FAR_ROUTE.ghostPts[r * 2] - FAR_ROUTE.ghostPts[(r - 1) * 2], FAR_ROUTE.ghostPts[r * 2 + 1] - FAR_ROUTE.ghostPts[(r - 1) * 2 + 1]); return t; })()
      : 0;

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute("aSide", new BufferAttribute(new Float32Array(side), 1));
    geometry.setAttribute("aKind", new BufferAttribute(new Float32Array(knd), 1));
    geometry.setAttribute("aArc", new BufferAttribute(new Float32Array(arc), 1));
    geometry.setIndex(index);

    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uDrawM: this.drawM,
        uGhostM: { value: ghostTotal },
        uGhostDim: this.ghostDim,
        uBeat: this.beat,
        uGhostBase: { value: o.ghostBase ?? DEFAULT_GHOST_BASE },
        uTint: { value: new Vector3(...(o.tint ?? DEFAULT_TINT)) }, // written tint (solved for the DISPLAYED warm gold — see the colour note)
        uGhostTint: { value: new Vector3(...(o.ghostTint ?? DEFAULT_GHOST_TINT)) },
      },
      side: DoubleSide,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: true, // the lines sit INTO the region: foreground fabric and terrain occlude them honestly
    });
    // Selective bloom: the flight line's wiring verbatim — the
    // shader's colour is written to the emissive buffer as-is.
    // The bases stay under the 0.55 threshold; only the route's
    // head band peak crosses it, by design.
    material.defines.USE_SELECTIVE_EFFECT = 1;
    material.userData.uEffectIdsMask = { value: 0 };
    material.uniforms.uEffectIdsMask = material.userData.uEffectIdsMask;
    material.uniforms.uEmissiveColor = { value: new Vector3() };
    material.uniforms.uEmissiveIntensity = { value: 1 };
    setupMaterialForMRT(material);
    this.material = material;

    const mesh = new Mesh(geometry, material);
    // The route spans ~110 km from the anchor: skip bounds
    // culling (the ridge's discipline).
    mesh.frustumCulled = false;
    // Draw late among transparents, over the regional fabric.
    mesh.renderOrder = 10;
    return mesh;
  }

  override onDestroy(): void {
    super.onDestroy();
    this.material?.dispose();
  }
}
