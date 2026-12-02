// EXP-052 『半径の稜線』 — the piece's mesh descriptor. It is
// EXP-039's VolumeRidgeDesc subclassed on the parameterised
// hooks, fed by the SAME src/volumeCells.ts (the same 1,173
// H3 resolution-10 cells, the same real-volume heights, the
// same coverage dark rule) — with one mechanism extension,
// the session's core: a PER-CELL radius gate evaluated in the
// vertex shader. Each cell carries its centre as an attribute
// (aCentre, appended after the base build, the EXP-051
// pattern); a uniform carries the stage camera's ground point
// in this mesh's tangent frame (uGateCenter, driven by the
// viewer's tick from stage.ts's published rrCenter); the
// shader measures the horizontal distance between the two and
// multiplies the cell's extrusion by the gate factor —
// stage.ts's radiusGateFactor law, evaluated in GLSL:
// full height inside radiusM - bandM, flat at radiusM +
// bandM, smoothstepped across the band, so a cell crossing
// the rim rises or sinks over the band's width instead of
// popping.
//
// There is NO flip clock in this piece: uExtrude is driven to
// 1 by the tick and the gate alone decides every prism's
// height — the ridge's life is the camera's travel. The dark
// rule keeps EXP-039's precedence exactly: the dark pin
// (target = tile height for a coverage-dark cell) is applied
// BEFORE the gate multiplies the mix factor, so a dark cell
// is the tile height whatever the gate says — it never
// stands, inside the disc or out.
//
// Placement note: the mesh is placed at the PLACE target
// (Tokyo Station, 139.7671 / 35.6812 — the aggregation
// anchor), NOT at the recipe's effective camera: this is the
// first ridge recipe whose opening target is not the anchor
// (the route starts over Ginza), and the baked cell
// coordinates are relative to the anchor. The viewer wires
// the placement and the gate-centre conversion to the same
// anchor, so geometry, gate and geography agree.
import type ThreeView from "@navaramap/three";
import { type ViewContext } from "@navaramap/three";
import { BufferAttribute, Vector2 } from "three";
import { VolumeRidgeDesc, type RidgeCellData, type VolumeRidgeConfig } from "./volumeRidgeMesh";
import { VOLUME_CELLS } from "./volumeCells";

type RadiusRidgeOptions = {
  /** The gate's radius, metres (the recipe's radiusM). */
  radiusM?: number;
  /** The gate's softening band, metres on either side. */
  bandM?: number;
};
type RadiusRidgeConfig = VolumeRidgeConfig & { radiusRidge?: RadiusRidgeOptions };

// The ridge's vertex shader, with the per-cell radius gate.
// The height law is the base shader's, unchanged apart from
// the gate factor multiplying the extrusion mix: the dark
// pin comes first, then the gate.
const gateVertexShader = /* glsl */ `
  attribute vec3 aInfo; // x: 0 top, 1 wall; y: 0 at the foot, 1 at the head
  attribute vec3 aData; // x: prism height (m), y: log-volume norm (map shading), z: dark flag
  attribute vec2 aCentre; // the cell's centre, local metres — the gate measures from here
  uniform float uExtrude; // global enable (driven to 1: this piece has no flip clock)
  uniform float uTileHeight;
  uniform vec2 uGateCenter; // the camera ground point, local metres in this mesh's frame
  uniform float uGateRadius; // the gate's radius R (m)
  uniform float uGateBand; // the softening band on either side of R (m)
  varying vec3 vInfo; // kind, up, dark
  varying float vNorm;
  varying float vGate; // this cell's extrusion factor (uExtrude x gate)
  varying vec3 vPosV;
  void main() {
    float d = distance(aCentre, uGateCenter);
    float gate = 1.0 - smoothstep(uGateRadius - uGateBand, uGateRadius + uGateBand, d);
    float full = max(aData.x, uTileHeight);
    float target = aData.z > 0.5 ? uTileHeight : full;
    float e = uExtrude * gate;
    float h = mix(uTileHeight, target, e);
    vec3 p = vec3(position.x, aInfo.y * h, position.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vPosV = mv.xyz;
    vInfo = vec3(aInfo.x, aInfo.y, aData.z);
    vNorm = aData.y;
    vGate = e;
    gl_Position = projectionMatrix * mv;
  }
`;

