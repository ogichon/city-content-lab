// EXP-081 — the PocketRoutesDesc: 『見えるのに、届かない』
// draws its routes.
//
// The piece (queue 9, the EXP-080 gate's re-specified seed):
// the gate rejected the field-wide catchment map (severance
// is pockets, not a field — median excess over the nearest
// station is 99 m) but proved, per route, a set of emblem
// pockets where a station is VISIBLE yet not directly
// reachable. EXP-077 established the portrait grammar for
// exactly this situation (real walk route vs its straight-
// line ghost); this piece applies that grammar to the
// pockets. Each of the 12 hero routes (src/pocketRoutes.ts —
// Whereabouts /v1/jp-route geometries from the gate's cache)
// runs from a severed point to ITS OWN nearest station, drawn
// as a luminous ribbon over the real city, paired with its
// straight-line GHOST on the same chord. The gap between
// route and ghost — the detour the barrier forces — is the
// exhibit.
//
// THE FORMAL DIFFERENCE from EXP-077: there is no shared
// endpoint. EXP-077's 11 routes all ended at Tokyo Station
// (one anchor, one fan); here every route ends at a DIFFERENT
// station (12 routes, 9 stations — 木場・霞ヶ関・竹橋 are
// shared by pairs), so the geometry's anchor is the gate's
// field centre and each route's last vertex is its own
// station. The ghost is derived HERE from the route's own
// endpoints (its snapped start and its station), never baked:
// route and ghost share endpoints by construction. The gate's
// straight/walk figures are grid-origin-based; the drawn
// chord differs by at most the snap — recorded in EXP-081.md.
//
// Form: horizontal ribbons of constant width floated at one
// constant height over the anchor's tangent plane (the
// EXP-072/077 schematisation — a route carries no elevation).
// ONE height for all 12 routes: 60 m. The corridor evidence
// (the bake re-runs the EXP-072/077 method on the exp032
// census): where the census covers, the max building within
// 25 m of any hero polyline is 42 m (the Kasumigaseki route
// g-9_-4) — these routes thread gardens, moat edges and canal
// banks, not tower districts — so 60 m clears the measured
// corridors with 18 m of margin. The Koto / Ryogoku-east /
// Ueno routes run OUTSIDE the census (which spans the
// Chiyoda/Chuo tileset wards) and outside the stage's tileset
// wards entirely: there the stage draws photo basemap only,
// so there is no stage fabric for a ribbon to sink into —
// the coverage boundary is recorded in EXP-081.md, not
// papered over. Per-route heights were rejected (EXP-077's
// reasoning): the portrait reads as ONE map of severances on
// ONE plane, and the ghost pairing requires route and ghost
// to share a plane per route. depthTest stays ON (foreground
// fabric cuts the ribbons honestly), depthWrite OFF (ribbons
// never occlude each other where paired routes converge on a
// shared station).
//
// Staging: stage.ts's pocketGroupAt publishes a per-group
// emphasis over SIX groups (0 Ryogoku / 1 Hamarikyu / 2
// palace south / 3 Koto canals / 4 station-north throat /
// 5 Ueno); the vertex shader folds it into a varying, the
// fragment multiplies it in. Groups assemble one by one in
// the wide shot, then hold act emphases (act groups 1.0,
// others at the 0.22 floor).
//
// Endpoint taper (EXP-077's bendTaperAt, reused verbatim):
// three stations here are shared by route PAIRS （木場・霞
// ヶ関・竹橋）, and paired ribbons + their ghosts would pile
// up at the shared point at full width/strength. The law is
// baked in HERE, at geometry build, per strip: over each
// strip's final taperM metres both the width and a per-vertex
// fade (aFade) ease to 0.30 at the endpoint — the threads
// still arrive, the pile-up does not. taperM = 200 m (these
// stations' own mass scale — smaller than Tokyo Station's
// 300 m). The bake verified every hero's bend apex sits at
// taper fade >= 0.994: the exhibits are unattenuated.
//
// Station markers (session 2, CHECK 1's D2): a soft disc
// (aKind 2) sits at each route's station endpoint — route
// and ghost share that point by construction, so one disc
// per route (pairs sharing a station draw two coincident
// discs of the SAME group, which simply add). The disc
// rides its route's group emphasis like everything else:
// dim at the floor, full while its group is in act, so the
// destination of the arriving threads brightens exactly
// when the eye is asked to follow them. The disc is exempt
// from the endpoint taper (aFade 1.0): the taper un-piles
// the ribbons; the marker is the point they arrive AT.
// Radius 16 m — a dot at the wide, a soft anchor in the
// closes. Intensity stationBase 1.3: written luminance
// 0.375 x 1.3 = 0.49, still under the 0.55 bloom threshold.
//
// Colour — DISPLAYED-first (B1 chain C, the EXP-072/077 unlit
// path: written linear -> exposure 2.125 -> AgX -> sRGB,
// g = 1). The route tint is EXP-077's solved warm gold,
// verbatim: written (1.0, 0.227, 0) displays as (236, 179,
// 125), written luminance 0.375, under the ccl-bloom
// threshold 0.55 — crisp lines, no bloom. The ghost writes
// the SAME tint at ghostBase 0.20, displaying as (173, 103,
// 46) — displayed luminance ~0.19 against the route's ~0.51:
// a faint amber trace, present enough to measure the gap
// against, never competing (the EXP-077 session-2 value,
// whose hierarchy CHECK verified).
//
// Placement: the viewer's addMesh anchors the desc
// geodetically at the baked anchor (POCKET_META — the gate's
// field centre), terrain-referenced at height 0; the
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
import { POCKET_ROUTES } from "./pocketRoutes";
import { bendTaperAt } from "./stage";

