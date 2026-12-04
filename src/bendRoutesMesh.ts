// EXP-077 — the BendRoutesDesc: 『濠と線路』draws its routes.
//
// The piece (queue 9, the EXP-076 gate's re-specified seed):
// the gate rejected the field-wide detour-index map (a uniform
// grid tax, p90/median 1.11x) but measured a narrower truth —
// two barriers dominate central Tokyo's walking geometry, the
// Imperial Palace moats and Tokyo Station's own rail mass.
// This piece is a PORTRAIT of those barriers in the EXP-072
// line lineage: 11 real walk routes (src/bendRoutes.ts —
// Whereabouts /v1/jp-route geometries from the gate's cache),
// each drawn as a luminous ribbon over the real 3D city, each
// paired with its straight-line GHOST, a much fainter ribbon
// on the same chord. The gap between route and ghost — the
// bend itself — is the exhibit.
//
// The ghost is derived HERE from the route's own endpoints
// (its snapped start and the shared station endpoint), never
// baked: route and ghost share endpoints by construction. The
// gate's straight/walk figures are origin-based; the drawn
// chord differs by at most the snap — recorded in EXP-077.md.
//
// Form: horizontal ribbons of constant width floated at one
// constant height over the anchor's tangent plane (the EXP-072
// schematisation — the routes carry no elevation; a drape
// would be a lie of a different kind). ONE height for all 11
// routes: 75 m, from the corridor measurement the bake
// re-runs (exp032 census: every building within 25 m of any
// hero polyline tops at 67 m — beside the Kyobashi route — so
// 75 m clears the corridor with 8 m of margin, and sits far
// under the field's 235 m skyline: a drawing layer, not a
// flight path). Per-route heights were rejected: the portrait
// reads as ONE map of detours on ONE plane; the ghost pairing
// also requires route and ghost to share a plane per route,
// and a single plane keeps the three groups comparable.
// depthTest stays ON (foreground fabric cuts the ribbons
// honestly — the EXP-072 session-2 static proof), depthWrite
// OFF (ribbons never occlude each other where the routes braid
// into the station).
//
// Staging: stage.ts's bendGroupAt publishes a per-group
// emphasis (palace / north / south); the vertex shader folds
// it into a varying, the fragment multiplies it in. Groups
// assemble one by one in the wide shot, then hold act
// emphases (own act 1.0, other act 0.22).
//
// Endpoint taper (session 2, CHECK 1 D2): all 22 ribbons
// share the station endpoint, and at full width/strength they
// braided into an unfollowable bright knot in the station
// close shot. stage.ts's bendTaperAt is baked in HERE, at
// geometry build: over each strip's final taperM metres both
// the width and a per-vertex fade (aFade) ease to 0.30 at the
// endpoint — the threads still arrive, the pile-up does not.
// The bends (the exhibit) sit far outside the taper on every
// hero but the two shortest station routes, and even there the
// taper at the bend's apex is mild (see EXP-077.md).
//
// Colour — DISPLAYED-first (B1 chain C, the EXP-072 unlit
// path: written linear -> exposure 2.125 -> AgX -> sRGB,
// g = 1). The route tint is SOLVED for a displayed warm gold:
// the target (255, 178, 84) is beyond AgX's highlight reach in
// R (the chain saturates), and the solved written tint
// (1.0, 0.227, 0) displays as (236, 179, 125) — the gold
// family, recorded rather than chased (the EXP-072 floor
// discipline). Its written luminance is 0.375, under the
// ccl-bloom threshold 0.55: the routes stay crisp, nothing
// blooms. The ghost writes the SAME tint at ghostBase 0.20,
// displaying as (173, 103, 46) — displayed luminance ~0.19
// against the route's ~0.51: a faint amber trace, present
// enough to measure the gap against, never competing.
// Session 2 (CHECK 1, D3) raised the ghost from 0.14
// (displayed (156, 86, 32), luminance ~0.14): over the palace
// green it read, but over bright satellite imagery and grey
// footprints — additive can only brighten — it thinned toward
// invisibility, worst in the station-south group. At 0.20 the
// displayed luminance is ~0.37x the route's: a real lift
// where the ground is bright, still clearly subordinate
// everywhere (the hierarchy CHECK 1 verified is untouched).
// The derivation is reproducible:
// ~/workspace/.tmp/exp077/derive_color.py.
//
// Placement: the viewer's addMesh anchors the desc geodetically
// at the baked anchor (BEND_META — Tokyo Station, the routes'
// shared endpoint), terrain-referenced at height 0; the
// geometry's y is the recipe height above that tangent plane.
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from "three";
import { BEND_ROUTES } from "./bendRoutes";
import { bendTaperAt } from "./stage";

