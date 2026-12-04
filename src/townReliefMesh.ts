// EXP-078 『器と住人・再抽選』 — the piece's mesh descriptor.
// The EXP-075 re-draw under its bank-return prescription
// (EXP-075.md): the same real 町丁目 polygons, the same classes
// (building volume per resident under [400, 2000, 10000, 50000],
// stage.ts's townClassOf from the same recipe thresholds), the
// same displayed-luminance ladder on the top faces (B1 chain C,
// solved in scripts/build_town_areas.py) — but the class is
// ALSO carried on a channel the buildings cannot occlude:
// each town is a MESA whose top stands at its class's relief
// height (the recipe's heights, classes 0..4 = [2, 6, 10, 16,
// 24] m — the inhabited pole lowest, the hollow core a raised
// dark plateau), so in the wide hold the class reads as
// physical relief (tops + side faces) as well as brightness.
// The heights are capped per class against the gate census's
// own building heights (EXP-078.md): the buried share of each
// class's building VOLUME stays in single digits (0.00 / 0.29 /
// 1.43 / 2.79 / 5.64 %), so the measured city survives the
// ground-form essentially whole; the buildings keep their true
// bases on the terrain as before and pierce their mesas.
//
// Honesty in form (unchanged from EXP-075): towns with a
// population but NO building census (67) and the 22 rim-cut
// towns carry no class and stay FLAT — a 1.2 m coverage-dark
// sheet in every phase (aData.z), never a relief, never a zero
// volume. The population is the 2020 census's RESIDENT
// population （常住人口）, never distributed onto individual
// buildings (the gate's bar (c)).
//
// Geometry: EXP-075's discipline — per polygon part, the top
// is triangulated with three's ShapeUtils (ear clipping; the
// census polygons are concave), the walls follow the outer
// ring inset 0.35 m toward the part's own centroid (shared
// census boundaries would otherwise put two towns' walls on
// the same vertical plane; the inset separates them by
// ~0.7 m). The mesa height rides in aInfo.z: tops sit at it,
// walls scale by their up factor — one law for classed mesas
// and the flat dark sheet alike. The reveal clock is the
// family's: stage.ts's storeysMapAt drives setReveal
// (descending class order, accumulating, entry flash); an
// unrevealed town already stands at its full height in the
// unrevealed dark (dark x 0.2) — presence in darkness, arrival
// as light, the family's grammar — so the relief geography is
// never hidden, only unlit, before its class enters.
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, ShapeUtils, Vector2, Vector3 } from "three";
import { TOWN_AREAS, type TownArea } from "./townAreas";

type TownReliefOptions = {
  /** Ascending volume-per-resident class thresholds, m3/person (the recipe's). */
  thresholds?: number[];
  /** Per-class porcelain shade factors, classes 0..4 (brightest first). */
  shades?: number[];
  /** Per-class mesa heights, metres, classes 0..4 (the inhabited pole lowest). */
  heights?: number[];
  /** Entry-flash duration, seconds. */
  flashSec?: number;
  /** The coverage-dark sheet's thickness, metres. Dark towns stay at this — flat. */
  tileHeight?: number;
};
type Description = { townRelief?: TownReliefOptions };
export type TownReliefConfig = MeshConfigWithSelectiveEffect & Description;
type TownReliefUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_TILE_HEIGHT = 1.2;
// How far each town's wall ring steps toward its own centroid,
// metres — enough to separate two towns' walls on a shared
// census boundary (~0.7 m apart), far below any real feature.
const WALL_INSET_M = 0.35;

// The relief vertex shader: aInfo.z carries the town's mesa
// height, so the class index in aData.x reaches the height
// ONLY through the baked per-town height (the desc computes it
// from the recipe's heights by the town's class; dark towns
// bake the flat tile height). Tops sit at the height; walls
// scale by their up factor. Class/shade/dark are forwarded as
// varyings, exactly EXP-075's flat-map form otherwise.
const reliefVertexShader = /* glsl */ `
  attribute vec3 aInfo; // x: 0 top, 1 wall; y: 0 at the foot, 1 at the head; z: the town's mesa height
  attribute vec3 aData; // x: class index, y: class shade, z: dark flag
  varying vec3 vInfo; // kind, up, dark
  varying float vShade;
  varying float vClass;
  varying vec3 vPosV;
  void main() {
    float h = aInfo.x > 0.5 ? aInfo.y * aInfo.z : aInfo.z;
    vec3 p = vec3(position.x, h, position.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vPosV = mv.xyz;
    vInfo = vec3(aInfo.x, aInfo.y, aData.z);
    vShade = aData.y;
    vClass = aData.x;
    gl_Position = projectionMatrix * mv;
  }
`;

