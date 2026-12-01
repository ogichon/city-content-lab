#!/usr/bin/env python3
"""EXP-044 『階数合計の地形』 — offline aggregation of PLATEAU building
STOREYS into H3 cells (the custom-mesh mechanism's second quantity:
scripts/ preprocess, the runtime builds geometry from the result;
zero new runtime deps). Sibling of scripts/aggregate_volume_cells.py
— same census, same area, same H3 resolution-10 cell set, same drawn
rings, so the two terrains (EXP-039 volume / EXP-044 storeys) are
comparable cell-for-cell.

Input:  the EXP-033/038 census scratch (features with centroid,
        measured height, roof-edge area and storeys per building):
        ~/workspace/.tmp/exp033/features.json
Output: src/storeysCells.ts — a GENERATED TypeScript module (do not
        edit by hand; re-run this script). The viewer imports it and
        StoreysRidgeDesc (a VolumeRidgeDesc subclass) builds one
        hexagonal prism per cell at runtime.

The one rule, applied exactly:
  cell storeys = sum over the cell's buildings of the recorded
                 bldg:storeysAboveGround (a building counts when the
                 record exists — 0 is a recorded value, not missing;
                 EXP-034's contract).
  prism height = cell storeys x ONE STANDARD FLOOR'S VOLUME
                 / DRAWN hexagon base area.
                 One standard floor is priced from the field itself:
                 the median floor plate (median bldg:buildingRoofEdgeArea
                 over storeys-known buildings) x the median floor
                 height (median measuredHeight / storeys over
                 buildings with both). Every recorded floor counts
                 the SAME — a walk-up's floor and a tower's floor are
                 both one floor; that equal pricing is what makes
                 this a storeys terrain and not a second volume
                 terrain (with each building's own plate x its own
                 floor height the sum would BE the volume again).
                 With this pricing the invariant is EXP-039's: each
                 prism's geometric volume EQUALS its cell's total
                 standard-floor volume (height = quantity / drawn
                 base area, the shoelace area of the drawn outline —
                 never pi*r^2, the EXP-039 spike review's rule).
                 Reading of 1 m of prism height: the cell's base
                 area worth of standard floors (base area / one
                 floor's volume), spread over the cell.
  coverage     = buildings with a storeys record / buildings in
                 the cell. A cell under the coverage threshold is
                 rendered laid flat and dark: its measured sum says
                 more about the record than about the city
                 (EXP-039's rule, inherited).

Coordinates: local metres in the SDK's geodetic tangent frame at the
anchor (MeshConfig.geodetic, "West-Up-North": +X = West, +Y = Up,
+Z = North), x = -east, z = +north, with the viewer's own
equirectangular constants (111320 * cos(lat), 110540).

Pre-registered parameters (EXP-044.md, measurement section):
  H3 resolution 10 (EXP-039's cell set; res 11 measured — relief
  gain marginal, cell-for-cell comparability lost; res 12 measured
  — degenerates to single buildings), area = census features
  within 2800 m of Tokyo Station, fill 0.92, coverage threshold 0.5.

Run:  PYTHONPATH=~/workspace/pylibs python3 scripts/aggregate_storeys_cells.py
      (h3 lives in ~/workspace/pylibs on this machine)
"""
import json
import math
import sys
from pathlib import Path

import h3

ROOT = Path(__file__).resolve().parent.parent
FEATURES = Path.home() / "workspace/.tmp/exp033/features.json"
OUT = ROOT / "src/storeysCells.ts"

ANCHOR_LNG, ANCHOR_LAT = 139.7671, 35.6812  # PLACES.tokyo camera target (Tokyo Station)
RES = 10
AREA_RADIUS_M = 2800
FILL = 0.92
COVERAGE_THRESHOLD = 0.5

KX = 111320 * math.cos(math.radians(ANCHOR_LAT))
KY = 110540


def to_local(lng, lat):
    """lng/lat -> SDK tangent-frame local metres (x = -east, z = +north)."""
    east = (lng - ANCHOR_LNG) * KX
    north = (lat - ANCHOR_LAT) * KY
    return (-east, north)


def shoelace_area(ring):
    return abs(sum(
        ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1]
        for i in range(len(ring))
    ) / 2)


def median(values):
    v = sorted(values)
    n = len(v)
    return v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2


