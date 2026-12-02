// EXP-048 — the FrontRingDesc: EXP-028『音の前線』draws its ring.
//
// Question (EXP-048.md, second-queue theme M5): EXP-028『音の前線』
// deliberately did NOT draw humo Day 11's ring — the sound front was
// encoded only as the buildings' ignition order — because the
// custom-mesh mechanism class was then unproven in CCL. EXP-039
// proved that class (MeshDesc + shader uniforms + selective bloom).
// This spike asks the narrow question that remains: can a RING be
// drawn on the ground at the front's radius, expanding at the real
// 343 m/s, driven per tick by the SAME frontRadius stage.ts already
// publishes for EXP-028 — so the ring and the ignition wave run in
// one frame and can be judged together?
//
// This desc serves two recipes: the spike (exp048-spike-ring,
// fixed 60 m band — the gate proof, now retained as a take) and
// the piece (exp048-front-ring『前線の輪』), which adds ONE
// refinement from the spike proof's reservation: at large radius
// (3–3.8 km) the fixed band thins to a few px and loses contrast
// against the pale ground, so the piece scales the band with the
// radius — band = max(bandWidth, radius x bandScale) — keeping
// the ring the same fraction (4%) of the front's own scale all
// the way out. The scaling lives in the fragment shader off a
// second uniform (uBandScale, default 0 = the spike's fixed
// band, bit-identical); the sharp leading-edge term is NOT
// scaled, so the front stays a line with a widening soft wake,
// never a diffuse zone. See EXP-048.md for the numbers.
//
// EXP-049『二つの前線』 reuses this desc UNCHANGED, twice: the
// viewer adds one instance per strike center (the SDK creates a
// fresh descriptor instance per addMesh call, so each ring keeps
// its own radius uniform and handle), both driven by the same
// published frontRadius — two simultaneous strikes, one clock.
// The desc neither knows nor cares how many instances exist.
//
// Form (humo Day 11's ring, as recorded in EXP-028.md): the ring is
// a BAND, not a line — 60 m wide at the base width, its brightness weighted to
// the leading edge — floated +15 m above the ground datum, drawn
// with NO depth test and additive blending, riding the selective
// bloom. humo's band-internal ripples (700 m spacing over a span-
// projected band kilometres wide) do not apply at a 60 m band and
// are not reproduced; his separate sharp leading-edge mesh is
// folded into this band's edge-weighted profile. One mesh, one
// uniform: the geometry is a fixed disc (radius 4,200 m — past the
// 12 s cycle's end at 343 x 12 = 4,116 m and the ~3.1 km data
// edge); the fragment shader carves the annulus out of it from
// uRadius, so the geometry is NEVER rebuilt (the volumeRidge
// pattern: form lives in the shader, the tick moves one number).
//
// Placement, honestly: the disc lies in the SDK geodetic tangent
// plane at the strike point (the recipe target = Tokyo Station,
// the same centre the viewer's front style measures building
// distances from), terrain-referenced at the anchor + the recipe's
// float height (15 m). The plane does NOT follow terrain: away
// from the anchor the real ground falls away from the tangent
// plane by earth curvature (~0.7 m at 3 km) plus local terrain
// height differences, both far below the 15 m float, so the ring
// stays above the photo ground across the field; buildings (up to
// ~235 m) DO pierce the ring plane, and because depthTest is off
// the ring draws over them — humo's form, a geometric wave laid
// over the city, not a ground-hugging decal. With depthTest and
// depthWrite both off there is no depth competition at all, so
// z-fighting is impossible BY CONSTRUCTION; the failure mode to
// judge in the Chrome proof is not flicker but whether an
// over-everything additive band still reads as the front's
// position (EXP-048.md criteria).
//
// Colour: the EXP-028 flash tint (0xdde3ff, pale violet-white).
// The profile peaks at 1.75 at the leading edge — the flash's own
// emissive order (0xdde3ff x 1.8), comfortably over the ccl-bloom
// threshold 0.55 — and falls to 0 at the band's trailing edge, so
// additive black = invisible everywhere else on the disc.
//
// Wired in viewer.ts behind the opt-in performance.frontRing flag
// (recipes exp048-spike-ring and exp048-front-ring only). No other
// recipe is affected; EXP-028 itself is untouched.
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from "three";

type FrontRingOptions = {
  /** Drawn band width, metres (the front's visible wake). */
  bandWidth?: number;
  /** EXP-048 piece refinement: the band grows with the front's
   *  radius — effective width = max(bandWidth, radius x bandScale).
   *  0 (the default, and the spike recipe) keeps the fixed band. */
  bandScale?: number;
  /** Disc radius, metres. Must exceed the front clock's maximum
   *  radius (speed x cycleSec = 343 x 12 = 4,116 m for EXP-028). */
  maxRadius?: number;
};
type Description = { frontRing?: FrontRingOptions };
export type FrontRingConfig = MeshConfigWithSelectiveEffect & Description;
type FrontRingUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_BAND_WIDTH = 60;
const DEFAULT_BAND_SCALE = 0;
const DEFAULT_MAX_RADIUS = 4200;
const RIM_SEGMENTS = 256;