type PocketRoutesOptions = {
  /** Ribbon float height above the anchor tangent plane, metres. */
  heightM?: number;
  /** Ribbon width, metres (route and ghost share it). */
  widthM?: number;
  /** Route intensity (whole ribbon, before group emphasis). */
  routeBase?: number;
  /** Ghost intensity — the same tint, much fainter. */
  ghostBase?: number;
  /** Endpoint taper length, metres (stage.ts's bendTaperAt —
   *  ribbons narrow and fade over their final approach to
   *  their own station endpoint). */
  taperM?: number;
  /** Station marker intensity (session 2): the soft disc at
   *  each route's station endpoint, riding the route's group
   *  emphasis. Written luminance stays under the bloom
   *  threshold at the default 1.3. */
  stationBase?: number;
  /** Written linear tint (solved displayed-first through
   *  chain C — see the colour note above). */
  tint?: [number, number, number];
};
type Description = { pocketRoutes?: PocketRoutesOptions };
export type PocketRoutesConfig = MeshConfigWithSelectiveEffect & Description;
type PocketRoutesUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_HEIGHT_M = 60;
const DEFAULT_WIDTH_M = 30;
const DEFAULT_ROUTE_BASE = 1;
const DEFAULT_GHOST_BASE = 0.2;
const DEFAULT_TAPER_M = 200;
const DEFAULT_STATION_BASE = 1.3;
const DEFAULT_STATION_RADIUS_M = 16;
// EXP-077's solved tint, verbatim (chain C): displays as
// (236, 179, 125) at routeBase 1.0; the ghost at ghostBase
// displays as (173, 103, 46).
const DEFAULT_TINT: [number, number, number] = [1.0, 0.227, 0];