type BendRoutesOptions = {
  /** Ribbon float height above the anchor tangent plane, metres. */
  heightM?: number;
  /** Ribbon width, metres (route and ghost share it). */
  widthM?: number;
  /** Route intensity (whole ribbon, before group emphasis). */
  routeBase?: number;
  /** Ghost intensity — the same tint, much fainter. */
  ghostBase?: number;
  /** Endpoint taper length, metres (stage.ts's bendTaperAt —
   *  session 2: ribbons narrow and fade over their final
   *  approach to the shared station endpoint). */
  taperM?: number;
  /** Written linear tint (solved displayed-first through
   *  chain C — see the colour note above). */
  tint?: [number, number, number];
};
type Description = { bendRoutes?: BendRoutesOptions };
export type BendRoutesConfig = MeshConfigWithSelectiveEffect & Description;
type BendRoutesUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_HEIGHT_M = 75;
const DEFAULT_WIDTH_M = 25;
const DEFAULT_ROUTE_BASE = 1;
const DEFAULT_GHOST_BASE = 0.2;
const DEFAULT_TAPER_M = 300;
// Solved through chain C for the displayed warm gold family:
// displays as (236, 179, 125) at routeBase 1.0; the ghost at
// ghostBase displays as (173, 103, 46).
const DEFAULT_TINT: [number, number, number] = [1.0, 0.227, 0];

const vertexShader = /* glsl */ `
  attribute float aSide; // -1 / +1 across the ribbon
  attribute float aGroup; // 0 palace / 1 north / 2 south
  attribute float aKind; // 0 route / 1 ghost
  attribute float aFade; // endpoint taper (bendTaperAt, baked)
  uniform vec3 uEmphasis; // per-group staging strength (bendGroupAt)
  varying float vSide;
  varying float vKind;
  varying float vEmph;
  varying float vFade;
  varying vec3 vPosV;
  void main() {
    vSide = aSide;
    vKind = aKind;
    vFade = aFade;
    vEmph = aGroup < 0.5 ? uEmphasis.x : (aGroup < 1.5 ? uEmphasis.y : uEmphasis.z);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vPosV = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

// setupMaterialForMRT appends the G-buffer writes before main()'s
// closing brace, so keep main() last (humo's discipline).
const fragmentShader = /* glsl */ `
  uniform float uRouteBase;
  uniform float uGhostBase;
  uniform vec3 uTint;
  varying float vSide;
  varying float vKind;
  varying float vEmph;
  varying float vFade;
  varying vec3 vPosV;
  void main() {
    // The MRT contract (EXP-048): a view-space normal variable
    // must exist for the injected G-buffer write; a flat ribbon
    // takes the derivative normal, as the line's ribbon does.
    vec3 normal = normalize(cross(dFdx(vPosV), dFdy(vPosV)));
    vec3 V = normalize(-vPosV);
    if (dot(normal, V) < 0.0) normal = -normal;
    // Cross-profile: full core, feathered shoulders (the
    // EXP-072 profile — a hard edge would alias at the wide).
    float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
    float base = vKind < 0.5 ? uRouteBase : uGhostBase;
    float intensity = base * vEmph * edge * vFade;
    // Additive blending: black adds nothing — but the base
    // keeps every revealed ribbon lit, so nothing here is ever
    // black by design; the discard only skips the feather's
    // zero tail and the not-yet-arrived groups (emphasis 0).
    if (intensity <= 0.003) discard;
    gl_FragColor = vec4(uTint * intensity, 1.0);
  }