const vertexShader = /* glsl */ `
  varying vec2 vLocal; // local tangent-plane position, metres (x = West, z = North)
  varying vec3 vPosV; // view-space position, for the fragment's derivative normal
  void main() {
    vLocal = position.xz;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vPosV = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

// setupMaterialForMRT appends the G-buffer writes before main()'s
// closing brace, so keep main() last (humo's discipline, as in
// volumeRidgeMesh.ts).
const fragmentShader = /* glsl */ `
  uniform float uRadius; // the front's radius, metres; < 0 = no front (hidden)
  uniform float uBandWidth;
  uniform float uBandScale; // piece: band = max(uBandWidth, uRadius x uBandScale); 0 = fixed (spike)
  uniform vec3 uTint;
  varying vec2 vLocal;
  varying vec3 vPosV;
  void main() {
    // setupMaterialForMRT's injected G-buffer write references a
    // view-space variable named "normal" (the SDK's documented
    // contract for custom ShaderMaterials: "the fragment shader
    // must expose a view-space normal", default name "normal").
    // The aerial-perspective effect keeps the normal buffer
    // allocated in this view, so the write is live code, not a
    // no-op macro — without this declaration the program fails to
    // compile and the mesh silently draws nothing (the spike's
    // first Chrome proof: ring invisible in every frame, no
    // on-screen error). The ridge desc satisfies the same contract
    // with a derivative normal; a flat disc takes the same form.
    vec3 normal = normalize(cross(dFdx(vPosV), dFdy(vPosV)));
    vec3 V = normalize(-vPosV);
    if (dot(normal, V) < 0.0) normal = -normal;
    float r = length(vLocal);
    float d = uRadius - r; // distance behind the leading edge
    // Effective band width: the spike's fixed uBandWidth, or — for
    // the piece (uBandScale > 0) — grown in proportion to the
    // front's own radius once that exceeds the base width, so the
    // ring keeps its screen width instead of decaying to a
    // hairline at 3-4 km (EXP-048.md). With uBandScale = 0 this is
    // exactly uBandWidth at every radius (the spike, bit-identical).
    float bandW = max(uBandWidth, uRadius * uBandScale);
    float intensity = 0.0;
    if (uRadius >= 0.0 && d >= 0.0 && d <= bandW) {
      // Leading-edge-weighted profile: a soft body falling to the
      // trailing edge, plus an exponential edge term so the front
      // itself reads as a sharp line (humo's separate edge mesh,
      // folded in). Peak = 0.85 + 0.9 = 1.75 at d = 0. The edge
      // term's 9 m decay is absolute — NOT scaled with bandW — so
      // scaling widens only the soft wake behind the same sharp
      // front line.
      float body = pow(1.0 - d / bandW, 1.6);
      float edge = exp(-d / 9.0);
      intensity = 0.85 * body + 0.9 * edge;
    }
    // Additive blending: black adds nothing, so the disc outside
    // the band is invisible without any discard.
    gl_FragColor = vec4(uTint * intensity, 1.0);
  }
`;

export class FrontRingDesc extends MeshDescWithSelectiveEffect<FrontRingConfig, FrontRingUpdate, Mesh> {
  private config: FrontRingConfig;
  private radius = { value: -1 };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: FrontRingConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The front driver: the stage tick hands this the SAME
   *  frontRadius stage.ts publishes for the front performance
   *  (343 m/s x seconds since the cycle's flash). -1 hides the
   *  ring (the pre-stage / reset state). One number per tick; the
   *  geometry never changes (the ridge's setExtrude pattern). */
  setRadius(v: number): void {
    this.radius.value = v;
  }

  createMesh() {
    const bandWidth = this.config.frontRing?.bandWidth ?? DEFAULT_BAND_WIDTH;
    const bandScale = this.config.frontRing?.bandScale ?? DEFAULT_BAND_SCALE;
    const maxRadius = this.config.frontRing?.maxRadius ?? DEFAULT_MAX_RADIUS;
    // One disc, a triangle fan in the local XZ plane (y = 0). The
    // fragment shader computes the radius from the interpolated
    // local position, which is affine-exact across each fan
    // triangle, so a single fan needs no radial subdivision.
    const position = new Float32Array((RIM_SEGMENTS + 2) * 3);
    const index = new Uint32Array(RIM_SEGMENTS * 3);
    position.set([0, 0, 0], 0);
    for (let i = 0; i < RIM_SEGMENTS; i++) {
      const a = (i / RIM_SEGMENTS) * Math.PI * 2;
      position.set([Math.cos(a) * maxRadius, 0, Math.sin(a) * maxRadius], (i + 1) * 3);
    }
    for (let i = 0; i < RIM_SEGMENTS; i++) {
      index.set([0, i + 1, ((i + 1) % RIM_SEGMENTS) + 1], i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setIndex(new BufferAttribute(index, 1));

    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uRadius: this.radius,
        uBandWidth: { value: bandWidth },
        uBandScale: { value: bandScale },
        uTint: { value: new Vector3(0.867, 0.890, 1.0) }, // 0xdde3ff, the EXP-028 flash tint
      },
      side: DoubleSide,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: false, // humo's form: the wave is drawn over the city, never occluded
    });
    // Selective bloom: the same MRT wiring as the ridge — the
    // shader's colour is written to the emissive buffer as-is, so
    // the band's bright leading edge blooms on ccl-bloom while its
    // black remainder contributes nothing.
    material.defines.USE_SELECTIVE_EFFECT = 1;
    material.userData.uEffectIdsMask = { value: 0 };
    material.uniforms.uEffectIdsMask = material.userData.uEffectIdsMask;
    material.uniforms.uEmissiveColor = { value: new Vector3() };
    material.uniforms.uEmissiveIntensity = { value: 1 };
    setupMaterialForMRT(material);
    this.material = material;

    const mesh = new Mesh(geometry, material);
    // The disc spans kilometres from the anchor: skip bounds-based
    // culling (the ridge's discipline).
    mesh.frustumCulled = false;
    // Draw late among transparents: the wave lies over the city.
    mesh.renderOrder = 10;
    return mesh;
  }

  override onDestroy(): void {
    super.onDestroy();
    this.material?.dispose();
  }
}
