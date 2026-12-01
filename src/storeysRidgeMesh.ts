// EXP-044 『階数合計の地形』 — the piece's mesh descriptor. It is
// EXP-039's VolumeRidgeDesc with exactly one override: the cell
// field it draws is src/storeysCells.ts (the SAME 1,173 H3
// resolution-10 cells as EXP-039, aggregated on the SUM OF
// RECORDED STOREYS instead of volume — scripts/
// aggregate_storeys_cells.py), so the two terrains compare
// cell-for-cell.
//
// Why a subclass and not a parameterised rewrite of the proven
// desc: the geometry (one merged BufferGeometry), the vertex
// shader that decides height (uExtrude, one global factor), the
// MRT selective-bloom material and the flip are quantity-agnostic
// and already proven in real Chrome by EXP-039 — the only
// quantity-specific surface is WHICH baked cells feed them.
// VolumeRidgeDesc exposes that surface as the ridgeCells()
// hook; this subclass changes nothing else about the machinery.
// (Session 2 added a second hook, ridgeShading(), for the
// fragment shader's constants — the storeys override below is
// presentation only, and EXP-039's defaults are its own proven
// literals.) EXP-039's file keeps its own behaviour byte-for-byte
// (its default hook returns VOLUME_CELLS), and each piece keeps
// its own registration name and config key in the viewer
// ("volumeRidge" / "storeysRidge").
//
// The height semantics differ by quantity and live in the DATA,
// not the shader: here aData.x is the cell's storeys sum priced
// at one standard floor per storey (the field's median floor
// plate x median floor height) divided by the drawn hexagon's
// base area, so each prism's solid volume equals its cell's
// total standard-floor volume (EXP-044.md). aData.y is the
// log-storeys norm (flat-phase map shading), aData.z the dark
// flag (storeys coverage under 0.5: laid flat, never rises).
import { VolumeRidgeDesc } from "./volumeRidgeMesh";
import { STOREYS_CELLS } from "./storeysCells";

export class StoreysRidgeDesc extends VolumeRidgeDesc {
  protected override ridgeCells() {
    return STOREYS_CELLS;
  }

  /** Session-2 shading (EXP-044.md, CHECK 1 adjustment): this
   *  terrain's tallest prism is 10.7 m — about 1/20 of the
   *  volume ridge's — so at EXP-039's constants the caps blew
   *  out (probe mean 0.87-0.89 in the medium shot) and a wall
   *  could render BRIGHTER than a cap, washing out the step
   *  between neighbouring cells. These constants soften the
   *  caps (peak cap factor 0.76 vs 0.92, times the shared light
   *  term ~1.13 -> ~0.86, under blowout) and darken the walls
   *  with a steeper foot-to-head gradient, so every wall
   *  (max ~0.50 in porcelain units at its head, ~0.12 at its
   *  foot) stays darker than every cap (min ~0.63): the riser
   *  between a high cell and a low neighbour always reads as a
   *  dark band against the neighbour's cap. Heights, the data
   *  and the flip are untouched — presentation only. */
  protected override ridgeShading() {
    return {
      mapBase: 0.40, mapSlope: 0.38,
      capBase: 0.56, capSlope: 0.20,
      wallBase: 0.16, wallSlope: 0.36,
      wallLightBase: 0.72, wallLightSlope: 0.28,
    };
  }
}
