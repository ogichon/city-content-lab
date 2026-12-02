// EXP-051 『用途の稜線』 — the piece's mesh descriptor. It is
// EXP-039's VolumeRidgeDesc subclassed on the parameterised
// hooks, fed by src/usageCells.ts: the SAME 1,173 H3
// resolution-10 cells, the same merged prism geometry, the same
// flip and the same fragment shading — but each cell carries
// FOUR prism heights, one per shown usage (its real volume of
// 業務施設 / 共同住宅 / 商業施設 / 運輸倉庫施設 alone, each
// divided by the drawn hexagon's base area), and a uniform
// selects which usage the field currently draws. Same ground,
// four different cities.
//
// Why the heights live in extra attributes: the base builder
// bakes ONE per-cell triple (aData) through the ridgeData()
// hook — enough for a single quantity, not for four. Rather
// than touch the proven base file, this subclass lets
// super.createMesh() build the field exactly as EXP-039 does,
// then appends two vec4 attributes (aHeights, aNorms) whose
// values are constant across each cell's vertex block. The
// builder's vertex order is deterministic — per cell, in
// ridgeCells() order: 1 centre + n ring tops + 4n wall
// vertices — so the appended arrays are written block by block
// from the same cell list, and the total is asserted against
// the built geometry's position count: if the base builder's
// order ever changes, setup fails loudly instead of drawing a
// misaligned field (the contract is also pinned in
// scripts/test-viewer.cjs).
//
// The transition between usages is NOT a height morph: the
// stage clock (stage.ts's usageRidgeAt) sinks the field fully
// to the flat map before the usage index switches, so the
// incoming usage is first read as a flat map shaded by its own
// values, then rises. A crossfade between two usages' heights
// (the looks / volumeClass form) would draw, mid-blend, a
// volume no usage ever measured — the sink/rise form keeps
// every drawn height a measured one. setExtrude is inherited;
// setUsage is this desc's own driver, called by the viewer's
// stage tick from the same frame state.
//
// The dark rule is EXP-039's, unchanged and on TOTAL coverage:
// a cell under the threshold is flat and dark in EVERY phase
// (aData.z, baked by the default ridgeData hook from the
// cell's dark flag) — including the cell centred on Tokyo
// Station itself, whose transport volume is the usage's raw
// peak but whose total record is too thin to draw (EXP-051.md).
import { BufferAttribute } from "three";
import { VolumeRidgeDesc, type RidgeCellData } from "./volumeRidgeMesh";
import { USAGE_CELLS, type UsageCell } from "./usageCells";

// The ridge's vertex shader, with the height and the flat-phase
// norm selected from the per-usage attributes by uUsage. The
// height law is the base shader's, unchanged: a dark cell is
// pinned to the tile height whatever the selected usage says.
const usageVertexShader = /* glsl */ `
  attribute vec3 aInfo; // x: 0 top, 1 wall; y: 0 at the foot, 1 at the head
  attribute vec3 aData; // z: dark flag (x/y carry the total height/norm — unused here)
  attribute vec4 aHeights; // per-usage prism heights (m), USAGE_RIDGE_ORDER
  attribute vec4 aNorms; // per-usage log-volume norms (flat-phase map shading)
  uniform float uExtrude; // 0 flat map, 1 full ridge — one global factor for every cell
  uniform float uTileHeight;
  uniform float uUsage; // the active usage index, 0..3
  varying vec3 vInfo; // kind, up, dark
  varying float vNorm;
  varying vec3 vPosV;
  void main() {
    float full0 = uUsage < 0.5 ? aHeights.x : uUsage < 1.5 ? aHeights.y : uUsage < 2.5 ? aHeights.z : aHeights.w;
    float norm0 = uUsage < 0.5 ? aNorms.x : uUsage < 1.5 ? aNorms.y : uUsage < 2.5 ? aNorms.z : aNorms.w;
    float full = max(full0, uTileHeight);
    float target = aData.z > 0.5 ? uTileHeight : full;
    float h = mix(uTileHeight, target, uExtrude);
    vec3 p = vec3(position.x, aInfo.y * h, position.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vPosV = mv.xyz;
    vInfo = vec3(aInfo.x, aInfo.y, aData.z);
    vNorm = norm0;
    gl_Position = projectionMatrix * mv;
  }
`;

// The ridge's fragment shader: the same shading law as
// EXP-039's (the constants arrive through the ridgeShading()
// hook's defaults, inherited untouched) — porcelain caps shaded
// by the selected usage's norm, darker walls, the dark mass for
// low-coverage cells. setupMaterialForMRT appends the G-buffer
// writes before main()'s closing brace, so keep main() last.
const usageFragmentShader = /* glsl */ `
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
      // Low-coverage cell: the dark mass, in every phase and
      // for every usage — the record's thinness as a dark plain.
      c = vec3(0.078, 0.110, 0.173) * (0.7 + 0.5 * diff); // 0x141c2c
    } else if (vInfo.x < 0.5) {
      // Top. Flat phase: a map tile shaded by the ACTIVE
      // usage's value; ridge phase: the porcelain cap.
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

export class UsageRidgeDesc extends VolumeRidgeDesc {
  private usageU = { value: 0 };

  /** The usage driver: called by the viewer's stage tick from
   *  stage.ts's usageRidgeAt — the beat's usage index. The tick
   *  only ever changes it while the extrusion is 0 (the clock's
   *  construction), so the switch is invisible as a switch: the
   *  flat map simply wears the next usage's values. */
  setUsage(i: number): void {
    this.usageU.value = i;
  }

  protected override ridgeCells(): ReadonlyArray<RidgeCellData> {
    return USAGE_CELLS;
  }

  protected override ridgeShaders(): { vertexShader: string; fragmentShader: string } {
    return { vertexShader: usageVertexShader, fragmentShader: usageFragmentShader };
  }

  protected override ridgeUniforms(): Record<string, { value: unknown }> {
    return { uUsage: this.usageU };
  }

  /** Build the base field, then append the per-usage
   *  attributes block by block (see the header: the builder's
   *  per-cell vertex order — 1 + n + 4n in ridgeCells() order —
   *  is the contract this relies on, asserted here). */
  override createMesh() {
    const mesh = super.createMesh();
    const cells = this.ridgeCells() as ReadonlyArray<UsageCell>;
    const count = mesh.geometry.getAttribute("position").count;
    const heights = new Float32Array(count * 4);
    const norms = new Float32Array(count * 4);
    let v = 0;
    for (const cell of cells) {
      const per = 1 + cell.ring.length + 4 * cell.ring.length;
      for (let k = 0; k < per; k++) {
        heights.set(cell.hu, (v + k) * 4);
        norms.set(cell.vnu, (v + k) * 4);
      }
      v += per;
    }
    if (v !== count) {
      throw new Error(`usage ridge: appended ${v} per-cell vertices but the built geometry has ${count} — the base builder's vertex order changed`);
    }
    mesh.geometry.setAttribute("aHeights", new BufferAttribute(heights, 4));
    mesh.geometry.setAttribute("aNorms", new BufferAttribute(norms, 4));
    return mesh;
  }
}
