// EXP-059 『重なる円盤』 — the piece's mesh descriptor. It is
// EXP-052's RadiusRidgeDesc subclassed (the same merged prism
// field from src/volumeCells.ts, the same per-cell aCentre
// attribute its createMesh appends, the same coverage dark
// rule) — with the session's one mechanism extension: the
// gate has TWO centres. Each cell carries its centre as an
// attribute (inherited); two uniforms carry the two walkers'
// ground points in this mesh's tangent frame (uGateCenter /
// uGateCenter2, driven by the viewer's tick from stage.ts's
// published lensCenters); the shader measures the cell's
// distance to EACH walker, evaluates EXP-052's gate law for
// each, and takes the MINIMUM — stage.ts's lensGateFactorAt,
// evaluated in GLSL. A cell stands at full height only where
// both factors are 1: inside the intersection (the lens) of
// the two 800 m discs. It leaves the lens by crossing either
// rim, easing across that rim's band — no popping, the
// EXP-052 rim discipline on both circles at once.
//
// There is NO flip clock in this piece: uExtrude is driven to
// 1 by the tick and the lens alone decides every prism's
// height — the ridge's life is the two walkers' relative
// travel. The dark rule keeps EXP-039's precedence exactly:
// the dark pin (target = tile height for a coverage-dark
// cell) is applied BEFORE the gate multiplies the mix factor,
// so a dark cell is the tile height whatever the lens says —
// it never stands, inside the lens or out.
//
// ONE deliberate departure from EXP-052, in the fragment
// shader: outside the lens, a cell does not read as EXP-052's
// flat map tile at full map shading — the map itself is
// dimmed toward the dark mass by the cell's own lens factor
// (the OUTSIDE_DIM floor). EXP-052's collapse could afford a
// visible map (its disc always exists somewhere); this
// piece's claim is the lens's birth and death, and a death
// that leaves a fully shaded map behind is not a death —
// the field exists only where the two walkers' worlds
// overlap. Inside the lens (factor 1) the shading is
// EXP-052's exactly; the band blends height AND brightness
// together as the rim crosses.
//
// Placement note: as for EXP-052, the mesh is placed at the
// PLACE target (Tokyo Station, 139.7671 / 35.6812 — the
// aggregation anchor the baked coordinates are relative to),
// and the viewer wires both gate-centre conversions to the
// same anchor, so geometry, gates and geography agree.
import type ThreeView from "@navaramap/three";
import { type ViewContext } from "@navaramap/three";
import { Vector2 } from "three";
import { RadiusRidgeDesc } from "./radiusRidgeMesh";
import type { VolumeRidgeConfig } from "./volumeRidgeMesh";

type LensRidgeOptions = {
  /** The gates' radius, metres (the recipe's radiusM). */
  radiusM?: number;
  /** The gates' softening band, metres on either side. */
  bandM?: number;
};
type LensRidgeConfig = VolumeRidgeConfig & { lensRidge?: LensRidgeOptions };

// The brightness floor outside the lens (see the header): a
// cell at lens factor 0 keeps this fraction of its shading —
// down at the dark mass's level, a ghost of the map rather
// than the map. The fragment shader carries the same literal.
const OUTSIDE_DIM = 0.07;

