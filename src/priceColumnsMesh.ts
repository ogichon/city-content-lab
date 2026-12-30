// EXP-092: one merged mesh, with survey heights interpolated on the GPU.
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, BoxGeometry, Vector3 } from "three";
import { PRICE_META, PRICE_POINTS } from "./priceHistory";

type PriceColumnsOptions = { columnM?: number };
type Description = { priceColumns?: PriceColumnsOptions };
export type PriceColumnsConfig = MeshConfigWithSelectiveEffect & Description;
type PriceColumnsUpdate = MeshUpdateWithSelectiveEffect & Description;

const vertexShader = /* glsl */ `
  attribute vec4 aKeyA;
  attribute vec4 aKeyB;
  attribute vec3 aKeyC;
  attribute float aHero;
  attribute float aMask;
  uniform float uYear;
  uniform float uKeys[11];
  varying float vH;
  varying float vHero;
  varying vec3 vPosV;

  float keyAt(int i) {
    if (i == 0) return aKeyA.x;
    if (i == 1) return aKeyA.y;
    if (i == 2) return aKeyA.z;
    if (i == 3) return aKeyA.w;
    if (i == 4) return aKeyB.x;
    if (i == 5) return aKeyB.y;
    if (i == 6) return aKeyB.z;
    if (i == 7) return aKeyB.w;
    if (i == 8) return aKeyC.x;
    if (i == 9) return aKeyC.y;
    return aKeyC.z;
  }

  // Presence is surveyed fact, not a height: bit i of the baked
  // mask is set iff the point was actually surveyed at key year i.
  float presentAt(int i) {
    return mod(floor(aMask / exp2(float(i))), 2.0);
  }

  void main() {
    int seg = 0;
    for (int i = 0; i < 10; ++i) {
      if (uYear >= uKeys[i]) seg = i;
    }
    float frac = clamp((uYear - uKeys[seg]) / (uKeys[seg + 1] - uKeys[seg]), 0.0, 1.0);
    float h0 = keyAt(seg);
    float h1 = keyAt(seg + 1);
    float p0 = presentAt(seg);
    float p1 = presentAt(seg + 1);
    // Heights interpolate only between two surveyed key years. A
    // point appears and disappears AT a key year: it never grows
    // out of, or shrinks into, a year it was not surveyed. Inside
    // a one-sided segment the point is simply absent (before its
    // first surveyed key year) or held at its last surveyed height
    // (before the key year it vanishes) — the segment selection
    // itself switches exactly at the key year.
    float h;
    if (p0 > 0.5 && p1 > 0.5) h = mix(h0, h1, frac);
    else if (p1 > 0.5) h = 0.0;
    else if (p0 > 0.5) h = h0;
    else h = 0.0;
    vH = h;
    vHero = aHero;
    vec3 pos = position;
    pos.y *= vH;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    vPosV = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

// Keep main last for the injected MRT writes.
const fragmentShader = /* glsl */ `
  varying float vH;
  varying float vHero;
  varying vec3 vPosV;
  void main() {
    vec3 normal = normalize(cross(dFdx(vPosV), dFdy(vPosV)));
    if (dot(normal, normalize(-vPosV)) < 0.0) normal = -normal;
    if (vH <= 0.05) discard;
    vec3 colour = mix(vec3(0.20, 0.28, 0.45), vec3(0.85, 0.62, 0.30), smoothstep(20.0, 150.0, vH));
    colour = mix(colour, vec3(1.0, 0.88, 0.55), smoothstep(150.0, 290.0, vH));
    if (vHero > 0.5) colour = vec3(0.92, 0.15, 0.12);
    gl_FragColor = vec4(colour * (0.75 + 0.25 * abs(normal.y)), 1.0);
  }
`;

export class PriceColumnsDesc extends MeshDescWithSelectiveEffect<PriceColumnsConfig, PriceColumnsUpdate, Mesh> {
  private config: PriceColumnsConfig;
  private year = { value: 1983 };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: PriceColumnsConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  // The uniform shares this value object, exactly as setRace does.
  setYear(year: number): void {
    this.year.value = year;
  }

  createMesh() {
    const width = this.config.priceColumns?.columnM ?? 40;
    const box = new BoxGeometry(width, 1, width).translate(0, 0.5, 0);
    const vertices = box.getAttribute("position");
    const indices = box.getIndex()!;
    const position: number[] = [];
    const keyA: number[] = [];
    const keyB: number[] = [];
    const keyC: number[] = [];
    const heroes: number[] = [];
    const masks: number[] = [];
    for (const { x, z, h, hero, mask } of PRICE_POINTS) {
      for (let i = 0; i < indices.count; i++) {
        const j = indices.getX(i);
        position.push(x + vertices.getX(j), vertices.getY(j), z + vertices.getZ(j));
        keyA.push(h[0], h[1], h[2], h[3]);
        keyB.push(h[4], h[5], h[6], h[7]);
        keyC.push(h[8], h[9], h[10]);
        heroes.push(hero);
        masks.push(mask);
      }
    }
    box.dispose();
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute("aKeyA", new BufferAttribute(new Float32Array(keyA), 4));
    geometry.setAttribute("aKeyB", new BufferAttribute(new Float32Array(keyB), 4));
    geometry.setAttribute("aKeyC", new BufferAttribute(new Float32Array(keyC), 3));
    geometry.setAttribute("aHero", new BufferAttribute(new Float32Array(heroes), 1));
    geometry.setAttribute("aMask", new BufferAttribute(new Float32Array(masks), 1));
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uYear: this.year,
        uKeys: { value: PRICE_META.keyYears },
      },
      side: DoubleSide,
      transparent: false,
      depthWrite: true,
      depthTest: true,
    });
    material.defines.USE_SELECTIVE_EFFECT = 1;
    material.userData.uEffectIdsMask = { value: 0 };
    material.uniforms.uEffectIdsMask = material.userData.uEffectIdsMask;
    material.uniforms.uEmissiveColor = { value: new Vector3() };
    material.uniforms.uEmissiveIntensity = { value: 1 };
    setupMaterialForMRT(material);
    this.material = material;
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    return mesh;
  }

  override onDestroy(): void {
    super.onDestroy();
    this.material?.dispose();
  }
}
