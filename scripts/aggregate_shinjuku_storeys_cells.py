#!/usr/bin/env python3
"""EXP-055 — bake src/shinjukuStoreysCells.ts from the P2 gate's
aggregation (~/workspace/.tmp/exp055/cells.json, produced by the
gate script that implements docs/planning-queue-20261202-4.md's
pre-registered bars; gate verdict PASS, recorded in
gate_result.json).

The method is EXP-044/050's, unchanged: H3 resolution-10 cells
within 2,000 m of the Tocho anchor (139.6917, 35.6896 =
PLACES.tocho), each cell's quantity the sum of its buildings'
recorded storeysAboveGround, coverage = the share of the cell's
buildings with a storeys record, cells under the 0.5 coverage
threshold dark. The standard floor is priced from THIS field
(79.3 m2 x 3.63 m = 288.0 m3 — the gate's measurement), and each
cell's h is its storeys sum x one standard floor's volume /
the DRAWN hexagon's base area (EXP-039's invariant), though the
flat map never extrudes: h rides along because the cell record
shape is shared with src/storeysCells.ts.

Geometry (centre + fill-0.92 ring in local metres at the
anchor, +X = West / +Z = North) is recomputed here from the
H3 ids with the gate's own conversion; the aggregated values
(n / ssum / cov / dark / h) are taken from the gate's cells.json
and cross-checked (h recomputed from ssum and the drawn area
must agree).

Run: PYTHONPATH=~/workspace/pylibs python3 scripts/aggregate_shinjuku_storeys_cells.py
"""
import json
import math
from pathlib import Path

import h3

ROOT = Path(__file__).resolve().parent.parent
GATE_CELLS = Path.home() / "workspace/.tmp/exp055/cells.json"
GATE_RESULT = Path.home() / "workspace/.tmp/exp055/gate_result.json"
OUT = ROOT / "src/shinjukuStoreysCells.ts"

ANCHOR_LNG, ANCHOR_LAT = 139.6917, 35.6896
RES = 10
AREA_RADIUS_M = 2000
FILL = 0.92
COVERAGE_THRESHOLD = 0.5

KX = 111320 * math.cos(math.radians(ANCHOR_LAT))
KY = 110540


def to_local(lng, lat):
    east = (lng - ANCHOR_LNG) * KX
    north = (lat - ANCHOR_LAT) * KY
    return (-east, north)


def shoelace_area(ring):
    return abs(sum(
        ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1]
        for i in range(len(ring))
    ) / 2)


