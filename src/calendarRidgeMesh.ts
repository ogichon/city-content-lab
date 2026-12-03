// EXP-058 『暦の稜線』 — the piece's mesh descriptor. It is
// EXP-039's VolumeRidgeDesc subclassed on the parameterised
// hooks, fed by the SAME src/volumeCells.ts (the same 1,173
// H3 resolution-10 cells, the same real-volume prism heights,
// the same coverage dark rule) — with one mechanism extension:
// a PER-CLASS extrusion factor evaluated in the vertex
// shader. Each cell carries its volume class as an attribute
// (aClass, appended after the base build, the EXP-051/052
// pattern): the class of the cell's real volume sum under
// EXP-041's thresholds (the volumeClassOf rule — count of
// thresholds met-or-exceeded; a cell with no positive volume
// has no class, -1, and never stands). A uniform array
// carries the five class factors (uClassFactors, driven by
// the viewer's tick from stage.ts's calendarRidgeFactorsAt):
// a class whose factor is 1 stands at its full real height, a
// class at 0 lies flat as a map tile, and between days the
// factors smoothstep so the silhouette re-composes instead of
// popping (the day itself still cuts hard — date, caption and
// standing rule change at the boundary; only the prisms'
// travel is eased, over the day's first fraction).
//
// Which classes stand is the calendar's: stage.ts's
// calendarRidgeClassStands — 粋 days all five, 雅 days the
// top class alone (the re-cut recorded in EXP-058.md), 幟 /
// special days none. The dark rule keeps EXP-039's
// precedence exactly: the dark pin (target = tile height for
// a coverage-dark cell) is applied BEFORE the class factor
// multiplies the mix, so a dark cell is the tile height
// whatever its class says — the eight dark cells whose volume
// would put them in the top class never stand even on 粋
// days (the record's thinness outranks the calendar).
//
// The fragment shading is EXP-039's law with the per-cell
// factor (vFactor) in place of the global extrusion (the
// EXP-052 form): a flat class is a map tile at the flat map's
// shading — visible as a shaded field, NOT darkened, NOT
// absent — and a standing class is the porcelain ridge. Flat
// and dark stay two different states, in the shader as in
// the captions.
import type ThreeView from "@navaramap/three";
import { type ViewContext } from "@navaramap/three";
import { BufferAttribute } from "three";
import { VolumeRidgeDesc, type RidgeCellData, type VolumeRidgeConfig } from "./volumeRidgeMesh";
import { VOLUME_CELLS, type VolumeCell } from "./volumeCells";

type CalendarRidgeOptions = {
  /** Ascending volume class thresholds, m3 (the recipe's —
   *  EXP-041's volThresholds; the recipe is the single source,
   *  the StoreysMapDesc pattern). */
  thresholds?: number[];
};
type CalendarRidgeConfig = VolumeRidgeConfig & { calendarRidge?: CalendarRidgeOptions };

const CLASS_COUNT = 5;

// The ridge's vertex shader, with the per-class factor. The
// height law is the base shader's, unchanged apart from the
// factor: the dark pin comes first, then the class factor
// multiplies the extrusion mix (uExtrude is the global
// enable, driven to 1 by the tick — the calendar alone
// decides every prism's height).
const calendarVertexShader = /* glsl */ `
  attribute vec3 aInfo; // x: 0 top, 1 wall; y: 0 at the foot, 1 at the head
  attribute vec3 aData; // x: prism height (m), y: log-volume norm (map shading), z: dark flag
  attribute float aClass; // the cell's volume class, 0..4 (-1 = no class: never stands)
  uniform float uExtrude; // global enable (driven to 1: this piece has no flip clock)
  uniform float uTileHeight;
  uniform float uClassFactors[5]; // per-class extrusion factors, lowest class first
  varying vec3 vInfo; // kind, up, dark
  varying float vNorm;
  varying float vFactor; // this cell's extrusion factor (uExtrude x its class factor)
  varying vec3 vPosV;
  void main() {
    float classFactor = aClass < -0.5 ? 0.0 : uClassFactors[int(aClass + 0.5)];
    float full = max(aData.x, uTileHeight);
    float target = aData.z > 0.5 ? uTileHeight : full;
    float e = uExtrude * classFactor;
    float h = mix(uTileHeight, target, e);
    vec3 p = vec3(position.x, aInfo.y * h, position.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vPosV = mv.xyz;
    vInfo = vec3(aInfo.x, aInfo.y, aData.z);
    vNorm = aData.y;
    vFactor = e;
    gl_Position = projectionMatrix * mv;
  }
`;

