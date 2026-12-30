// EXP-091: the real land-use map peels one group at a time.
// One merged, flat geometry carries the baked local coordinates
// (x = -east, z = +north); addMesh supplies PEEL_META's anchor.
// Holes are triangulated with their outer ring, as in townMap.
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, ShapeUtils, Vector2, Vector3 } from "three";
import { PEEL_GROUPS } from "./peelLayers";

type PeelLayersOptions = { heightM?: number; tints?: [number, number, number][] };
type Description = { peelLayers?: PeelLayersOptions };
export type PeelLayersConfig = MeshConfigWithSelectiveEffect & Description;
type PeelLayersUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_TINTS: [number, number, number][] = [
  [0.13, 0.48, 0.18], [0.08, 0.32, 0.75], [0.42, 0.28, 0.66], [0.52, 0.52, 0.52],
  [0.75, 0.55, 0.13], [0.30, 0.42, 0.62], [0.66, 0.64, 0.60], [1.0, 0.227, 0],
];

const vertexShader = /* glsl */ `
  attribute float aGroup;
  varying float vGroup;
  varying vec3 vPosV;
  void main() {
    vGroup = aGroup;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vPosV = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

// Keep main last: setupMaterialForMRT appends its G-buffer writes.
const fragmentShader = /* glsl */ `
  uniform float uPeel;
  uniform vec3 uTints[8];
  varying float vGroup;
  varying vec3 vPosV;
  void main() {
    // The race ribbon's MRT contract: a view-space normal for
    // the injected G-buffer write, facing the viewing direction.
    vec3 normal = normalize(cross(dFdx(vPosV), dFdy(vPosV)));
    vec3 V = normalize(-vPosV);
    if (dot(normal, V) < 0.0) normal = -normal;
    vec3 colour = uTints[int(vGroup + 0.5)];
    float alpha = (1.0 - smoothstep(vGroup, vGroup + 1.0, uPeel)) * 1.0;
    if (alpha <= 0.003) discard;
    gl_FragColor = vec4(colour, alpha);
  }
`;

export class PeelLayersDesc extends MeshDescWithSelectiveEffect<PeelLayersConfig, PeelLayersUpdate, Mesh> {
  private config: PeelLayersConfig;
  private peel = { value: 0 };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: PeelLayersConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  // The uniform shares this value object, exactly as setRace does.
  setPeel(uPeel: number): void {
    this.peel.value = uPeel;
  }

  createMesh() {
    const o = this.config.peelLayers ?? {};
    const position: number[] = [];
    const group: number[] = [];
    const index: number[] = [];
    PEEL_GROUPS.forEach((parts, g) => {
      for (const part of parts) {
        const contour = part.ring.map(([x, z]) => new Vector2(x, z));
        const holes = part.holes.map(h => h.map(([x, z]) => new Vector2(x, z)));
        // ShapeUtils handles ring winding. Its face indices refer
        // to contour followed by every hole, in that same order.
        const faces = ShapeUtils.triangulateShape(contour, holes);
        const first = position.length / 3;
        for (const point of [...contour, ...holes.flat()]) {
          position.push(point.x, o.heightM ?? 2, point.y);
          group.push(g);
        }
        for (const face of faces) index.push(first + face[0], first + face[1], first + face[2]);
      }
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute("aGroup", new BufferAttribute(new Float32Array(group), 1));
    geometry.setIndex(index);
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uPeel: this.peel,
        uTints: { value: (o.tints ?? DEFAULT_TINTS).map(tint => new Vector3(...tint)) },
      },
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    // The race desc's selective-effect wiring, with ordinary alpha
    // blending so a peeled polygon reveals the photo ground.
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
