// EXP-075 『器と住人』 — the piece's mesh descriptor. The flat
// class map of the EXP-050/055/062 family, but the cells are not
// H3 hexagons: they are the field's REAL 町丁目 polygons (census
// small areas, baked by scripts/build_town_areas.py into
// src/townAreas.ts), drawn flat under the real PLATEAU
// buildings — the tilesets ARE loaded for this recipe, so each
// town lies under its own buildings, the vessel standing on its
// cell.
//
// What a town shows is decided ONLY by its class: building
// volume per resident (m3/person) under the recipe thresholds
// [400, 2000, 10000, 50000], with a zero-population town's ratio
// unbounded (the top class — stage.ts's townClassOf, applied
// here from the same recipe thresholds the viewer passes as
// config; the recipe is the single source for both). Class 0
// (below 400 m3/person — the inhabited pole: 佃・月島・日本橋
// 東岸) carries the BRIGHTEST porcelain step and class 4 the
// darkest: the colour is decided by how many people live there,
// so the near-zero core （丸の内・大手町・内幸町・霞が関・
// 有楽町・八重洲・日本橋・銀座 — 22 areas holding 35.4% of the
// field's building volume on 224 residents) assembles FIRST, as
// the ladder's dark end, and the inhabited ring arrives last
// and brightest. The shades were solved in displayed terms
// through B1's chain C (the build script; shadowpm exposure,
// the flat-map light term at pitch -40 deg).
//
// Honesty in form (the gate's limits, drawn): towns with a
// population but NO building census (67 areas in the five wards
// the tilesets do not cover) and the 22 rim-cut towns the gate
// excluded from ranking render in the coverage-dark treatment
// in EVERY phase (aData.z) — the record's thinness stays dark,
// never a zero volume. The population is the 2020 census's
// RESIDENT population （常住人口), never distributed onto
// individual buildings (the gate's bar (c)).
//
// Geometry: per polygon part, the top is triangulated with
// three's ShapeUtils (ear clipping — the census polygons are
// concave in places, so the ridge family's centroid fan does
// not apply), and the walls follow the outer ring, exactly the
// ridge family's merged-geometry discipline otherwise. The
// reveal clock is the family's: stage.ts's storeysMapAt drives
// setReveal (descending class order, accumulating, entry flash).
//
// Session 2 (EXP-075.md): the walls rise to a RIM height
// (12 m) while the tops stay at the tile height (1.2 m) — in
// session 1 the 1.2 m walls were subpixel in the wide shot, so
// a town's class colour lived only on its top, which the dense
// buildings bury; the rim puts the same colour on the town's
// sides, in the gaps between buildings. Neighbouring towns
// share boundary lines from the same census geometry, so two
// towns' walls on a shared edge are the same vertical plane:
// at 12 m that is a large coplanar overlap and the two class
// colours would z-fight along every boundary. Each town's
// wall ring is therefore inset toward its own centroid by
// 0.35 m (the tops keep the true outline), which separates
// the planes by ~0.7 m on a shared edge and reads, from the
// side, as a curb under the top's edge.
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

type TownMapOptions = {
  /** Ascending volume-per-resident class thresholds, m3/person (the recipe's). */
  thresholds?: number[];
  /** Per-class porcelain shade factors, classes 0..4 (brightest first). */
  shades?: number[];
  /** Entry-flash duration, seconds. */
  flashSec?: number;
  /** Flat tile thickness, metres. Towns rise from the ground by this. */
  tileHeight?: number;
  /** Rim wall height, metres (session 2): the outer-ring walls
   *  rise to this so the class colour shows on the towns' sides;
   *  the tops stay at tileHeight. */
  wallHeight?: number;
};
type Description = { townMap?: TownMapOptions };
export type TownMapConfig = MeshConfigWithSelectiveEffect & Description;
type TownMapUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_TILE_HEIGHT = 1.2;
const DEFAULT_WALL_HEIGHT = 12;
// How far each town's wall ring steps toward its own centroid,
// metres — enough to separate two towns' walls on a shared
// census boundary (~0.7 m apart), far below any real feature.
const WALL_INSET_M = 0.35;

