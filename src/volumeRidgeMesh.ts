// EXP-039 『体積の稜線』 — the piece. One custom MeshDesc whose
// geometry is computed at runtime from real PLATEAU data: the
// offline aggregation (scripts/aggregate_volume_cells.py) folded
// 27,445 buildings into 1,173 H3 resolution-10 cells, and each cell
// becomes ONE hexagonal prism whose height is decided by volume
// alone — height = the cell's real building-volume sum (roof-edge
// area x measured height) divided by the drawn hexagon's base
// area, so each prism's geometric volume EQUALS the cell's measured
// volume (the spike review's mandatory hexagon-area rule; the
// aggregation script does the division, this file only draws).
//
// Cells whose record is too thin to trust (coverage: the share of
// the cell's buildings that have a volume, below the recipe's
// pre-registered 0.5) are laid flat and dark — they never rise:
// where the record is thin, the ridge does not grow. That is the
// piece's honesty, in form (EXP-029/033's missingness, as shape).
//
// The flip (humo's Day 20 grammar, the EXP-039 design): one global
// extrusion factor, driven by the stage clock through stage.ts's
// ridgeExtrudeAt and the viewer's tick calling setExtrude() —
// flat map (tiles shaded by value) -> the ridge rises -> hold ->
// it sinks and the loop wraps. Height lives in the vertex shader
// (uExtrude), never in a rebuilt geometry.
//
// Material: a custom ShaderMaterial on the SDK's selective-effect
// path (MeshDescWithSelectiveEffect + setupMaterialForMRT, humo's
// standard form, all symbols present in SDK 0.2.1 — EXP-039.md),
// riding the viewer's existing ccl-bloom effect. Two colours only:
// porcelain (0xbfc9d9, the EXP-037 survivor lift) and the dark
// mass (0x141c2c) for low-coverage cells. The buildings themselves
// are NOT drawn for this recipe (viewer.ts skips the tilesets):
// the prism field in the void is the whole picture.
//
// Geometry frame: local metres in the SDK's geodetic tangent frame
// at the anchor (MeshConfig.geodetic, West-Up-North: +X = West,
// +Y = Up, +Z = North), precomputed by the aggregation script.
// Placement is the viewer's: geodetic at Tokyo Station,
// terrain-referenced (the spike's proven route).
//
// EXP-044: this desc is also the storeys terrain's machinery —
// src/storeysRidgeMesh.ts subclasses it and overrides the single
// ridgeCells() hook to feed src/storeysCells.ts instead. The
// shaders know nothing of either quantity: aData.x is a prism
// height, aData.y a flat-phase shading norm, aData.z the dark
// flag, whichever aggregation baked them. Session 2 of EXP-044
// added a second hook, ridgeShading(): the fragment shader's
// shade constants are per-desc uniforms whose defaults here are
// EXP-039's literals (its rendering is unchanged); the storeys
// desc overrides them for its much lower prisms.
//
// EXP-050: three more hooks, same discipline — ridgeData()
// (what aData carries per cell), ridgeShaders() (the shader
// pair) and ridgeUniforms() (extra uniforms). Their defaults
// here reproduce this desc's behaviour exactly (the same
// attribute triple, the same module shader strings, no extra
// uniforms), so EXP-039's and EXP-044's rendering is
// unchanged; src/storeysMapMesh.ts overrides all three to draw
// the flat class map (its own shaders, class/shade attributes,
// reveal uniforms) on this same merged-geometry machinery.
import {
  MeshDescWithSelectiveEffect,
  setupMaterialForMRT,
  type MeshConfigWithSelectiveEffect,
  type MeshUpdateWithSelectiveEffect,
  type ViewContext,
} from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from "three";
import { VOLUME_CELLS } from "./volumeCells";

type VolumeRidgeOptions = {
  /** Flat-phase tile thickness, metres. Cells rise from this. */
  tileHeight?: number;
};
type Description = { volumeRidge?: VolumeRidgeOptions };
export type VolumeRidgeConfig = MeshConfigWithSelectiveEffect & Description;
type VolumeRidgeUpdate = MeshUpdateWithSelectiveEffect & Description;

const DEFAULT_TILE_HEIGHT = 1.2;

/** The cell data the desc's geometry consumes — the structural
 *  minimum of a cell record (centre, drawn outline, prism height,
 *  flat-phase shading norm, dark flag). Both generated cell
 *  modules (VolumeCell / StoreysCell) satisfy it; the desc is
 *  quantity-agnostic below this line. */
export type RidgeCellData = {
  c: [number, number];
  ring: Array<[number, number]>;
  h: number;
  vn: number;
  dark: 0 | 1;
};

