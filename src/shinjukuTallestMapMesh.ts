// EXP-062 『新宿の一番高い棟の地図』 — the piece's mesh
// descriptor. It is EXP-056's TallestMapDesc with ONLY the
// cell source overridden: the same flat max-height map (same
// shaders, same reveal uniforms, same class rule on the
// cell's MAX building height in TallestMapDesc.ridgeData —
// the recipe thresholds are this field's own), fed by the
// Shinjuku field's max-height aggregation
// (src/shinjukuTallestCells.ts: the SAME 399 H3 resolution-10
// cells as EXP-055, within 2,000 m of the Tocho anchor, each
// cell's quantity the maximum of its buildings' recorded
// measuredHeight). The form and the quantity transfer; the
// geography does not — that difference is the piece (queue-5
// W3, gate passed: height coverage 0.9173, 17 cells at
// >=150 m with a largest cluster of 6, top-20 overlap 0
// against EXP-055's storeys portrait). The viewer registers
// this class under the same "storeysMap" mesh name when the
// recipe's storeysMap.field is "shinjuku-tallest", so the
// config key and the reveal driver are EXP-050's, unchanged —
// only the captions follow the field (viewer.ts's tallest
// branch, fed by SHINJUKU_TALLEST_META).
import { TallestMapDesc } from "./tallestMapMesh";
import type { RidgeCellData } from "./volumeRidgeMesh";
import { SHINJUKU_TALLEST_CELLS } from "./shinjukuTallestCells";

export class ShinjukuTallestMapDesc extends TallestMapDesc {
  protected override ridgeCells(): ReadonlyArray<RidgeCellData> {
    return SHINJUKU_TALLEST_CELLS;
  }
}