// The flat-map vertex shader (the EXP-050 form): the height is
// pinned at the tile height — no extrusion term at all, so the
// class index in aData.x can never leak into a height — and the
// class/shade are forwarded as varyings.
const mapVertexShader = /* glsl */ `
  attribute vec3 aInfo; // x: 0 top, 1 wall; y: 0 at the foot, 1 at the head
  attribute vec3 aData; // x: class index, y: class shade, z: dark flag
  uniform float uTileHeight;
  uniform float uWallHeight;
  varying vec3 vInfo; // kind, up, dark
  varying float vShade;
  varying float vClass;
  varying vec3 vPosV;
  void main() {
    // Session 2: walls (kind 1) rise to the rim height, tops
    // (kind 0) stay at the tile height — the tile does not grow,
    // only its edge does.
    float h = aInfo.x > 0.5 ? uWallHeight : uTileHeight;
    vec3 p = vec3(position.x, aInfo.y * h, position.z);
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
// branches are EXP-050's, deliberately: coverage-dark in EVERY
// phase at the dark-mass colour; an unrevealed class below the
// dark mass (factor 0.2, calibrated to the DISPLAYED value under
// the B1 chain — see EXP-050.md's addendum), so every class's
// arrival is a visible lightening; the entering class flashes
// in the fronts' flash colour; settled towns take their class's
// discrete porcelain step, walls darkened.
const mapFragmentShader = /* glsl */ `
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
      // shared light term. Walls are the tile's edge — the same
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

export class TownMapDesc extends MeshDescWithSelectiveEffect<TownMapConfig, TownMapUpdate, Mesh> {
  private config: TownMapConfig;
  private material: ShaderMaterial | undefined;
  private minClassU = { value: 99 };
  private flashClassU = { value: -1 };
  private flashAgeU = { value: 99 };

  constructor(view: ThreeView, ctx: ViewContext, config: TownMapConfig) {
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

  /** aData for one town: x = class index (stage.ts's
   *  townClassOf rule applied to the town's real volume per
   *  resident, from the recipe thresholds — a zero-population
   *  town's ratio is unbounded, the top class), y = the class's
   *  porcelain shade, z = the dark flag. Dark towns carry no
   *  class (-1) and no shade: the shader's dark branch decides
   *  their colour in every phase. */
  private townData(area: TownArea): [number, number, number] {
    if (area.dark === 1) return [-1, 0, 1];
    const thresholds = this.config.townMap?.thresholds ?? [];
    const shades = this.config.townMap?.shades ?? [];
    let cls = 0;
    if (area.pop === 0) cls = thresholds.length;
    else if (area.vpr !== null) for (const t of thresholds) if (area.vpr >= t) cls++;
    return [cls, shades[cls] ?? 0.3, 0];
  }

  createMesh() {
    const tileHeight = this.config.townMap?.tileHeight ?? DEFAULT_TILE_HEIGHT;
    const wallHeight = this.config.townMap?.wallHeight ?? DEFAULT_WALL_HEIGHT;
    // One merged geometry for the whole field: per polygon part
    // an ear-clipped top (ShapeUtils — the census polygons are
    // concave, so no centroid fan) plus one wall quad per outer
    // ring edge. Positions are the GROUND outline (y = 0); the
    // tile height is the shader's. The walls follow the INSET
    // ring (insetWallRing), the tops the true ring.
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
      info.set([kind, up, 0], v * 3);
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
      vertexShader: mapVertexShader,
      fragmentShader: mapFragmentShader,
      uniforms: {
        uTileHeight: { value: tileHeight },
        uWallHeight: { value: wallHeight },
        uMinClass: this.minClassU,
        uFlashClass: this.flashClassU,
        uFlashAge: this.flashAgeU,
        uFlashSec: { value: this.config.townMap?.flashSec ?? 0.45 },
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
