// EXP-086 — the RaceRoutesDesc: 『車は2倍走らされる』draws its
// pairs.
//
// The piece (the gate's re-specified form, owner-approved
// 2026-12-06): three measured pairs where the car's route is
// far longer than the walk route （品川 2.07x / 池袋 1.58x /
// 新宿 1.42x — src/raceRoutes.ts, the EXP-086 gate's figures).
// The viewer picks a pair; both markers start together and
// travel their own route at the SAME ground speed (stage.ts's
// raceHeadsAt — the walk leg always takes raceSec), so the
// pedestrian arrives while the car is still en route. The
// claim is purely the measured route-distance difference; the
// router's free-flow car times are never used or implied (the
// gate rejected the time race — EXP-086.md).
//
// Form: horizontal ribbons of constant width, one plane PER
// PAIR (src/raceRoutes.ts's planeM — the covered pair's
// corridor maximum + 10 m; the uncovered pairs' flat 50 m
// schematisation, recorded in the data header). Both routes of
// a pair share the pair's plane: the race is run on one track.
// The walk ribbon is EXP-077's solved warm gold; the car ribbon
// a written steel blue (the same unlit chain — its displayed
// value is not separately solved, 仮決め recorded in
// EXP-086.md). depthTest ON (foreground fabric occludes
// honestly — the EXP-072 discipline), depthWrite OFF.
//
// Staging (the viewer's selection state, driven through
// setRace): with no selection (uActive < 0) every pair sits at
// menuBase — the six faint paths ARE the menu, read against the
// pair buttons' labels. During a race the active pair's two
// ribbons each read in three bands along their arc: the
// untravelled path ahead at pathBase, the travelled part behind
// the marker at full strength, and a bright head band around
// the marker itself (uWalkHeadM / uCarHeadM — the same arc
// positions raceHeadsAt publishes, so ribbon and caption never
// disagree); the other pairs drop to dimBase. Small discs mark
// EACH mode's own start and goal at its own snapped endpoints
// (the two modes' goals are separate points in the data — up
// to 164 m apart at Shinagawa — and each goal disc fills when
// its own mode arrives, then rests full through the hold).
//
// Placement: the viewer's addMesh anchors the desc geodetically
// at the baked anchor (RACE_META — the six routes' bbox
// centre), terrain-referenced at height 0; each strip's y is
// its pair's planeM above that tangent plane.
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from "three";
import { RACE_PAIRS } from "./raceRoutes";

type RaceRoutesOptions = {
  /** Ribbon width, metres (all ribbons share it). */
  widthM?: number;
  /** Intensity of every pair with no race selected. */
  menuBase?: number;
  /** Intensity of the non-selected pairs during a race. */
  dimBase?: number;
  /** Intensity of the selected pair's untravelled path ahead. */
  pathBase?: number;
  /** Written linear tints (walk = EXP-077's displayed-first
   *  gold; car = a written steel blue, see the colour note). */
  walkTint?: [number, number, number];
  carTint?: [number, number, number];
};
type Description = { raceRoutes?: RaceRoutesOptions };
export type RaceRoutesConfig = MeshConfigWithSelectiveEffect & Description;
type RaceRoutesUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_WIDTH_M = 26;
const DEFAULT_MENU_BASE = 0.3;
const DEFAULT_DIM_BASE = 0.05;
const DEFAULT_PATH_BASE = 0.3;
// Walk: solved through chain C for the displayed warm gold
// family (EXP-077's solution): displays as (236, 179, 125).
const DEFAULT_WALK_TINT: [number, number, number] = [1.0, 0.227, 0];
// Car: a written steel blue at a similar written luminance
// (0.40 vs gold's 0.375), so neither racer out-shouts the
// other; its displayed value is not separately solved （仮決め）.
const DEFAULT_CAR_TINT: [number, number, number] = [0.19, 0.42, 0.76];
const DISC_RADIUS_M = 18;
const DISC_SEGMENTS = 14;

