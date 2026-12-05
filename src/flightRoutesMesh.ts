// EXP-085 — the FlightRoutesDesc: 『時速300km』draws its routes.
//
// The piece (the owner's own proposal): from Tokyo Station,
// the viewer picks one of four baked destinations; that
// route's Whereabouts shortest WALK route appears over the
// city as a luminous ribbon and the viewpoint flies it at a
// constant true 300 km/h (stage.ts's flightCameraAt — the
// gate measured 44–98 s per route at that speed, inside the
// registered watchable band, so no speed adjustment exists
// anywhere in the piece; see EXP-085.md).
//
// Form: horizontal ribbons of constant width, DRAPED per
// vertex (src/flightRoutes.ts's hs — session 2, after the
// owner's CHECK 1 found the session-1 flat planes floating
// a median 43–210 m above the local fabric). The profile is
// the bake's rule: at least 12 m above the tallest census
// building within 25 m of the centreline, floored at 15 m,
// grade capped at 0.10 so it climbs as ramps, never steps —
// the ribbon hugs the street's own rooftop line and the
// camera rides camUpM above the nose's height on the same
// profile, so ribbon and camera clear the corridor by the
// same measured margin. Where the census has no buildings
// (outside the three tileset wards) the stage draws no
// PLATEAU fabric either, and the profile rests at its floor
// over the photo streets. depthTest ON (foreground fabric
// occludes honestly — the EXP-072 session-2 static proof),
// depthWrite OFF.
//
// Staging (the viewer's selection state, driven through
// setFlight): with no selection (uActive < 0) every route
// sits at menuBase — the four faint paths ARE the menu, read
// against the destination buttons' labels. During a flight
// the active route is drawn only up to the progressive
// frontier uDrawM (session 2, the owner's addition — the
// line is traced onto the streets ahead of the flight, not
// shown fully formed): behind the nose the flown part reads
// at full strength with a bright head band around the nose
// itself (uHeadM — the same arc position flightCameraAt
// publishes), between nose and frontier the unflown path
// reads at pathBase with a glowing tip at the frontier, and
// beyond the frontier nothing is drawn; the other routes
// drop to dimBase, still fully drawn (they are context, not
// the subject). At arrival the frontier has reached the
// destination and the whole route is lit (headM = drawM =
// the route's length).
//
// Colour — DISPLAYED-first (B1 chain C, the EXP-072 unlit
// path): the tint is EXP-077's solved warm gold (written
// (1.0, 0.227, 0), displaying as (236, 179, 125)); written
// luminance 0.375 at base 1.0 stays under the 0.55 bloom
// threshold, and the head band's 1.6x peak (0.60) just
// crosses it — the nose glows faintly, the path does not.
//
// Placement: the viewer's addMesh anchors the desc
// geodetically at the baked anchor (FLIGHT_META — Tokyo
// Station, every route's start), terrain-referenced at
// height 0; each vertex's y is its drape height (route.hs)
// above that tangent plane.
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from "three";
import { FLIGHT_ROUTES } from "./flightRoutes";

type FlightRoutesOptions = {
  /** Ribbon width, metres (all routes share it). */
  widthM?: number;
  /** Intensity of every route with no flight selected. */
  menuBase?: number;
  /** Intensity of the non-selected routes during a flight. */
  dimBase?: number;
  /** Intensity of the selected route's unflown path ahead. */
  pathBase?: number;
  /** Written linear tint (solved displayed-first through
   *  chain C — see the colour note above). */
  tint?: [number, number, number];
};
type Description = { flightRoutes?: FlightRoutesOptions };
export type FlightRoutesConfig = MeshConfigWithSelectiveEffect & Description;
type FlightRoutesUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_WIDTH_M = 30;
const DEFAULT_MENU_BASE = 0.3;
const DEFAULT_DIM_BASE = 0.05;
const DEFAULT_PATH_BASE = 0.3;
// Solved through chain C for the displayed warm gold family
// (EXP-077's solution): displays as (236, 179, 125) at 1.0.
const DEFAULT_TINT: [number, number, number] = [1.0, 0.227, 0];