def main():
    gate = json.loads(GATE_RESULT.read_text())
    floor_volume = gate["floorPricing"]["volumeM3"]
    raw = json.loads(GATE_CELLS.read_text())

    out = []
    for c in raw:
        clat, clng = h3.cell_to_latlng(c["id"])
        centre = to_local(clng, clat)
        boundary = h3.cell_to_boundary(c["id"])
        ring_full = [to_local(lng, lat) for lat, lng in boundary]
        ring = [
            (centre[0] + (x - centre[0]) * FILL, centre[1] + (z - centre[1]) * FILL)
            for x, z in ring_full
        ]
        area = shoelace_area(ring)
        dark = bool(c["dark_s"])
        h = 0.0 if dark else c["ssum"] * floor_volume / area
        assert abs(h - c["h_s"]) < 0.05, f"h mismatch for {c['id']}: {h} vs gate {c['h_s']}"
        out.append({
            "c": centre, "ring": ring, "h": h, "s": int(c["ssum"]),
            "n": c["n"], "cov": c["cov_s"], "dark": dark,
            "lng": clng, "lat": clat,
        })

    standing = [c for c in out if not c["dark"]]
    assert all(c["h"] >= 0 for c in standing)
    assert all(c["h"] == 0 for c in out if c["dark"])
    total_n = sum(c["n"] for c in out)
    total_storeys = sum(c["s"] for c in out)
    assert total_n == gate["field"]["buildings"], (total_n, gate["field"]["buildings"])
    assert total_storeys == gate["totalStoreys"], (total_storeys, gate["totalStoreys"])
    assert len(out) == gate["field"]["cells"]
    assert len(standing) == gate["cellsStandingStoreys"]
    zero_height = [c for c in standing if c["h"] == 0]

    logs = [math.log10(c["s"]) for c in standing if c["s"] > 0]
    lo, hi = min(logs), max(logs)
    for c in out:
        c["vn"] = 0.0 if c["dark"] or c["s"] <= 0 else (math.log10(c["s"]) - lo) / (hi - lo)

    out.sort(key=lambda c: (c["c"][1], c["c"][0]))  # stable order: north, then west-x
    tallest = max(standing, key=lambda c: c["h"])
    meta = {
        "anchor": {"lng": ANCHOR_LNG, "lat": ANCHOR_LAT},
        "h3Resolution": RES,
        "fill": FILL,
        "coverageThreshold": COVERAGE_THRESHOLD,
        "areaRadiusM": AREA_RADIUS_M,
        "featuresInArea": gate["field"]["buildings"],
        "aggregatedBuildings": total_n,
        "storeysKnownBuildings": gate["bar1_coverage"]["known"],
        "excludedNoStoreys": gate["bar1_coverage"]["total"] - gate["bar1_coverage"]["known"],
        "totalStoreys": int(total_storeys),
        "floorPlateM2": gate["floorPricing"]["plateM2"],
        "floorHeightM": gate["floorPricing"]["heightM"],
        "floorVolumeM3": floor_volume,
        "cellsTotal": len(out),
        "cellsStanding": len(standing),
        "cellsFlatDark": len(out) - len(standing),
        "zeroHeightStandingCells": len(zero_height),
        "maxHeightM": round(tallest["h"], 1),
        "tallestCell": {
            "lng": round(tallest["lng"], 5), "lat": round(tallest["lat"], 5),
            "heightM": round(tallest["h"], 1), "storeys": int(tallest["s"]),
            "buildings": tallest["n"], "coverage": round(tallest["cov"], 3),
        },
    }

    def r1(v):
        return round(v, 1)

    lines = [
        "// GENERATED by scripts/aggregate_shinjuku_storeys_cells.py — do not edit by hand.",
        "// EXP-055 『新宿の階の地図』: PLATEAU buildings aggregated into",
        "// H3 resolution-10 cells within 2,000 m of the Tocho anchor",
        "// (PLACES.tocho), with the SAME method as EXP-044/050's",
        "// src/storeysCells.ts (the Tokyo Station field) — each cell's",
        "// quantity is the sum of its buildings' recorded",
        "// storeysAboveGround; each prism's height is that sum priced",
        "// at ONE STANDARD FLOOR per storey (this field's median floor",
        "// plate x median floor height, baked into the META below)",
        "// divided by the DRAWN hexagon's base area. The flat map",
        "// never extrudes; h is carried because the cell record shape",
        "// is shared. Cells under the coverage threshold (share of",
        "// buildings with a storeys record) are dark: flat and dark",
        "// in every phase. Coordinates are local metres in the SDK's",
        "// geodetic tangent frame at the anchor (+X = West, +Y = Up,",
        "// +Z = North). Source census: ~/workspace/.tmp/exp045/",
        "// features.json (EXP-045/046's Shinjuku census); aggregation",
        "// and gate: ~/workspace/.tmp/exp055/ (queue-4 P2).",
        "",
        'import type { StoreysCell } from "./storeysCells";',
        "",
        f"export const SHINJUKU_STOREYS_META = {json.dumps(meta, ensure_ascii=False, indent=2)} as const;",
        "",
        "export const SHINJUKU_STOREYS_CELLS: StoreysCell[] = [",
    ]
    for c in out:
        ring = ",".join(f"[{r1(x)},{r1(z)}]" for x, z in c["ring"])
        lines.append(
            f"  {{ c: [{r1(c['c'][0])},{r1(c['c'][1])}], ring: [{ring}], "
            f"h: {r1(c['h'])}, s: {c['s']}, n: {c['n']}, cov: {round(c['cov'], 3)}, "
            f"dark: {1 if c['dark'] else 0}, vn: {round(c['vn'], 3)} }},"
        )
    lines.append("];")
    lines.append("")
    OUT.write_text("\n".join(lines))
    print(f"wrote {OUT}: {len(out)} cells ({len(standing)} standing, "
          f"{len(out) - len(standing)} dark), {total_n} buildings, {int(total_storeys)} storeys")


if __name__ == "__main__":
    main()
