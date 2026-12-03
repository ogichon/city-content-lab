// EXP-055 『新宿の階の地図』 — the piece's mesh descriptor. It is
// EXP-050's StoreysMapDesc with ONLY the cell source overridden:
// the same flat map (same shaders, same reveal uniforms, same
// class/shade baking in ridgeData — the recipe thresholds are
// this field's own), fed by the Shinjuku field's aggregation
// (src/shinjukuStoreysCells.ts: H3 resolution-10 cells within
// 2,000 m of the Tocho anchor, priced by this field's own
// standard floor). The form transfers; the geography does not —
// that difference is the piece (queue-4 P2, gate passed:
// coverage 0.9031, Spearman rho(storeys, volume) 0.392, top-20
// overlap 0). The viewer registers this class under the same
// "storeysMap" mesh name when the recipe's storeysMap.field is
// "shinjuku", so the config key and the reveal driver are
// EXP-050's, unchanged.
import { StoreysMapDesc } from "./storeysMapMesh";
import type { RidgeCellData } from "./volumeRidgeMesh";
import { SHINJUKU_STOREYS_CELLS } from "./shinjukuStoreysCells";

export class ShinjukuStoreysMapDesc extends StoreysMapDesc {
  protected override ridgeCells(): ReadonlyArray<RidgeCellData> {
    return SHINJUKU_STOREYS_CELLS;
  }
}
