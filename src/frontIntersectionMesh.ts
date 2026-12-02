// EXP-049 session 2 — the FrontIntersectionDesc: a marker for the
// two rings' intersection points.
//
// Why this exists (EXP-049.md, CHECK 1): with two simultaneous
// fronts, a building on the perpendicular bisector flashes exactly
// when an intersection passes it — but its flash is mathematically
// IDENTICAL to ordinary ring arrival (it sits on both rings at
// once), so the crease event, the piece's whole claim, had no
// visual signature of its own. The intersections' journey was
// trackable only as the rings' crossing geometry in the wide shot.
// This marker makes the computed intersection itself visible: a
// small bright disc placed each tick at the point stage.ts's pure
// frontIntersectionPoints publishes. It is data, not decoration —
// the disc sits exactly where the two fronts' arrival times are
// equal, and it exists only while the intersections do (it is
// hidden before the rings touch at radius D/2, ~2.94 s into each
// cycle). It is NOT a third front: it does not expand, it does not
// ignite anything, it is a point that travels.
//
// Form: a sibling of FrontRingDesc (EXP-048), deliberately NOT an
// extension of it — the ring carves an annulus out of a fixed
// 4,200 m disc by radius uniform; the marker is a filled soft disc
// of radius 75 m whose CENTRE moves. The geometry is one small
// disc built once in the anchor's local tangent plane; the tick
// hands the descriptor the intersection's offset from the anchor
// (the recipe target = centers[0]) as a single vec2 uniform
// (x = West, z = North — the SDK's geodetic tangent frame, the
// convention EXP-039's volumeCells module records), and the vertex
// shader translates the disc by it. The viewer adds ONE instance
// per intersection (east, west), both anchored at the target, both
// floating at the frontRing height so the marker lies in the same
// plane as the rings it marks. Like the rings: additive blending,
// NO depth test or depth write (drawn over the city, z-fighting
// impossible by construction), selective bloom via the same MRT
// wiring, frustumCulled off (the shader moves the disc kilometres
// from the anchor, outside its built bounds).
//
// Brightness: the disc peaks at 1.75 at its centre — the ring's
// own leading-edge peak, the fronts' light order — and falls
// smoothly to 0 at the 75 m rim, so where a marker overlaps a ring
// the crossing reads as the fronts' light concentrated, and
// elsewhere the disc is a small travelling knot of the same pale
// tint (0xdde3ff, the EXP-028 flash tint). 75 m across the field's
// framings (1,650–2,800 m) is a point, not a zone: at the Sumida
// crossing radius the ring's own band is ~71 m wide, so the marker
// is the same order as the line it sits on, never a third shape.
//
// Wired in viewer.ts ONLY for two-center front recipes (today:
// exp049-two-fronts). EXP-028/048 never create an instance.
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector2, Vector3 } from "three";

type FrontIntersectionOptions = {
  /** Marker disc radius, metres. Small and point-like by design:
   *  it marks a computed point, it is not a front. */
  radius?: number;
};
type Description = { frontIntersection?: FrontIntersectionOptions };
export type FrontIntersectionConfig = MeshConfigWithSelectiveEffect & Description;
type FrontIntersectionUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_RADIUS = 75;
const DISC_SEGMENTS = 48;

const vertexShader = /* glsl */ `
  uniform vec2 uOffset; // disc centre in the anchor frame, metres (x = West, z = North)
  varying vec2 vLocal; // disc-local position, metres (for the radial falloff)
  varying vec3 vPosV; // view-space position, for the fragment's derivative normal
  void main() {
    vLocal = position.xz;
    vec3 p = position;
    p.x += uOffset.x;
    p.z += uOffset.y;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vPosV = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

// setupMaterialForMRT appends the G-buffer writes before main()'s
// closing brace, so keep main() last (humo's discipline, as in
// frontRingMesh.ts / volumeRidgeMesh.ts).
const fragmentShader = /* glsl */ `
  uniform float uRadius; // marker disc radius, metres
  uniform float uIntensity; // 0 = hidden (no intersection right now), 1 = lit
  uniform vec3 uTint;
  varying vec2 vLocal;
  varying vec3 vPosV;
  void main() {
    // setupMaterialForMRT's injected G-buffer write references a
    // view-space variable named "normal" (the SDK's documented
    // contract for custom ShaderMaterials) — the same declaration
    // the ring and ridge descs carry; without it the program
    // fails to compile and the mesh silently draws nothing.
    vec3 normal = normalize(cross(dFdx(vPosV), dFdy(vPosV)));
    vec3 V = normalize(-vPosV);
    if (dot(normal, V) < 0.0) normal = -normal;
    float r = length(vLocal);
    // Filled soft disc: peak 1.75 at the centre (the ring's
    // leading-edge peak — the fronts' own light order), smooth
    // falloff to exactly 0 at the rim, so additive black makes
    // everything outside the disc invisible without any discard.
    float t = clamp(1.0 - r / uRadius, 0.0, 1.0);
    float intensity = uIntensity * 1.75 * pow(t, 1.5);
    gl_FragColor = vec4(uTint * intensity, 1.0);
  }