const vertexShader = /* glsl */ `
  attribute float aSide; // -1 / +1 across the ribbon (discs: radial 0..1)
  attribute float aPair; // pair index (RACE_PAIRS order)
  attribute float aMode; // 0 = walk, 1 = drive
  attribute float aKind; // 0 = ribbon, 1 = start disc, 2 = goal disc
  attribute float aArc; // arc length along the pair's walk route, metres
  varying float vSide;
  varying float vPair;
  varying float vMode;
  varying float vKind;
  varying float vArc;
  varying vec3 vPosV;
  void main() {
    vSide = aSide;
    vPair = aPair;
    vMode = aMode;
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
  uniform float uActive; // selected pair index, -1 = menu
  uniform float uWalkHeadM; // the pedestrian marker's arc position
  uniform float uCarHeadM; // the car marker's arc position (its own route)
  uniform float uMenuBase;
  uniform float uDimBase;
  uniform float uPathBase;
  uniform vec3 uWalkTint;
  uniform vec3 uCarTint;
  varying float vSide;
  varying float vPair;
  varying float vMode;
  varying float vKind;
  varying float vArc;
  varying vec3 vPosV;
  void main() {
    // The MRT contract (EXP-048): a view-space normal variable
    // must exist for the injected G-buffer write; a flat ribbon
    // takes the derivative normal, as the line's ribbon does.
    vec3 normal = normalize(cross(dFdx(vPosV), dFdy(vPosV)));
    vec3 V = normalize(-vPosV);
    if (dot(normal, V) < 0.0) normal = -normal;
    vec3 tint = vMode < 0.5 ? uWalkTint : uCarTint;
    float base;
    if (uActive < -0.5) {
      base = uMenuBase;
    } else if (abs(vPair - uActive) > 0.5) {
      base = uDimBase;
    } else if (vKind > 1.5) {
      // The goal disc: rests at path level until ITS OWN mode
      // arrives (its aArc IS that mode's route length — the two
      // modes' goals are separate points, up to 164 m apart at
      // Shinagawa, and each fills on its own arrival).
      float goalHead = vMode < 0.5 ? uWalkHeadM : uCarHeadM;
      base = mix(uPathBase, 1.15, step(vArc, goalHead));
    } else if (vKind > 0.5) {
      base = 1.15; // the start disc, full while its pair is active
    } else {
      float head = vMode < 0.5 ? uWalkHeadM : uCarHeadM;
      float flown = step(vArc, head);
      float headBand = 1.0 - smoothstep(40.0, 110.0, abs(vArc - head));
      base = mix(uPathBase, 1.0, flown) + headBand * 0.6;
    }
    // Cross-profile: ribbons take the EXP-072 feathered
    // shoulders; discs fall off radially.
    float edge = vKind > 0.5
      ? 1.0 - smoothstep(0.65, 1.0, abs(vSide))
      : 1.0 - smoothstep(0.35, 1.0, abs(vSide));
    float intensity = base * edge;
    if (intensity <= 0.003) discard;
    gl_FragColor = vec4(tint * intensity, 1.0);
  }
`;

/** Append one ribbon strip to the geometry arrays. pts: flat
 *  ENU pairs relative to the anchor; the strip floats at the
 *  pair's planeM; aArc carries each vertex's arc length along
 *  ITS OWN route (walk and drive arcs are independent — the
 *  shader compares each ribbon's arc against its own head). */
function appendStrip(
  pts: number[], pairIndex: number, mode: number, heightM: number, halfWidthM: number,
  position: number[], side: number[], pair: number[], mod: number[], kind: number[], arc: number[], index: number[],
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
      position.push(-(e + pe * halfWidthM * s), heightM, nn + pn * halfWidthM * s);
      side.push(s);
      pair.push(pairIndex);
      mod.push(mode);
      kind.push(0);
      arc.push(cum[r]);
    }
  }
  for (let r = 0; r < n - 1; r++) {
    const a = base + r * 2, b = a + 1, c = a + 2, d = a + 3;
    index.push(a, b, c, b, d, c);
  }
}

/** Append a flat marker disc (a triangle fan) at an ENU point.
 *  aSide carries the radial fraction (0 centre, 1 rim) for the
 *  shader's radial falloff; aArc is the disc's arc value (0 for
 *  the start, the mode's own route length for the goal — the
 *  shader's arrival step reads it against that mode's head).
 *  EACH mode gets its own start and goal discs at its own
 *  snapped endpoints: the two modes do not share endpoints
 *  (Shinagawa's goals are 164 m apart in the data), and drawing
 *  each mode's own goal is what keeps that visible rather than
 *  implied away. */
function appendDisc(
  e: number, n: number, pairIndex: number, modeValue: number, kindValue: number, arcValue: number, heightM: number, radiusM: number,
  position: number[], side: number[], pair: number[], mod: number[], kind: number[], arc: number[], index: number[],
): void {
  const base = position.length / 3;
  position.push(-e, heightM, n);
  side.push(0); pair.push(pairIndex); mod.push(modeValue); kind.push(kindValue); arc.push(arcValue);
  for (let k = 0; k < DISC_SEGMENTS; k++) {
    const th = (k / DISC_SEGMENTS) * Math.PI * 2;
    position.push(-(e + Math.cos(th) * radiusM), heightM, n + Math.sin(th) * radiusM);
    side.push(1); pair.push(pairIndex); mod.push(modeValue); kind.push(kindValue); arc.push(arcValue);
  }
  for (let k = 0; k < DISC_SEGMENTS; k++) {
    index.push(base, base + 1 + k, base + 1 + ((k + 1) % DISC_SEGMENTS));
  }
}

