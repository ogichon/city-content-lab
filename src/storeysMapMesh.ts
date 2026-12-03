// EXP-050 『階の地図』 — the piece's mesh descriptor. It is
// EXP-039's VolumeRidgeDesc with the EXP-050 hooks overridden:
// the SAME 1,173 H3 resolution-10 cells as EXP-039/044 (fed by
// src/storeysCells.ts, the storeys aggregation), drawn as a
// FLAT map — the vertex shader pins every tile at the tile
// height and the extrusion factor is never driven (the
// viewer's storeysMap tick calls setReveal, never
// setExtrude), because EXP-044's verdict assigned this
// quantity to the flat channel: its geography is legible in
// value shading and cannot carry an extrusion terrain.
//
// What a tile shows is decided ONLY by the class of its real
// storeys sum: ridgeData() bakes the class index (stage.ts's
// storeysClassOf rule, applied here from the same recipe
// thresholds the viewer passes as config — the recipe is the
// single source for both) and the class's discrete porcelain
// shade into aData. The fragment shader gates on the reveal
// uniforms the stage tick drives (stage.ts's storeysMapAt):
// a cell whose class has not been revealed yet renders below
// the dark mass (session 2 — so an arrival always reads as a
// lightening), the entering class flashes for flashSec in
// the fronts' flash colour, and coverage-dark cells (aData.z)
// render at the dark mass in EVERY phase — the record's
// thinness stays dark whether or not its class has been
// reached. One hue
// family (porcelain), separated by value only — the lab's
// structural-separation rule (EXP-030/047).
import type ThreeView from "@navaramap/three";
import { type ViewContext } from "@navaramap/three";
import { VolumeRidgeDesc, type RidgeCellData, type VolumeRidgeConfig } from "./volumeRidgeMesh";
import { STOREYS_CELLS, type StoreysCell } from "./storeysCells";

type StoreysMapOptions = {
  /** Ascending storeys-sum class thresholds (the recipe's). */
  thresholds?: number[];
  /** Per-class porcelain shade factors, ascending by class. */
  shades?: number[];
  /** Entry-flash duration, seconds. */
  flashSec?: number;
};
type StoreysMapConfig = VolumeRidgeConfig & { storeysMap?: StoreysMapOptions };

// The map's vertex shader: the ridge's, with the height pinned
// (aInfo.y * uTileHeight — no extrusion term at all, so the
// class index in aData.x can never leak into a height) and the
// class/shade forwarded as varyings.
const mapVertexShader = /* glsl */ `
  attribute vec3 aInfo; // x: 0 top, 1 wall; y: 0 at the foot, 1 at the head
  attribute vec3 aData; // x: class index, y: class shade, z: dark flag
  uniform float uTileHeight;
  varying vec3 vInfo; // kind, up, dark
  varying float vShade;
  varying float vClass;
  varying vec3 vPosV;
  void main() {
    vec3 p = vec3(position.x, aInfo.y * uTileHeight, position.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vPosV = mv.xyz;
    vInfo = vec3(aInfo.x, aInfo.y, aData.z);
    vShade = aData.y;
    vClass = aData.x;
    gl_Position = projectionMatrix * mv;
  }
`;

// setupMaterialForMRT appends the G-buffer writes before main()'s
// closing brace, so keep main() last (humo's discipline).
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
      // Coverage-dark, in EVERY phase: the record's thinness,
      // at this exact dark-mass colour, unchanged (session 2
      // deliberately does not touch this branch — the two
      // darks below are distinct on purpose).
      c = dark;
    } else if (vClass < uMinClass - 0.5) {
      // A standing cell whose class has not entered yet: the
      // same hue pushed below the dark mass, so every class's
      // arrival is a visible lightening. The factor is
      // calibrated to the DISPLAYED value, not the raw
      // output: the stage's night exposure stack
      // (1.7 x 1.25 = 2.125) plus three's filmic tone curve
      // and linear->sRGB output encode lift the raw value
      // several-fold at the dark end, so session 2's 0.4
      // (chosen by raw-output arithmetic for ~0.05)
      // displayed at a relative luminance of ~0.25 — the
      // dark slate of CHECK 2. 0.2 lands the displayed
      // value at ~0.05 under the calibrated chain (the B1
      // addendum in EXP-050.md). The coverage-dark branch
      // above is deliberately untouched.
      c = dark * 0.2;
    } else if (vClass > uFlashClass - 0.5 && vClass < uFlashClass + 0.5 && uFlashAge < uFlashSec) {
      // The entering class flashes — the fronts' flash colour
      // at the fronts' intensity (EXP-028/037: 0xdde3ff x 1.8).
      c = vec3(0.867, 0.890, 1.0) * 1.8;
      if (vInfo.x > 0.5) c *= 0.5;
    } else {
      // Settled: the class's discrete porcelain step, under
      // the ridge's shared light term. Walls are the tile's
      // edge — the same step, darkened.
      float shade = vShade * (0.75 + 0.45 * diff);
      if (vInfo.x > 0.5) shade *= 0.45;
      c = porcelain * shade;
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class StoreysMapDesc extends VolumeRidgeDesc {
  private mapThresholds: number[] = [];
  private mapShades: number[] = [];
  private mapFlashSec = 0.45;
  private minClassU = { value: 99 };
  private flashClassU = { value: -1 };
  private flashAgeU = { value: 99 };

  constructor(view: ThreeView, ctx: ViewContext, config: StoreysMapConfig) {
    super(view, ctx, config);
    this.mapThresholds = config.storeysMap?.thresholds ?? [];
    this.mapShades = config.storeysMap?.shades ?? [];
    this.mapFlashSec = config.storeysMap?.flashSec ?? 0.45;
  }

  /** The reveal driver: called by the viewer's stage tick
   *  from stage.ts's storeysMapAt — the lowest class on the
   *  map, the class currently flashing (-1 = none), and the
   *  seconds since the current step began. */
  setReveal(minClass: number, flashClass: number, flashAge: number): void {
    this.minClassU.value = minClass;
    this.flashClassU.value = flashClass;
    this.flashAgeU.value = flashAge;
  }

  protected override ridgeCells(): ReadonlyArray<RidgeCellData> {
    return STOREYS_CELLS;
  }

  /** aData carries this piece's own meaning: x = the cell's
   *  class index (the storeysClassOf rule applied to the
   *  cell's real storeys sum, from the recipe thresholds),
   *  y = the class's porcelain shade, z = the dark flag. */
  protected override ridgeData(cell: RidgeCellData): [number, number, number] {
    const s = (cell as StoreysCell).s;
    let cls = 0;
    for (const t of this.mapThresholds) if (s >= t) cls++;
    return [cls, this.mapShades[cls] ?? 0.3, cell.dark];
  }

  protected override ridgeShaders(): { vertexShader: string; fragmentShader: string } {
    return { vertexShader: mapVertexShader, fragmentShader: mapFragmentShader };
  }

  protected override ridgeUniforms(): Record<string, { value: unknown }> {
    return {
      uMinClass: this.minClassU,
      uFlashClass: this.flashClassU,
      uFlashAge: this.flashAgeU,
      uFlashSec: { value: this.mapFlashSec },
    };
  }
}