const vertexShader = /* glsl */ `
  attribute float aSide; // -1 / +1 across the ribbon
  attribute float aRoute; // route index (FLIGHT_ROUTES order)
  attribute float aArc; // arc length along the route, metres
  varying float vSide;
  varying float vRoute;
  varying float vArc;
  varying vec3 vPosV;
  void main() {
    vSide = aSide;
    vRoute = aRoute;
    vArc = aArc;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vPosV = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

// setupMaterialForMRT appends the G-buffer writes before main()'s
// closing brace, so keep main() last (humo's discipline).
const fragmentShader = /* glsl */ `
  uniform float uActive; // selected route index, -1 = menu
  uniform float uHeadM; // the nose's arc position on the active route
  uniform float uDrawM; // the progressive-draw frontier (arc metres) on the active route
  uniform float uMenuBase;
  uniform float uDimBase;
  uniform float uPathBase;
  uniform vec3 uTint;
  varying float vSide;
  varying float vRoute;
  varying float vArc;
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
    float base;
    if (uActive < -0.5) {
      base = uMenuBase;
    } else if (abs(vRoute - uActive) > 0.5) {
      base = uDimBase;
    } else {
      // Progressive draw: beyond the frontier the selected
      // route does not exist yet (the discard is this band's
      // only hard edge, and the tip glow sits on it, so the
      // cut reads as the drawing pen's nib).
      if (vArc > uDrawM) discard;
      float flown = step(vArc, uHeadM);
      float head = 1.0 - smoothstep(60.0, 160.0, abs(vArc - uHeadM));
      float tip = (1.0 - smoothstep(30.0, 130.0, uDrawM - vArc)) * step(uHeadM, vArc);
      base = mix(uPathBase, 1.0, flown) + head * 0.6 + tip * 0.6;
    }
    float intensity = base * edge;
    if (intensity <= 0.003) discard;
    gl_FragColor = vec4(uTint * intensity, 1.0);
  }
`;

/** Append one ribbon strip to the geometry arrays. pts: flat
 *  ENU pairs relative to the anchor; hs: the route's drape
 *  profile, one height per vertex (the strip follows it
 *  vertex by vertex); aArc carries each vertex's arc length
 *  along the route (the shader's flown/path/head bands). */
function appendStrip(
  pts: number[], hs: number[], routeIndex: number, halfWidthM: number,
  position: number[], side: number[], rte: number[], arc: number[], index: number[],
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
      rte.push(routeIndex);
      arc.push(cum[r]);
    }
  }
  for (let r = 0; r < n - 1; r++) {
    const a = base + r * 2, b = a + 1, c = a + 2, d = a + 3;
    index.push(a, b, c, b, d, c);
  }
}

export class FlightRoutesDesc extends MeshDescWithSelectiveEffect<FlightRoutesConfig, FlightRoutesUpdate, Mesh> {
  private config: FlightRoutesConfig;
  private active = { value: -1 };
  private headM = { value: 0 };
  private drawM = { value: 0 };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: FlightRoutesConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The selection driver: the viewer hands this the selected
   *  route index (-1 = the menu state), the nose's arc
   *  position on it, and the progressive-draw frontier
   *  (stage.ts's flightCameraAt publishes the same headM /
   *  drawM for the camera, so ribbon and viewpoint never
   *  disagree). */
  setFlight(active: number, headM: number, drawM: number): void {
    this.active.value = active;
    this.headM.value = headM;
    this.drawM.value = drawM;
  }

  createMesh() {
    const o = this.config.flightRoutes ?? {};
    const halfWidthM = (o.widthM ?? DEFAULT_WIDTH_M) / 2;
    const position: number[] = [];
    const side: number[] = [];
    const rte: number[] = [];
    const arc: number[] = [];
    const index: number[] = [];
    FLIGHT_ROUTES.forEach((route, i) => {
      appendStrip(route.pts, route.hs, i, halfWidthM, position, side, rte, arc, index);
    });

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute("aSide", new BufferAttribute(new Float32Array(side), 1));
    geometry.setAttribute("aRoute", new BufferAttribute(new Float32Array(rte), 1));
    geometry.setAttribute("aArc", new BufferAttribute(new Float32Array(arc), 1));
    geometry.setIndex(index);

    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uActive: this.active,
        uHeadM: this.headM,
        uDrawM: this.drawM,
        uMenuBase: { value: o.menuBase ?? DEFAULT_MENU_BASE },
        uDimBase: { value: o.dimBase ?? DEFAULT_DIM_BASE },
        uPathBase: { value: o.pathBase ?? DEFAULT_PATH_BASE },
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
    // The path bases stay under the 0.55 threshold; only the
    // head band's peak crosses it, by design.
    material.defines.USE_SELECTIVE_EFFECT = 1;
    material.userData.uEffectIdsMask = { value: 0 };
    material.uniforms.uEffectIdsMask = material.userData.uEffectIdsMask;
    material.uniforms.uEmissiveColor = { value: new Vector3() };
    material.uniforms.uEmissiveIntensity = { value: 1 };
    setupMaterialForMRT(material);
    this.material = material;

    const mesh = new Mesh(geometry, material);
    // The routes span up to ~7 km from the anchor: skip bounds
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