export class RaceRoutesDesc extends MeshDescWithSelectiveEffect<RaceRoutesConfig, RaceRoutesUpdate, Mesh> {
  private config: RaceRoutesConfig;
  private active = { value: -1 };
  private walkHeadM = { value: 0 };
  private carHeadM = { value: 0 };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: RaceRoutesConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The selection driver: the viewer hands this the selected
   *  pair index (-1 = the menu state) and the two markers' arc
   *  positions (stage.ts's raceHeadsAt publishes the same heads
   *  for the caption, so ribbon and text never disagree). */
  setRace(active: number, walkHeadM: number, carHeadM: number): void {
    this.active.value = active;
    this.walkHeadM.value = walkHeadM;
    this.carHeadM.value = carHeadM;
  }

  createMesh() {
    const o = this.config.raceRoutes ?? {};
    const halfWidthM = (o.widthM ?? DEFAULT_WIDTH_M) / 2;
    const position: number[] = [];
    const side: number[] = [];
    const pair: number[] = [];
    const mod: number[] = [];
    const kind: number[] = [];
    const arc: number[] = [];
    const index: number[] = [];
    RACE_PAIRS.forEach((p, i) => {
      appendStrip(p.walkPts, i, 0, p.planeM, halfWidthM, position, side, pair, mod, kind, arc, index);
      appendStrip(p.drivePts, i, 1, p.planeM, halfWidthM, position, side, pair, mod, kind, arc, index);
      const w = p.walkPts;
      appendDisc(w[0], w[1], i, 0, 1, 0, p.planeM, DISC_RADIUS_M, position, side, pair, mod, kind, arc, index);
      appendDisc(w[w.length - 2], w[w.length - 1], i, 0, 2, p.walkLengthM, p.planeM, DISC_RADIUS_M, position, side, pair, mod, kind, arc, index);
      const d = p.drivePts;
      appendDisc(d[0], d[1], i, 1, 1, 0, p.planeM, DISC_RADIUS_M, position, side, pair, mod, kind, arc, index);
      appendDisc(d[d.length - 2], d[d.length - 1], i, 1, 2, p.driveLengthM, p.planeM, DISC_RADIUS_M, position, side, pair, mod, kind, arc, index);
    });

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute("aSide", new BufferAttribute(new Float32Array(side), 1));
    geometry.setAttribute("aPair", new BufferAttribute(new Float32Array(pair), 1));
    geometry.setAttribute("aMode", new BufferAttribute(new Float32Array(mod), 1));
    geometry.setAttribute("aKind", new BufferAttribute(new Float32Array(kind), 1));
    geometry.setAttribute("aArc", new BufferAttribute(new Float32Array(arc), 1));
    geometry.setIndex(index);

    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uActive: this.active,
        uWalkHeadM: this.walkHeadM,
        uCarHeadM: this.carHeadM,
        uMenuBase: { value: o.menuBase ?? DEFAULT_MENU_BASE },
        uDimBase: { value: o.dimBase ?? DEFAULT_DIM_BASE },
        uPathBase: { value: o.pathBase ?? DEFAULT_PATH_BASE },
        uWalkTint: { value: new Vector3(...(o.walkTint ?? DEFAULT_WALK_TINT)) }, // written tint (solved for the DISPLAYED warm gold — see the colour note)
        uCarTint: { value: new Vector3(...(o.carTint ?? DEFAULT_CAR_TINT)) }, // written tint (a steel blue at a matched written luminance)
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
    // head bands' and discs' peaks cross it, by design.
    material.defines.USE_SELECTIVE_EFFECT = 1;
    material.userData.uEffectIdsMask = { value: 0 };
    material.uniforms.uEffectIdsMask = material.userData.uEffectIdsMask;
    material.uniforms.uEmissiveColor = { value: new Vector3() };
    material.uniforms.uEmissiveIntensity = { value: 1 };
    setupMaterialForMRT(material);
    this.material = material;

    const mesh = new Mesh(geometry, material);
    // The pairs span ~11 km across the city: skip bounds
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