`;

/** Append one ribbon strip to the geometry arrays. pts: flat
 *  ENU pairs relative to the anchor. group/kind ride every
 *  vertex (the shader's staging and route/ghost split). The
 *  endpoint taper (bendTaperAt) is baked per vertex: the
 *  strip's own arc length gives each vertex its distance from
 *  the strip's end — the shared station endpoint — and both
 *  the width (here) and the fade attribute follow the law. */
function appendStrip(
  pts: number[], group: number, kind: number, heightM: number, halfWidthM: number, taperM: number,
  position: number[], side: number[], grp: number[], knd: number[], fade: number[], index: number[],
): void {
  const n = pts.length / 2;
  const base = position.length / 3;
  // Arc length from the strip's start, for the taper's
  // distance-from-the-end measure.
  const cum: number[] = [0];
  for (let r = 1; r < n; r++) {
    cum.push(cum[r - 1] + Math.hypot(pts[r * 2] - pts[(r - 1) * 2], pts[r * 2 + 1] - pts[(r - 1) * 2 + 1]));
  }
  const total = cum[n - 1];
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
    const taper = bendTaperAt(total - cum[r], { taperM });
    const halfW = halfWidthM * taper.width;
    for (const s of [-1, 1]) {
      const ee = e + pe * halfW * s;
      const nnn = nn + pn * halfW * s;
      position.push(-ee, heightM, nnn);
      side.push(s);
      grp.push(group);
      knd.push(kind);
      fade.push(taper.fade);
    }
  }
  for (let r = 0; r < n - 1; r++) {
    const a = base + r * 2, b = a + 1, c = a + 2, d = a + 3;
    index.push(a, b, c, b, d, c);
  }
}

export class BendRoutesDesc extends MeshDescWithSelectiveEffect<BendRoutesConfig, BendRoutesUpdate, Mesh> {
  private config: BendRoutesConfig;
  private emphasis = { value: new Vector3(1, 1, 1) };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: BendRoutesConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The staging driver: the stage tick hands this the SAME
   *  per-group emphasis stage.ts's bendGroupAt publishes for
   *  the frame (one triple per tick; the geometry never
   *  changes). */
  setEmphasis(e: [number, number, number]): void {
    this.emphasis.value.set(e[0], e[1], e[2]);
  }

  createMesh() {
    const o = this.config.bendRoutes ?? {};
    const heightM = o.heightM ?? DEFAULT_HEIGHT_M;
    const halfWidthM = (o.widthM ?? DEFAULT_WIDTH_M) / 2;
    const taperM = o.taperM ?? DEFAULT_TAPER_M;
    const position: number[] = [];
    const side: number[] = [];
    const grp: number[] = [];
    const knd: number[] = [];
    const fade: number[] = [];
    const index: number[] = [];
    for (const route of BEND_ROUTES) {
      // The real walk geometry, bright.
      appendStrip(route.pts, route.group, 0, heightM, halfWidthM, taperM, position, side, grp, knd, fade, index);
      // Its ghost: the straight chord between the route's own
      // endpoints (first vertex -> last vertex = the station),
      // same width, same height, much fainter.
      const ghost = [route.pts[0], route.pts[1], route.pts[route.pts.length - 2], route.pts[route.pts.length - 1]];
      appendStrip(ghost, route.group, 1, heightM, halfWidthM, taperM, position, side, grp, knd, fade, index);
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute("aSide", new BufferAttribute(new Float32Array(side), 1));
    geometry.setAttribute("aGroup", new BufferAttribute(new Float32Array(grp), 1));
    geometry.setAttribute("aKind", new BufferAttribute(new Float32Array(knd), 1));
    geometry.setAttribute("aFade", new BufferAttribute(new Float32Array(fade), 1));
    geometry.setIndex(index);

    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uEmphasis: this.emphasis,
        uRouteBase: { value: o.routeBase ?? DEFAULT_ROUTE_BASE },
        uGhostBase: { value: o.ghostBase ?? DEFAULT_GHOST_BASE },
        uTint: { value: new Vector3(...(o.tint ?? DEFAULT_TINT)) }, // written tint (solved for the DISPLAYED warm gold — see the colour note)
      },
      side: DoubleSide,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: true, // the ribbons sit INTO the city: foreground fabric occludes them honestly
    });
    // Selective bloom: the line's wiring verbatim — the
    // shader's colour is written to the emissive buffer as-is.
    // Both bases keep the written luminance under the 0.55
    // threshold, so nothing blooms by design: the portrait is
    // drawn in crisp lines, not glow.
    material.defines.USE_SELECTIVE_EFFECT = 1;
    material.userData.uEffectIdsMask = { value: 0 };
    material.uniforms.uEffectIdsMask = material.userData.uEffectIdsMask;
    material.uniforms.uEmissiveColor = { value: new Vector3() };
    material.uniforms.uEmissiveIntensity = { value: 1 };
    setupMaterialForMRT(material);
    this.material = material;

    const mesh = new Mesh(geometry, material);
    // The routes span ~2.4 km from the anchor: skip bounds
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
