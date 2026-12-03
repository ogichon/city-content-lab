// EXP-056 『一番高い棟の地図』 — the piece's mesh descriptor.
// It is EXP-050's StoreysMapDesc with the cell source and the
// classed quantity overridden: the same flat map (same
// shaders, same reveal uniforms, same clock), fed by the
// max-height aggregation (src/tallestCells.ts: the SAME 1,173
// H3 resolution-10 cells as EXP-039/044/050, each cell's
// quantity the MAXIMUM of its buildings' recorded
// measuredHeight — the single tallest building standing in
// the cell, NOT a sum). ridgeData applies the same class rule
// (stage.ts's storeysClassOf thresholds rule, value-generic)
// to the cell's max instead of its storeys sum; the recipe
// thresholds are this quantity's own percentiles. The viewer
// registers this class under the same "storeysMap" mesh name
// when the recipe's storeysMap.field is "tallest", so the
// config key and the reveal driver are EXP-050's, unchanged —
// only the captions follow the max semantics (viewer.ts's
// tallest branch: counts and a named maximum, never a sum).
import type ThreeView from "@navaramap/three";
import { type ViewContext } from "@navaramap/three";
import { StoreysMapDesc } from "./storeysMapMesh";
import type { RidgeCellData, VolumeRidgeConfig } from "./volumeRidgeMesh";
import { TALLEST_CELLS, type TallestCell } from "./tallestCells";

type TallestMapOptions = {
  /** Ascending max-height class thresholds, metres (the recipe's). */
  thresholds?: number[];
  /** Per-class porcelain shade factors, ascending by class. */
  shades?: number[];
  /** Entry-flash duration, seconds. */
  flashSec?: number;
};
type TallestMapConfig = VolumeRidgeConfig & { storeysMap?: TallestMapOptions };

export class TallestMapDesc extends StoreysMapDesc {
  private tallestThresholds: number[] = [];
  private tallestShades: number[] = [];

  constructor(view: ThreeView, ctx: ViewContext, config: TallestMapConfig) {
    super(view, ctx, config);
    this.tallestThresholds = config.storeysMap?.thresholds ?? [];
    this.tallestShades = config.storeysMap?.shades ?? [];
  }

  protected override ridgeCells(): ReadonlyArray<RidgeCellData> {
    return TALLEST_CELLS;
  }

  /** aData carries the map's meaning, as in StoreysMapDesc —
   *  x = the cell's class index (the thresholds rule applied
   *  to the cell's MAX building height, from the recipe
   *  thresholds), y = the class's porcelain shade, z = the
   *  dark flag. Dark cells (no height record at all) still
   *  bake a class here, but the shader's dark branch takes
   *  precedence in every phase, exactly as in EXP-050. */
  protected override ridgeData(cell: RidgeCellData): [number, number, number] {
    const m = (cell as TallestCell).m;
    let cls = 0;
    for (const t of this.tallestThresholds) if (m >= t) cls++;
    return [cls, this.tallestShades[cls] ?? 0.3, cell.dark];
  }
}