/** Per-desc shading constants for the fragment shader (EXP-044
 *  session 2): top-face shade = base + slope * vn in the flat
 *  (map) and ridge (cap) phases; wall shade = (wallBase +
 *  wallSlope * up) * (wallLightBase + wallLightSlope * diff).
 *  The defaults on VolumeRidgeDesc are EXP-039's proven literals,
 *  so its rendering is unchanged; StoreysRidgeDesc overrides the
 *  hook with softer caps and darker walls (its prisms are ~20x
 *  shorter, so the step between neighbours needs the contrast). */
export type RidgeShading = {
  mapBase: number;
  mapSlope: number;
  capBase: number;
  capSlope: number;
  wallBase: number;
  wallSlope: number;
  wallLightBase: number;
  wallLightSlope: number;
};

const vertexShader = /* glsl */ `
  attribute vec3 aInfo; // x: 0 top, 1 wall; y: 0 at the foot, 1 at the head
  attribute vec3 aData; // x: prism height (m), y: log-volume norm (map shading), z: dark flag
  uniform float uExtrude; // 0 flat map, 1 full ridge — one global factor for every cell
  uniform float uTileHeight;
  varying vec3 vInfo; // kind, up, dark
  varying float vNorm;
  varying vec3 vPosV;
  void main() {
    float full = max(aData.x, uTileHeight);
    float target = aData.z > 0.5 ? uTileHeight : full;
    float h = mix(uTileHeight, target, uExtrude);
    vec3 p = vec3(position.x, aInfo.y * h, position.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vPosV = mv.xyz;
    vInfo = vec3(aInfo.x, aInfo.y, aData.z);
    vNorm = aData.y;
    gl_Position = projectionMatrix * mv;
  }
`;