// The ridge's fragment shader: EXP-039's shading law (the
// constants arrive through the ridgeShading() hook's
// defaults, inherited untouched) with the per-cell factor
// driving the map/cap mix, exactly as EXP-052's gate shader:
// a cell whose class is flat is a map tile at the flat map's
// shading, a standing cell is the porcelain cap, and the
// re-composition blends the two as the prism travels.
// setupMaterialForMRT appends the G-buffer writes before
// main()'s closing brace, so keep main() last.
const calendarFragmentShader = /* glsl */ `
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
  varying float vFactor;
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
      // never blooms — the record's thinness as a dark plain,
      // on every day of the calendar.
      c = vec3(0.078, 0.110, 0.173) * (0.7 + 0.5 * diff); // 0x141c2c
    } else if (vInfo.x < 0.5) {
      // Top. The map/cap mix is driven by THIS CELL's class
      // factor (vFactor), not the global extrusion: a flat
      // class is a map tile at the flat map's shading, a
      // standing class is the porcelain cap, and the day
      // boundary's re-composition blends the two as the
      // prism rises or sinks.
      float mapShade = uMapBase + uMapSlope * vNorm;
      float capShade = uCapBase + uCapSlope * vNorm;
      c = porcelain * mix(mapShade, capShade, vFactor) * (0.75 + 0.45 * diff);
    } else {
      // Wall: darker toward the foot, so the ridge reads as form.
      c = porcelain * (uWallBase + uWallSlope * vInfo.y) * (uWallLightBase + uWallLightSlope * diff);
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class CalendarRidgeDesc extends VolumeRidgeDesc {
  private classThresholds: number[] = [];
  private factorsU = { value: [0, 0, 0, 0, 0] };

  constructor(view: ThreeView, ctx: ViewContext, config: CalendarRidgeConfig) {
    super(view, ctx, config);
    this.classThresholds = config.calendarRidge?.thresholds ?? [];
  }

  /** The calendar driver: called by the viewer's stage tick
   *  with the five per-class extrusion factors from stage.ts's
   *  calendarRidgeFactorsAt (lowest class first). The array
   *  is written in place — the uniform object the material
   *  reads is this desc's own field. Before the first tick
   *  every factor is 0: the field opens as the flat map. */
  setClassFactors(factors: number[]): void {
    for (let i = 0; i < CLASS_COUNT; i++) this.factorsU.value[i] = factors[i] ?? 0;
  }

  protected override ridgeCells(): ReadonlyArray<RidgeCellData> {
    return VOLUME_CELLS;
  }

  protected override ridgeShaders(): { vertexShader: string; fragmentShader: string } {
    return { vertexShader: calendarVertexShader, fragmentShader: calendarFragmentShader };
  }

  protected override ridgeUniforms(): Record<string, { value: unknown }> {
    return { uClassFactors: this.factorsU };
  }

  /** Build the base field, then append the per-cell class
   *  attribute block by block (the EXP-051/052 pattern: the
   *  builder's per-cell vertex order — 1 centre + n ring tops
   *  + 4n wall vertices, in ridgeCells() order — is the
   *  contract this relies on, asserted here). The class is
   *  stage.ts's volumeClassOf rule applied to the cell's real
   *  volume sum from the recipe's thresholds: the count of
   *  thresholds met-or-exceeded, and -1 (no class) when the
   *  volume is not a positive finite number. */
  override createMesh() {
    const mesh = super.createMesh();
    const cells = this.ridgeCells() as ReadonlyArray<VolumeCell>;
    const count = mesh.geometry.getAttribute("position").count;
    const classes = new Float32Array(count);
    let v = 0;
    for (const cell of cells) {
      let cls = -1;
      if (typeof cell.v === "number" && Number.isFinite(cell.v) && cell.v > 0) {
        cls = 0;
        for (const t of this.classThresholds) if (cell.v >= t) cls++;
      }
      const per = 1 + cell.ring.length + 4 * cell.ring.length;
      for (let k = 0; k < per; k++) classes[v + k] = cls;
      v += per;
    }
    if (v !== count) {
      throw new Error(`calendar ridge: appended ${v} per-cell vertices but the built geometry has ${count} — the base builder's vertex order changed`);
    }
    mesh.geometry.setAttribute("aClass", new BufferAttribute(classes, 1));
    return mesh;
  }
}