// The ridge's vertex shader, with the two-centre lens gate.
// The height law is EXP-052's, unchanged apart from the gate
// factor being the minimum of the two walkers' factors: the
// dark pin comes first, then the gate.
const lensVertexShader = /* glsl */ `
  attribute vec3 aInfo; // x: 0 top, 1 wall; y: 0 at the foot, 1 at the head
  attribute vec3 aData; // x: prism height (m), y: log-volume norm (map shading), z: dark flag
  attribute vec2 aCentre; // the cell's centre, local metres — the gates measure from here
  uniform float uExtrude; // global enable (driven to 1: this piece has no flip clock)
  uniform float uTileHeight;
  uniform vec2 uGateCenter; // walker 1's ground point, local metres in this mesh's frame
  uniform vec2 uGateCenter2; // walker 2's ground point, local metres in this mesh's frame
  uniform float uGateRadius; // the gates' radius R (m)
  uniform float uGateBand; // the softening band on either side of R (m)
  varying vec3 vInfo; // kind, up, dark
  varying float vNorm;
  varying float vGate; // this cell's extrusion factor (uExtrude x lens)
  varying vec3 vPosV;
  void main() {
    float d1 = distance(aCentre, uGateCenter);
    float d2 = distance(aCentre, uGateCenter2);
    float g1 = 1.0 - smoothstep(uGateRadius - uGateBand, uGateRadius + uGateBand, d1);
    float g2 = 1.0 - smoothstep(uGateRadius - uGateBand, uGateRadius + uGateBand, d2);
    float gate = min(g1, g2);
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

// The ridge's fragment shader: EXP-052's shading law with the
// one departure recorded in the header — every non-dark
// surface is scaled by the cell's own lens brightness
// (mix(OUTSIDE_DIM, 1, vGate)): inside the lens the porcelain
// reads exactly as EXP-052's; outside, the flat map sinks to
// the dim floor, so when the lens dies the field dies with
// it and what remains visible is the dark mass (the record's
// thinness) over near-black. The dark branch is NOT dimmed:
// a dark cell is the same dark mass at every lens factor,
// the EXP-052 distinction kept — dark means the record is
// thin, dim means the lens is not here.
// setupMaterialForMRT appends the G-buffer writes before
// main()'s closing brace, so keep main() last.
const lensFragmentShader = /* glsl */ `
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
    // The lens brightness: full inside the lens, the dim
    // floor (0.07) outside it — the field exists only in the
    // overlap.
    float lit = mix(${OUTSIDE_DIM}, 1.0, vGate);
    vec3 c;
    if (vInfo.z > 0.5) {
      // Low-coverage cell: the dark mass. Laid flat, never lit,
      // never blooms — the record's thinness as a dark plain.
      c = vec3(0.078, 0.110, 0.173) * (0.7 + 0.5 * diff); // 0x141c2c
    } else if (vInfo.x < 0.5) {
      // Top. The map/cap mix is driven by THIS CELL's lens
      // factor (vGate), not the global extrusion: a cell
      // outside the lens is a map tile sunk to the dim floor,
      // a cell inside is the porcelain cap, and the band
      // blends the two as the prism rises.
      float mapShade = uMapBase + uMapSlope * vNorm;
      float capShade = uCapBase + uCapSlope * vNorm;
      c = porcelain * mix(mapShade, capShade, vGate) * (0.75 + 0.45 * diff) * lit;
    } else {
      // Wall: darker toward the foot, so the ridge reads as form.
      c = porcelain * (uWallBase + uWallSlope * vInfo.y) * (uWallLightBase + uWallLightSlope * diff) * lit;
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class LensRidgeDesc extends RadiusRidgeDesc {
  private gateCenter1U = { value: new Vector2(1e9, 1e9) };
  private gateCenter2U = { value: new Vector2(1e9, 1e9) };
  private lensRadiusM = 800;
  private lensBandM = 100;

  constructor(view: ThreeView, ctx: ViewContext, config: LensRidgeConfig) {
    // The base desc reads its gate size from config.radiusRidge;
    // the lens recipe names the same values config.lensRidge —
    // hand them across so the inherited machinery (the aCentre
    // append, the field, the shading hooks) sees one config.
    super(view, ctx, { ...config, radiusRidge: config.lensRidge });
    this.lensRadiusM = config.lensRidge?.radiusM ?? 800;
    this.lensBandM = config.lensRidge?.bandM ?? 100;
  }

  /** The gate driver: called by the viewer's stage tick with
   *  the two walkers' ground points converted into this
   *  mesh's tangent frame (local metres at the aggregation
   *  anchor, x = -east, z = +north — the frame the cell
   *  coordinates were baked in). The initial values are a
   *  point a thousand kilometres away, so before the first
   *  tick every cell's lens factor is 0 and the field is the
   *  dimmed map. */
  setGateCenters(x1: number, z1: number, x2: number, z2: number): void {
    this.gateCenter1U.value.set(x1, z1);
    this.gateCenter2U.value.set(x2, z2);
  }

  protected override ridgeShaders(): { vertexShader: string; fragmentShader: string } {
    return { vertexShader: lensVertexShader, fragmentShader: lensFragmentShader };
  }

  protected override ridgeUniforms(): Record<string, { value: unknown }> {
    return {
      uGateCenter: this.gateCenter1U,
      uGateCenter2: this.gateCenter2U,
      uGateRadius: { value: this.lensRadiusM },
      uGateBand: { value: this.lensBandM },
    };
  }
}
