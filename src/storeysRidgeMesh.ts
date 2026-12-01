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
// VolumeRidgeDesc exposes that surface as the single ridgeCells()
// hook; this subclass changes nothing else. EXP-039's file keeps
// its own behaviour byte-for-byte (its default hook returns
// VOLUME_CELLS), and each piece keeps its own registration name
// and config key in the viewer ("volumeRidge" / "storeysRidge").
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
}