// setupMaterialForMRT appends the G-buffer writes before main()'s
// closing brace, so keep main() last (humo's discipline).
const fragmentShader = /* glsl */ `
  uniform float uExtrude;
  uniform float uMapBase;
  uniform float uMapSlope;
  uniform float uCapBase;
  uniform float uCapSlope;
  uniform float uWallBase;
  uniform float uWallSlope;
  uniform float uWallLightBase;
  uniform float uWallLightSlope;
  varying vec3 vInfo;
  varying float vNorm;
  varying vec3 vPosV;
  void main() {
    // Flat shading from the surface's own slope (humo's form).
    vec3 normal = normalize(cross(dFdx(vPosV), dFdy(vPosV)));
    vec3 V = normalize(-vPosV);
    if (dot(normal, V) < 0.0) normal = -normal;
    vec3 L = normalize(vec3(-0.4, 0.7, 0.6));
    float diff = 0.5 + 0.5 * dot(normal, L);
    vec3 porcelain = vec3(0.749, 0.788, 0.851); // 0xbfc9d9
    vec3 c;
    if (vInfo.z > 0.5) {
      // Low-coverage cell: the dark mass. Laid flat, never lit,
      // never blooms — the record's thinness as a dark plain.
      c = vec3(0.078, 0.110, 0.173) * (0.7 + 0.5 * diff); // 0x141c2c
    } else if (vInfo.x < 0.5) {
      // Top. Flat phase: a map tile, shaded by value (a legend,
      // not the claim). Ridge phase: the porcelain cap — its
      // peak factor is held to 0.92 (session-2 adjustment after
      // CHECK 1: at 0.82 + 0.28 the brightest caps crossed 1.0
      // with the diffuse term and blew out to flat white,
      // weakening the height read; this material is the piece's
      // own, no shared preset is touched). The shade constants
      // arrive through the ridgeShading() hook (EXP-044
      // session 2): the defaults below reproduce this piece's
      // literals exactly; the storeys desc overrides them.
      float mapShade = uMapBase + uMapSlope * vNorm;
      float capShade = uCapBase + uCapSlope * vNorm;
      c = porcelain * mix(mapShade, capShade, uExtrude) * (0.75 + 0.45 * diff);
    } else {
      // Wall: darker toward the foot, so the ridge reads as form.
      c = porcelain * (uWallBase + uWallSlope * vInfo.y) * (uWallLightBase + uWallLightSlope * diff);
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class VolumeRidgeDesc extends MeshDescWithSelectiveEffect<VolumeRidgeConfig, VolumeRidgeUpdate, Mesh> {
  private config: VolumeRidgeConfig;
  private extrude = { value: 0 };
  private material: ShaderMaterial | undefined;

  constructor(view: ThreeView, ctx: ViewContext, config: VolumeRidgeConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  /** The flip driver: 0 = flat map, 1 = full ridge. Called by the
   *  viewer's stage tick from stage.ts's ridgeExtrudeAt — one
   *  global factor, so every prism rises together. */
  setExtrude(v: number): void {
    this.extrude.value = v;
  }

  /** The cell field this desc draws. EXP-044's StoreysRidgeDesc
   *  overrides this one hook to draw the storeys cells instead —
   *  the merged geometry, the shaders and the flip are
   *  quantity-agnostic; only the data module (and the viewer's
   *  registration / config key) differ between the two pieces. */
  protected ridgeCells(): ReadonlyArray<RidgeCellData> {
    return VOLUME_CELLS;
  }

  /** The fragment shader's shading constants (see RidgeShading).
   *  These defaults are EXP-039's literals — the values its
   *  CHECK 2 established the piece with — so the volume ridge
   *  renders exactly as before. StoreysRidgeDesc overrides this
   *  one hook, like ridgeCells(), for its own presentation. */
  protected ridgeShading(): RidgeShading {
    return {
      mapBase: 0.45, mapSlope: 0.55,
      capBase: 0.70, capSlope: 0.22,
      wallBase: 0.38, wallSlope: 0.42,
      wallLightBase: 0.7, wallLightSlope: 0.5,
    };
  }

  /** The per-cell attribute triple the geometry bakes into
   *  aData (EXP-050 hook). The default is this desc's meaning:
   *  x = prism height, y = flat-phase shading norm, z = dark
   *  flag. StoreysMapDesc overrides it to carry its class
   *  index and class shade instead — its shaders give aData
   *  their own meaning, exactly as the two terrains already
   *  give aData.x different quantities through the data. */
  protected ridgeData(cell: RidgeCellData): [number, number, number] {
    return [cell.h, cell.vn, cell.dark];
  }

  /** The shader pair the material is built from (EXP-050
   *  hook). The default returns this module's proven strings,
   *  so both terrains render exactly as before; a subclass
   *  with a different presentation (the flat class map)
   *  supplies its own pair. */
  protected ridgeShaders(): { vertexShader: string; fragmentShader: string } {
    return { vertexShader, fragmentShader };
  }

  /** Extra uniforms merged into the material after the
   *  standard set (EXP-050 hook). The default adds none;
   *  StoreysMapDesc contributes its reveal uniforms (the
   *  objects are its own fields, so its setReveal driver
   *  writes the same objects the material reads). */
  protected ridgeUniforms(): Record<string, { value: unknown }> {
    return {};
  }

  createMesh() {
    const tileHeight = this.config.volumeRidge?.tileHeight ?? DEFAULT_TILE_HEIGHT;
    const cells = this.ridgeCells();
    // One merged geometry for the whole field (humo's form): per
    // cell a top fan + one wall quad per side. Positions are the
    // GROUND outline (y = 0); the head height is the shader's.
    let vertexCount = 0;
    let indexCount = 0;
    for (const cell of cells) {
      const n = cell.ring.length;
      vertexCount += 1 + n + 4 * n;
      indexCount += 3 * n + 6 * n;
    }
    const position = new Float32Array(vertexCount * 3);
    const info = new Float32Array(vertexCount * 3);
    const data = new Float32Array(vertexCount * 3);
    const index = new Uint32Array(indexCount);
    let v = 0;
    let ix = 0;
    const put = (x: number, z: number, kind: number, up: number, cell: RidgeCellData) => {
      position.set([x, 0, z], v * 3);
      info.set([kind, up, 0], v * 3);
      data.set(this.ridgeData(cell), v * 3);
      return v++;
    };
    for (const cell of cells) {
      const n = cell.ring.length;
      const mid = put(cell.c[0], cell.c[1], 0, 1, cell);
      const first = v;
      for (const [x, z] of cell.ring) put(x, z, 0, 1, cell);
      for (let i = 0; i < n; i++) {
        index[ix++] = mid;
        index[ix++] = first + i;
        index[ix++] = first + ((i + 1) % n);
      }
      for (let i = 0; i < n; i++) {
        const [ax, az] = cell.ring[i];
        const [bx, bz] = cell.ring[(i + 1) % n];
        const a0 = put(ax, az, 1, 0, cell);
        const b0 = put(bx, bz, 1, 0, cell);
        const b1 = put(bx, bz, 1, 1, cell);
        const a1 = put(ax, az, 1, 1, cell);
        index.set([a0, b0, b1, a0, b1, a1], ix);
        ix += 6;
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("aInfo", new BufferAttribute(info, 3));
    geometry.setAttribute("aData", new BufferAttribute(data, 3));
    geometry.setIndex(new BufferAttribute(index, 1));

    const shading = this.ridgeShading();
    const shaders = this.ridgeShaders();
    const material = new ShaderMaterial({
      vertexShader: shaders.vertexShader,
      fragmentShader: shaders.fragmentShader,
      uniforms: {
        uExtrude: this.extrude,
        uTileHeight: { value: tileHeight },
        uMapBase: { value: shading.mapBase },
        uMapSlope: { value: shading.mapSlope },
        uCapBase: { value: shading.capBase },
        uCapSlope: { value: shading.capSlope },
        uWallBase: { value: shading.wallBase },
        uWallSlope: { value: shading.wallSlope },
        uWallLightBase: { value: shading.wallLightBase },
        uWallLightSlope: { value: shading.wallLightSlope },
        ...this.ridgeUniforms(),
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