// setupMaterialForMRT appends the G-buffer writes before main()'s
// closing brace, so keep main() last (humo's discipline). The
// branches are EXP-075's, deliberately: coverage-dark in EVERY
// phase at the dark-mass colour; an unrevealed class below the
// dark mass (factor 0.2, calibrated to the DISPLAYED value under
// the B1 chain), so every class's arrival is a visible
// lightening; the entering class flashes in the fronts' flash
// colour; settled towns take their class's discrete porcelain
// step, walls darkened (x0.45 — the side faces carry the class
// at a darker step of the same ladder, EXP-078.md's displayed
// side range).
const reliefFragmentShader = /* glsl */ `
  uniform float uMinClass; // lowest class index on the map (classCount = none yet)
  uniform float uFlashClass; // the class that just entered, -1 = none
  uniform float uFlashAge; // seconds since the current step began
  uniform float uFlashSec;
  varying vec3 vInfo;
  varying float vShade;
  varying float vClass;
  varying vec3 vPosV;
  void main() {
    // Flat shading from the surface's own slope (the ridge's form).
    vec3 normal = normalize(cross(dFdx(vPosV), dFdy(vPosV)));
    vec3 V = normalize(-vPosV);
    if (dot(normal, V) < 0.0) normal = -normal;
    vec3 L = normalize(vec3(-0.4, 0.7, 0.6));
    float diff = 0.5 + 0.5 * dot(normal, L);
    vec3 porcelain = vec3(0.749, 0.788, 0.851); // 0xbfc9d9
    vec3 dark = vec3(0.078, 0.110, 0.173) * (0.7 + 0.5 * diff); // 0x141c2c
    vec3 c;
    if (vInfo.z > 0.5) {
      // Coverage-dark, in EVERY phase: no building census, or a
      // rim-cut town outside the ranking — the record's
      // thinness, at this exact dark-mass colour, unchanged.
      c = dark;
    } else if (vClass < uMinClass - 0.5) {
      // A standing town whose class has not entered yet: the
      // same hue pushed below the dark mass, so every class's
      // arrival is a visible lightening (the factor is the
      // family's calibrated 0.2, chosen on the DISPLAYED value).
      c = dark * 0.2;
    } else if (vClass > uFlashClass - 0.5 && vClass < uFlashClass + 0.5 && uFlashAge < uFlashSec) {
      // The entering class flashes — the fronts' flash colour
      // at the fronts' intensity (EXP-028/037: 0xdde3ff x 1.8).
      c = vec3(0.867, 0.890, 1.0) * 1.8;
      if (vInfo.x > 0.5) c *= 0.5;
    } else {
      // Settled: the class's discrete porcelain step, under the
      // shared light term. Walls are the mesa's side — the same
      // step, darkened.
      float shade = vShade * (0.75 + 0.45 * diff);
      if (vInfo.x > 0.5) shade *= 0.45;
      c = porcelain * shade;
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

/** A part's wall ring: the true ring stepped toward its own
 *  vertex-mean centroid by WALL_INSET_M (less where the part is
 *  too small to take the full step), so two towns sharing a
 *  census boundary never draw the same vertical plane. */
function insetWallRing(ring: Array<[number, number]>): Array<[number, number]> {
  const n = ring.length;
  let cx = 0;
  let cz = 0;
  for (const [x, z] of ring) { cx += x; cz += z; }
  cx /= n;
  cz /= n;
  return ring.map(([x, z]) => {
    const dx = cx - x;
    const dz = cz - z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return [x, z] as [number, number];
    const step = Math.min(WALL_INSET_M, d * 0.5);
    return [x + (dx / d) * step, z + (dz / d) * step] as [number, number];
  });
}

export class TownReliefDesc extends MeshDescWithSelectiveEffect<TownReliefConfig, TownReliefUpdate, Mesh> {
  private config: TownReliefConfig;
  private material: ShaderMaterial | undefined;
  private minClassU = { value: 99 };
  private flashClassU = { value: -1 };
  private flashAgeU = { value: 99 };

  constructor(view: ThreeView, ctx: ViewContext, config: TownReliefConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The reveal driver: called by the viewer's stage tick from
   *  stage.ts's storeysMapAt (the family's assembly clock) — the
   *  lowest class on the map, the class currently flashing
   *  (-1 = none), and the seconds since the current step began. */
  setReveal(minClass: number, flashClass: number, flashAge: number): void {
    this.minClassU.value = minClass;
    this.flashClassU.value = flashClass;
    this.flashAgeU.value = flashAge;
  }

  /** The town's class under the recipe thresholds (stage.ts's
   *  townClassOf rule, applied here from the same values the
   *  viewer passes as config; a zero-population town's ratio is
   *  unbounded, the top class). -1 for dark towns. */
  private townClass(area: TownArea): number {
    if (area.dark === 1) return -1;
    const thresholds = this.config.townRelief?.thresholds ?? [];
    let cls = 0;
    if (area.pop === 0) cls = thresholds.length;
    else if (area.vpr !== null) for (const t of thresholds) if (area.vpr >= t) cls++;
    return cls;
  }

  /** aData for one town: x = class index, y = the class's
   *  porcelain shade, z = the dark flag. Dark towns carry no
   *  class (-1) and no shade: the shader's dark branch decides
   *  their colour in every phase. */
  private townData(area: TownArea): [number, number, number] {
    const cls = this.townClass(area);
    if (cls < 0) return [-1, 0, 1];
    const shades = this.config.townRelief?.shades ?? [];
    return [cls, shades[cls] ?? 0.3, 0];
  }

  /** The town's mesa height (aInfo.z): its class's relief
   *  height from the recipe, or the flat tile height for dark
   *  towns — no-census and rim-cut towns NEVER take a relief:
   *  their sheet stays at the tile height in every phase. */
  private townHeight(area: TownArea): number {
    const cls = this.townClass(area);
    if (cls < 0) return this.config.townRelief?.tileHeight ?? DEFAULT_TILE_HEIGHT;
    const heights = this.config.townRelief?.heights ?? [];
    return heights[cls] ?? DEFAULT_TILE_HEIGHT;
  }

  createMesh() {
    // One merged geometry for the whole field: per polygon part
    // an ear-clipped top (ShapeUtils — the census polygons are
    // concave, so no centroid fan) plus one wall quad per outer
    // ring edge. Positions are the GROUND outline (y = 0); the
    // mesa height is the shader's, from aInfo.z. The walls
    // follow the INSET ring (insetWallRing), the tops the true
    // ring.
    let vertexCount = 0;
    let indexCount = 0;
    type PartGeom = { top: Array<[number, number]>; faces: number[][]; wall: Array<[number, number]>; area: TownArea };
    const parts: PartGeom[] = [];
    for (const area of TOWN_AREAS) {
      for (const part of area.parts) {
        const contour = part.ring.map(([x, z]) => new Vector2(x, z));
        const holes = part.holes.map(h => h.map(([x, z]) => new Vector2(x, z)));
        const faces = ShapeUtils.triangulateShape(contour, holes);
        parts.push({ top: part.ring, faces, wall: insetWallRing(part.ring), area });
        vertexCount += part.ring.length + 4 * part.ring.length;
        indexCount += 3 * faces.length + 6 * part.ring.length;
      }
    }
    const position = new Float32Array(vertexCount * 3);
    const info = new Float32Array(vertexCount * 3);
    const data = new Float32Array(vertexCount * 3);
    const index = new Uint32Array(indexCount);
    let v = 0;
    let ix = 0;
    const put = (x: number, z: number, kind: number, up: number, area: TownArea) => {
      position.set([x, 0, z], v * 3);
      info.set([kind, up, this.townHeight(area)], v * 3);
      data.set(this.townData(area), v * 3);
      return v++;
    };
    for (const part of parts) {
      const first = v;
      for (const [x, z] of part.top) put(x, z, 0, 1, part.area);
      for (const face of part.faces) {
        index[ix++] = first + face[0];
        index[ix++] = first + face[1];
        index[ix++] = first + face[2];
      }
      const n = part.wall.length;
      for (let i = 0; i < n; i++) {
        const [ax, az] = part.wall[i];
        const [bx, bz] = part.wall[(i + 1) % n];
        const a0 = put(ax, az, 1, 0, part.area);
        const b0 = put(bx, bz, 1, 0, part.area);
        const b1 = put(bx, bz, 1, 1, part.area);
        const a1 = put(ax, az, 1, 1, part.area);
        index.set([a0, b0, b1, a0, b1, a1], ix);
        ix += 6;
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("aInfo", new BufferAttribute(info, 3));
    geometry.setAttribute("aData", new BufferAttribute(data, 3));
    geometry.setIndex(new BufferAttribute(index, 1));

    const material = new ShaderMaterial({
      vertexShader: reliefVertexShader,
      fragmentShader: reliefFragmentShader,
      uniforms: {
        uMinClass: this.minClassU,
        uFlashClass: this.flashClassU,
        uFlashAge: this.flashAgeU,
        uFlashSec: { value: this.config.townRelief?.flashSec ?? 0.45 },
      },
      side: DoubleSide, // derivative normals are flipped to the viewer in the shader
    });
    // Selective bloom: the shader's colour is written to the
    // emissive buffer as-is (humo's wiring; the base class's
    // updateEffectIdsMask handles a single Mesh like this one).
    material.defines.USE_SELECTIVE_EFFECT = 1;
    material.userData.uEffectIdsMask = { value: 0 };
    material.uniforms.uEffectIdsMask = material.userData.uEffectIdsMask;
    material.uniforms.uEmissiveColor = { value: new Vector3() };
    material.uniforms.uEmissiveIntensity = { value: 1 };
    setupMaterialForMRT(material);
    this.material = material;

    const mesh = new Mesh(geometry, material);
    // Positions are placed in the shader: skip bounds-based culling.
    mesh.frustumCulled = false;
    return mesh;
  }

  override onDestroy(): void {
    super.onDestroy();
    this.material?.dispose();
  }
}