`;

export class FrontIntersectionDesc extends MeshDescWithSelectiveEffect<FrontIntersectionConfig, FrontIntersectionUpdate, Mesh> {
  private config: FrontIntersectionConfig;
  private offset = { value: new Vector2(0, 0) };
  private intensity = { value: 0 };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: FrontIntersectionConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The intersection driver: the stage tick hands this the
   *  intersection's offset from the anchor in the anchor's tangent
   *  frame (westM = -east, northM — the viewer converts the
   *  published lng/lat with frontDistanceAt's constants), and
   *  whether the intersection exists this tick. Hidden (intensity
   *  0) is the initial state and the pre-touch state: before the
   *  rings meet there is nothing to mark. One call per tick; the
   *  geometry never changes (the ring's setRadius pattern). */
  setPoint(westM: number, northM: number, on: boolean): void {
    this.offset.value.set(westM, northM);
    this.intensity.value = on ? 1 : 0;
  }

  createMesh() {
    const radius = this.config.frontIntersection?.radius ?? DEFAULT_RADIUS;
    // One small disc, a triangle fan in the local XZ plane (y = 0),
    // built once; the vertex shader moves it by uOffset.
    const position = new Float32Array((DISC_SEGMENTS + 2) * 3);
    const index = new Uint32Array(DISC_SEGMENTS * 3);
    position.set([0, 0, 0], 0);
    for (let i = 0; i < DISC_SEGMENTS; i++) {
      const a = (i / DISC_SEGMENTS) * Math.PI * 2;
      position.set([Math.cos(a) * radius, 0, Math.sin(a) * radius], (i + 1) * 3);
    }
    for (let i = 0; i < DISC_SEGMENTS; i++) {
      index.set([0, i + 1, ((i + 1) % DISC_SEGMENTS) + 1], i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setIndex(new BufferAttribute(index, 1));

    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uOffset: this.offset,
        uIntensity: this.intensity,
        uRadius: { value: radius },
        uTint: { value: new Vector3(0.867, 0.890, 1.0) }, // 0xdde3ff, the EXP-028 flash tint
      },
      side: DoubleSide,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: false, // the rings' form: the wave layer is drawn over the city, never occluded
    });
    // Selective bloom: the same MRT wiring as the ring — the
    // shader's colour is written to the emissive buffer as-is, so
    // the marker blooms on ccl-bloom while its black remainder
    // contributes nothing.
    material.defines.USE_SELECTIVE_EFFECT = 1;
    material.userData.uEffectIdsMask = { value: 0 };
    material.uniforms.uEffectIdsMask = material.userData.uEffectIdsMask;
    material.uniforms.uEmissiveColor = { value: new Vector3() };
    material.uniforms.uEmissiveIntensity = { value: 1 };
    setupMaterialForMRT(material);
    this.material = material;

    const mesh = new Mesh(geometry, material);
    // The shader moves the disc kilometres from the anchor: skip
    // bounds-based culling (the ring's discipline).
    mesh.frustumCulled = false;
    // Draw with the wave layer, after the rings (renderOrder 10);
    // additive blending is order-independent, this only states
    // the layering intent — the marker sits on the crossing.
    mesh.renderOrder = 11;
    return mesh;
  }

  override onDestroy(): void {
    super.onDestroy();
    this.material?.dispose();
  }
}
