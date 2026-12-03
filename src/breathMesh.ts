// EXP-074 『呼吸する街・勾配』 — the piece's mesh descriptor. It
// is EXP-039's VolumeRidgeDesc subclassed on the parameterised
// hooks, fed by src/breathCells.ts (the MLIT/Agoop 1km-mesh
// human-flow census over EXP-071's field A — 21 meshes, baked by
// scripts/build_breath_cells.py): one square prism per 1km mesh,
// standing IN the real PLATEAU fabric (unlike the ridge family,
// this recipe loads the tilesets — the pillars rise from the
// real buildings' ground, and the eastern meshes stand on the
// photo basemap where the stage has no tileset).
//
// The one mechanism: TWO heights per pillar. aData carries the
// pillar's day height (x) and night height (y) — both real
// (population x 0.002 m, the build script's rule) — and the
// vertex shader interpolates between them with the single
// global breath factor (uBreath, driven by the viewer's tick
// from stage.ts's breathAt): 0 = the day state, 1 = the
// late-night state. Every pillar breathes by its OWN two real
// heights, so the field's sinking is uneven exactly as the
// census is uneven — Otemachi falls to 1/4.35 of itself while
// Tsukishima keeps 1/1.21 — and no pillar ever stands at a
// height no state measured.
//
// The colour is the RATIO, in the lab's quantised-class manner:
// aData.z carries the class's porcelain shade (the class of the
// mesh's day/night ratio under the recipe's thresholds, the
// shade from the recipe's ladder — the recipe is the single
// source, the StoreysMapDesc pattern). The ladder was solved in
// DISPLAYED terms through B1's chain C (scripts/
// build_breath_cells.py): displayed relative luminances
// [0.600, 0.408, 0.278, 0.189] for classes 0..3, geometric
// steps, class 0 (the flattest, ratio < 2) BRIGHTEST — the
// survivor pole (EXP-037): at night the deep centre has
// collapsed and the meshes that barely breathe carry the
// skyline. One hue family (porcelain), separated by value only
// — the structural-separation rule (EXP-030/047). The shade is
// constant across the cycle: the class is a property of the
// mesh, not of the hour.
//
// The fragment shading is EXP-039's law (the same light term,
// the same wall darkening toward the foot) with the class shade
// in place of the volume norm: top = porcelain x shade x
// (0.75 + 0.45 diff), wall = porcelain x shade x
// (0.38 + 0.42 up) x (0.7 + 0.5 diff) — the ladder was designed
// on the top face (the map read); the walls follow it
// proportionally. There is no dark branch: the census covers
// all 21 meshes in both states (the gate's bar (c)), so no cell
// is laid flat for thinness — aData.z is a shade, never a flag.
import type ThreeView from "@navaramap/three";
import { type ViewContext } from "@navaramap/three";
import { VolumeRidgeDesc, type RidgeCellData, type VolumeRidgeConfig } from "./volumeRidgeMesh";
import { BREATH_CELLS, type BreathCell } from "./breathCells";

type BreathMeshOptions = {
  /** Ascending day/night ratio class thresholds (the recipe's). */
  thresholds?: number[];
  /** Per-class porcelain shade factors, ascending by class. */
  shades?: number[];
};
type BreathMeshConfig = VolumeRidgeConfig & { breathMesh?: BreathMeshOptions };

// The breath's vertex shader: the ridge's, with the height
// interpolated between the pillar's two real heights by the
// one global factor (the tile height stays the floor, as in
// the base law — no pillar ever inverts or vanishes).
const breathVertexShader = /* glsl */ `
  attribute vec3 aInfo; // x: 0 top, 1 wall; y: 0 at the foot, 1 at the head
  attribute vec3 aData; // x: day height (m), y: night height (m), z: class shade
  uniform float uBreath; // 0 = day state, 1 = late-night state — one global factor
  uniform float uTileHeight;
  varying vec3 vInfo; // kind, up
  varying float vShade;
  varying vec3 vPosV;
  void main() {
    float target = mix(aData.x, aData.y, uBreath);
    float h = max(target, uTileHeight);
    vec3 p = vec3(position.x, aInfo.y * h, position.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vPosV = mv.xyz;
    vInfo = vec3(aInfo.x, aInfo.y, 0.0);
    vShade = aData.z;
    gl_Position = projectionMatrix * mv;
  }
`;

// The breath's fragment shader: EXP-039's shading law with the
// class shade in place of the volume norm — the top is the
// class's discrete porcelain step under the shared light term,
// the wall the same step darkened toward the foot, so the
// pillar reads as form in both states and the class read
// survives the breathing. setupMaterialForMRT appends the
// G-buffer writes before main()'s closing brace, so keep
// main() last.
const breathFragmentShader = /* glsl */ `
  varying vec3 vInfo;
  varying float vShade;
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
    if (vInfo.x < 0.5) {
      // Top: the class's discrete porcelain step — the ladder
      // was solved in displayed terms for exactly this term
      // (B1 chain C; scripts/build_breath_cells.py).
      c = porcelain * vShade * (0.75 + 0.45 * diff);
    } else {
      // Wall: the same step, darker toward the foot (the
      // ridge's constants), so the pillar reads as form.
      c = porcelain * vShade * (0.38 + 0.42 * vInfo.y) * (0.7 + 0.5 * diff);
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class BreathMeshDesc extends VolumeRidgeDesc {
  private breathThresholds: number[] = [];
  private breathShades: number[] = [];
  private breathU = { value: 0 };

  constructor(view: ThreeView, ctx: ViewContext, config: BreathMeshConfig) {
    super(view, ctx, config);
    this.breathThresholds = config.breathMesh?.thresholds ?? [];
    this.breathShades = config.breathMesh?.shades ?? [];
  }

  /** The breath driver: called by the viewer's stage tick with
   *  the global day->night factor from stage.ts's breathAt
   *  (0 = day state, 1 = late-night state). Before the first
   *  tick the field stands at the day state. */
  setBreath(v: number): void {
    this.breathU.value = v;
  }

  protected override ridgeCells(): ReadonlyArray<RidgeCellData> {
    return BREATH_CELLS;
  }

  /** aData carries this piece's own meaning: x = the mesh's
   *  day height, y = its night height (both baked real values),
   *  z = the class's porcelain shade — the class of the mesh's
   *  day/night ratio under the recipe thresholds (the classOf
   *  rule: the count of thresholds met-or-exceeded), the shade
   *  from the recipe ladder. */
  protected override ridgeData(cell: RidgeCellData): [number, number, number] {
    const b = cell as BreathCell;
    let cls = 0;
    for (const t of this.breathThresholds) if (b.r >= t) cls++;
    return [b.dh, b.nh, this.breathShades[cls] ?? 0.3];
  }

  protected override ridgeShaders(): { vertexShader: string; fragmentShader: string } {
    return { vertexShader: breathVertexShader, fragmentShader: breathFragmentShader };
  }

  protected override ridgeUniforms(): Record<string, { value: unknown }> {
    return { uBreath: this.breathU };
  }
}