// The ridge's fragment shader: EXP-039's shading law verbatim
// (the constants arrive through the ridgeShading() hook's
// defaults, inherited untouched) — porcelain caps shaded by
// value, darker walls, the dark mass for low-coverage cells.
// A cell outside the disc is not darkened by the gate: it is
// the flat map tile at its normal map shading — flat means
// "outside the radius", dark means "the record is thin", and
// the two states stay visually and verbally distinct.
// setupMaterialForMRT appends the G-buffer writes before
// main()'s closing brace, so keep main() last.
const gateFragmentShader = /* glsl */ `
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
  varying float vGate;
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
      // Top. The map/cap mix is driven by THIS CELL's gate
      // factor (vGate), not the global extrusion: a cell
      // outside the disc is a map tile at the flat map's
      // shading, a cell inside is the porcelain cap, and the
      // band blends the two as the prism rises.
      float mapShade = uMapBase + uMapSlope * vNorm;
      float capShade = uCapBase + uCapSlope * vNorm;
      c = porcelain * mix(mapShade, capShade, vGate) * (0.75 + 0.45 * diff);
    } else {
      // Wall: darker toward the foot, so the ridge reads as form.
      c = porcelain * (uWallBase + uWallSlope * vInfo.y) * (uWallLightBase + uWallLightSlope * diff);
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class RadiusRidgeDesc extends VolumeRidgeDesc {
  private gateCenterU = { value: new Vector2(1e9, 1e9) };
  private gateRadiusM = 800;
  private gateBandM = 100;

  constructor(view: ThreeView, ctx: ViewContext, config: RadiusRidgeConfig) {
    super(view, ctx, config);
    this.gateRadiusM = config.radiusRidge?.radiusM ?? 800;
    this.gateBandM = config.radiusRidge?.bandM ?? 100;
  }

  /** The gate driver: called by the viewer's stage tick with
   *  the camera ground point converted into this mesh's
   *  tangent frame (local metres at the aggregation anchor,
   *  x = -east, z = +north — the frame the cell coordinates
   *  were baked in). The initial value is a point a thousand
   *  kilometres away, so before the first tick every cell's
   *  gate is 0 and the field is the flat map. */
  setGateCenter(x: number, z: number): void {
    this.gateCenterU.value.set(x, z);
  }

  protected override ridgeCells(): ReadonlyArray<RidgeCellData> {
    return VOLUME_CELLS;
  }

  protected override ridgeShaders(): { vertexShader: string; fragmentShader: string } {
    return { vertexShader: gateVertexShader, fragmentShader: gateFragmentShader };
  }

  protected override ridgeUniforms(): Record<string, { value: unknown }> {
    return {
      uGateCenter: this.gateCenterU,
      uGateRadius: { value: this.gateRadiusM },
      uGateBand: { value: this.gateBandM },
    };
  }

  /** Build the base field, then append the per-cell centre
   *  attribute block by block (the EXP-051 pattern: the
   *  builder's per-cell vertex order — 1 centre + n ring tops
   *  + 4n wall vertices, in ridgeCells() order — is the
   *  contract this relies on, asserted here). */
  override createMesh() {
    const mesh = super.createMesh();
    const cells = this.ridgeCells();
    const count = mesh.geometry.getAttribute("position").count;
    const centres = new Float32Array(count * 2);
    let v = 0;
    for (const cell of cells) {
      const per = 1 + cell.ring.length + 4 * cell.ring.length;
      for (let k = 0; k < per; k++) centres.set(cell.c, (v + k) * 2);
      v += per;
    }
    if (v !== count) {
      throw new Error(`radius ridge: appended ${v} per-cell vertices but the built geometry has ${count} — the base builder's vertex order changed`);
    }
    mesh.geometry.setAttribute("aCentre", new BufferAttribute(centres, 2));
    return mesh;
  }
}