const vertexShader = /* glsl */ `
  attribute float aSide; // -1 / +1 across the ribbon
  attribute float aGroup; // 0..5 pocket group
  attribute float aKind; // 0 route / 1 ghost
  attribute float aFade; // endpoint taper (bendTaperAt, baked)
  uniform vec3 uEmphasisA; // groups 0 / 1 / 2 staging strength
  uniform vec3 uEmphasisB; // groups 3 / 4 / 5 staging strength
  varying float vSide;
  varying float vKind;
  varying float vEmph;
  varying float vFade;
  varying vec3 vPosV;
  void main() {
    vSide = aSide;
    vKind = aKind;
    vFade = aFade;
    vEmph = aGroup < 0.5 ? uEmphasisA.x
      : aGroup < 1.5 ? uEmphasisA.y
      : aGroup < 2.5 ? uEmphasisA.z
      : aGroup < 3.5 ? uEmphasisB.x
      : aGroup < 4.5 ? uEmphasisB.y
      : uEmphasisB.z;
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
  uniform float uStationBase;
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
    // The station marker (kind 2) reuses the same profile
    // radially: aSide is the disc's radius fraction, so the
    // centre is full and the rim feathers to zero.
    float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
    float base = vKind < 0.5 ? uRouteBase : vKind < 1.5 ? uGhostBase : uStationBase;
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
 *  the strip's end — THIS ROUTE's station endpoint — and both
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

/** Append one station marker: a soft disc (triangle fan,
 *  aKind 2) centred on a route's station endpoint. aSide is
 *  the radius fraction (0 at the centre, 1 at the rim) so
 *  the fragment's cross-profile feathers it radially; aFade
 *  is 1.0 — the marker is exempt from the endpoint taper
 *  (it is the point the tapered threads arrive at). */
function appendStationDot(
  e: number, n: number, group: number, heightM: number, radiusM: number,
  position: number[], side: number[], grp: number[], knd: number[], fade: number[], index: number[],
): void {
  const SEG = 14;
  const base = position.length / 3;
  position.push(-e, heightM, n);
  side.push(0); grp.push(group); knd.push(2); fade.push(1);
  for (let s = 0; s < SEG; s++) {
    const a = (s / SEG) * Math.PI * 2;
    position.push(-(e + Math.cos(a) * radiusM), heightM, n + Math.sin(a) * radiusM);
    side.push(1); grp.push(group); knd.push(2); fade.push(1);
  }
  for (let s = 0; s < SEG; s++) {
    index.push(base, base + 1 + s, base + 1 + ((s + 1) % SEG));
  }
}

export class PocketRoutesDesc extends MeshDescWithSelectiveEffect<PocketRoutesConfig, PocketRoutesUpdate, Mesh> {
  private config: PocketRoutesConfig;
  private emphasisA = { value: new Vector3(1, 1, 1) };
  private emphasisB = { value: new Vector3(1, 1, 1) };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: PocketRoutesConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The staging driver: the stage tick hands this the SAME
   *  per-group emphasis stage.ts's pocketGroupAt publishes for
   *  the frame (one six-tuple per tick; the geometry never
   *  changes). */
  setEmphasis(e: [number, number, number, number, number, number]): void {
    this.emphasisA.value.set(e[0], e[1], e[2]);
    this.emphasisB.value.set(e[3], e[4], e[5]);
  }

  createMesh() {
    const o = this.config.pocketRoutes ?? {};
    const heightM = o.heightM ?? DEFAULT_HEIGHT_M;
    const halfWidthM = (o.widthM ?? DEFAULT_WIDTH_M) / 2;
    const taperM = o.taperM ?? DEFAULT_TAPER_M;
    const position: number[] = [];
    const side: number[] = [];
    const grp: number[] = [];
    const knd: number[] = [];
    const fade: number[] = [];
    const index: number[] = [];
    for (const route of POCKET_ROUTES) {
      // The real walk geometry, bright.
      appendStrip(route.pts, route.group, 0, heightM, halfWidthM, taperM, position, side, grp, knd, fade, index);
      // Its ghost: the straight chord between the route's own
      // endpoints (first vertex -> last vertex = its station),
      // same width, same height, much fainter.
      const ghost = [route.pts[0], route.pts[1], route.pts[route.pts.length - 2], route.pts[route.pts.length - 1]];
      appendStrip(ghost, route.group, 1, heightM, halfWidthM, taperM, position, side, grp, knd, fade, index);
      // Its station marker (session 2): a soft disc on the
      // shared endpoint, riding this route's group emphasis.
      appendStationDot(route.pts[route.pts.length - 2], route.pts[route.pts.length - 1], route.group, heightM, DEFAULT_STATION_RADIUS_M, position, side, grp, knd, fade, index);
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
        uEmphasisA: this.emphasisA,
        uEmphasisB: this.emphasisB,
        uRouteBase: { value: o.routeBase ?? DEFAULT_ROUTE_BASE },
        uGhostBase: { value: o.ghostBase ?? DEFAULT_GHOST_BASE },
        uStationBase: { value: o.stationBase ?? DEFAULT_STATION_BASE },
        uTint: { value: new Vector3(...(o.tint ?? DEFAULT_TINT)) }, // written tint (EXP-077's solved warm gold — see the colour note)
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
    // The routes span ~6.5 km from the anchor: skip bounds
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