def main():
    features = json.loads(FEATURES.read_text())

    # The standard floor, priced from the field itself (full
    # precision; the medians are baked into the module's META).
    plates, floor_heights = [], []
    for f in features:
        if f["d"] > AREA_RADIUS_M:
            continue
        st = f.get("storeys")
        if isinstance(st, (int, float)):
            roof, h = f.get("roof"), f.get("h")
            if isinstance(roof, (int, float)) and roof > 0:
                plates.append(roof)
            if isinstance(h, (int, float)) and h > 0 and st > 0:
                floor_heights.append(h / st)
    floor_plate = median(plates)
    floor_height = median(floor_heights)
    floor_volume = floor_plate * floor_height

    cells = {}
    in_area = 0
    for f in features:
        if f["d"] > AREA_RADIUS_M:
            continue
        in_area += 1
        cell = h3.latlng_to_cell(f["y"], f["x"], RES)
        agg = cells.setdefault(cell, {"n": 0, "nk": 0, "ssum": 0.0})
        agg["n"] += 1
        st = f.get("storeys")
        if isinstance(st, (int, float)):
            agg["nk"] += 1
            agg["ssum"] += st

    out = []
    for cell_id, agg in cells.items():
        clat, clng = h3.cell_to_latlng(cell_id)
        centre = to_local(clng, clat)
        boundary = h3.cell_to_boundary(cell_id)  # (lat, lng) pairs
        ring_full = [to_local(lng, lat) for lat, lng in boundary]
        ring = [
            (centre[0] + (x - centre[0]) * FILL, centre[1] + (z - centre[1]) * FILL)
            for x, z in ring_full
        ]
        area = shoelace_area(ring)
        cov = agg["nk"] / agg["n"] if agg["n"] else 0.0
        dark = cov < COVERAGE_THRESHOLD
        # The mandatory hexagon-area rule (EXP-039): height from the
        # DRAWN base area, so prism volume == cell standard-floor
        # volume exactly.
        height = 0.0 if dark else agg["ssum"] * floor_volume / area
        out.append({
            "id": cell_id, "lng": clng, "lat": clat, "c": centre, "ring": ring,
            "area": area, "n": agg["n"], "nk": agg["nk"], "ssum": agg["ssum"],
            "cov": cov, "dark": dark, "h": height,
        })

    standing = [c for c in out if not c["dark"]]
    assert all(c["h"] >= 0 for c in standing), "standing cell with negative height"
    assert all(c["h"] == 0 for c in out if c["dark"]), "dark cell with height"
    total_n = sum(c["n"] for c in out)
    total_nk = sum(c["nk"] for c in out)
    total_storeys = sum(c["ssum"] for c in out)
    assert total_n == in_area, f"cell building sum {total_n} != features in area {in_area}"
    zero_height = [c for c in standing if c["h"] == 0]

    logs = [math.log10(c["ssum"]) for c in standing if c["ssum"] > 0]
    lo, hi = min(logs), max(logs)
    for c in out:
        c["vn"] = 0.0 if c["dark"] or c["ssum"] <= 0 else (math.log10(c["ssum"]) - lo) / (hi - lo)

    out.sort(key=lambda c: (c["c"][1], c["c"][0]))  # stable order: north, then west-x
    tallest = max(standing, key=lambda c: c["h"])
    heights = sorted(c["h"] for c in standing)
    pct = lambda p: heights[min(len(heights) - 1, int(len(heights) * p))]
    meta = {
        "anchor": {"lng": ANCHOR_LNG, "lat": ANCHOR_LAT},
        "h3Resolution": RES,
        "fill": FILL,
        "coverageThreshold": COVERAGE_THRESHOLD,
        "areaRadiusM": AREA_RADIUS_M,
        "featuresInArea": in_area,
        "aggregatedBuildings": total_n,
        "storeysKnownBuildings": total_nk,
        "excludedNoStoreys": total_n - total_nk,
        "totalStoreys": int(total_storeys),
        "floorPlateM2": round(floor_plate, 1),
        "floorHeightM": round(floor_height, 3),
        "floorVolumeM3": round(floor_volume, 1),
        "cellsTotal": len(out),
        "cellsStanding": len(standing),
        "cellsFlatDark": len(out) - len(standing),
        "zeroHeightStandingCells": len(zero_height),
        "maxHeightM": round(tallest["h"], 1),
        "tallestCell": {
            "lng": round(tallest["lng"], 5), "lat": round(tallest["lat"], 5),
            "heightM": round(tallest["h"], 1), "storeys": int(tallest["ssum"]),
            "buildings": tallest["n"], "coverage": round(tallest["cov"], 3),
        },
    }

    def r1(v):
        return round(v, 1)

    lines = [
        "// GENERATED by scripts/aggregate_storeys_cells.py — do not edit by hand.",
        "// EXP-044 『階数合計の地形』: PLATEAU buildings aggregated into",
        "// the SAME H3 resolution-10 cells as EXP-039 (src/volumeCells.ts),",
        "// so the two terrains compare cell-for-cell. Each cell's quantity",
        "// is the sum of its buildings' recorded storeysAboveGround; each",
        "// prism's height is that sum priced at ONE STANDARD FLOOR per",
        "// storey (the field's median floor plate x median floor height,",
        "// baked into the META below) divided by the DRAWN hexagon's base",
        "// area — so the prism's geometric volume equals the cell's total",
        "// standard-floor volume (EXP-039's invariant, second quantity).",
        "// Cells under the coverage threshold (share of buildings with a",
        "// storeys record) are dark: laid flat, they never rise.",
        "// Coordinates are local metres in the SDK's geodetic tangent",
        "// frame at the anchor (+X = West, +Y = Up, +Z = North). Source",
        "// census: ~/workspace/.tmp/exp033/features.json (28,174 features).",
        "",
        "export interface StoreysCell {",
        "  /** Centre in local metres [x = -east, z = +north]. */",
        "  c: [number, number];",
        "  /** Drawn outline (H3 boundary shrunk by the fill factor), local metres. */",
        "  ring: Array<[number, number]>;",
        "  /** Prism height in metres: cell storeys sum x one standard floor's volume / drawn base area. 0 for dark cells. */",
        "  h: number;",
        "  /** Storeys sum of the cell (recorded storeysAboveGround). */",
        "  s: number;",
        "  /** Buildings in the cell. */",
        "  n: number;",
        "  /** Share of the cell's buildings that have a storeys record (0..1). */",
        "  cov: number;",
        "  /** 1 = below the coverage threshold: laid flat and dark, never rises. */",
        "  dark: 0 | 1;",
        "  /** log10(storeys sum) normalised over the standing field (flat-phase map shading only). */",
        "  vn: number;",
        "}",
        "",
        f"export const STOREYS_RIDGE_META = {json.dumps(meta, ensure_ascii=False, indent=2)} as const;",
        "",
        "export const STOREYS_CELLS: StoreysCell[] = [",
    ]
    for c in out:
        ring = ",".join(f"[{r1(x)},{r1(z)}]" for x, z in c["ring"])
        lines.append(
            f"  {{ c: [{r1(c['c'][0])},{r1(c['c'][1])}], ring: [{ring}], "
            f"h: {r1(c['h'])}, s: {int(c['ssum'])}, n: {c['n']}, "
            f"cov: {round(c['cov'], 3)}, dark: {1 if c['dark'] else 0}, vn: {round(c['vn'], 3)} }},"
        )
    lines.append("];")
    lines.append("")
    OUT.write_text("\n".join(lines))

    print(f"features in area (d<={AREA_RADIUS_M} m): {in_area}")
    print(f"standard floor: plate {floor_plate:.1f} m2 x height {floor_height:.3f} m = {floor_volume:.1f} m3")
    print(f"buildings aggregated: {total_n}  storeys-known: {total_nk}  excluded (no storeys): {total_n - total_nk}")
    print(f"total storeys: {int(total_storeys):,}")
    print(f"cells: {len(out)} total, {len(standing)} standing, {len(out) - len(standing)} flat-dark (coverage < {COVERAGE_THRESHOLD}), {len(zero_height)} standing with h = 0 (all-zero storeys records)")
    print(f"standing heights m: min {heights[0]:.1f} p50 {pct(0.5):.1f} p90 {pct(0.9):.1f} p99 {pct(0.99):.1f} max {heights[-1]:.1f}")
    print(f"tallest cell: h={tallest['h']:.1f} m storeys={int(tallest['ssum'])} n={tallest['n']} cov={tallest['cov']:.2f} at ({tallest['lng']:.5f}, {tallest['lat']:.5f})")
    top5 = sorted(standing, key=lambda c: -c["h"])[:5]
    for t in top5:
        print(f"  top: h={t['h']:.1f} storeys={int(t['ssum'])} n={t['n']} cov={t['cov']:.2f} at ({t['lng']:.5f}, {t['lat']:.5f})")
    print(f"wrote {OUT} ({OUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    sys.exit(main())
