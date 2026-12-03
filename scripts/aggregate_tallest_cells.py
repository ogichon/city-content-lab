#!/usr/bin/env python3
"""EXP-056 — bake src/tallestCells.ts: per-cell MAX building
height over EXP-039's field (the queue-4 P4 gate's aggregation,
~/workspace/.tmp/exp056/gate.py; gate verdict PASS, recorded in
gate.json).

The method is EXP-044/050's field, unchanged: the SAME 1,173
H3 resolution-10 cells within 2,800 m of the Tokyo Station
anchor (139.7671, 35.6812) — geometry (centre + fill-0.92 ring
in local metres) is copied VERBATIM from the baked
src/storeysCells.ts records, joined by inverting each baked
centre back to its H3 id (the gate's own method), so the three
portraits of this field compare cell-for-cell. Each cell's
quantity is the MAXIMUM of its buildings' recorded
bldg:measuredHeight (census `h`) — not a sum.

The dark rule differs from EXP-050's, deliberately (EXP-056.md
records the reasoning): a cell is dark only when NO building in
it carries a height record at all (20 cells). EXP-050's
coverage rule (share of recorded buildings < 0.5 -> dark)
exists because a SUM over a thin record understates the total;
a MAX over a thin record still names a real building at its
real recorded height — it can only understate the true max,
never fabricate one. The gate's class population is therefore
the 1,153 cells with a defined max, and the percentile
thresholds / class counts below are asserted against the gate.

h rides along as the max itself (the flat map never extrudes;
if the form ever flips, the prism would stand at the tallest
building's real height). vn is log10(max) normalised over the
standing cells (shape only, as in the sibling modules).

Run: PYTHONPATH=~/workspace/pylibs python3 scripts/aggregate_tallest_cells.py
"""
import json
import math
import re
from pathlib import Path

import h3

ROOT = Path(__file__).resolve().parent.parent
FEATURES = Path.home() / "workspace/.tmp/exp033/features.json"
GATE = Path.home() / "workspace/.tmp/exp056/gate.json"
STOREYS_TS = ROOT / "src/storeysCells.ts"
OUT = ROOT / "src/tallestCells.ts"
CELLS_JSON = Path.home() / "workspace/.tmp/exp056/cells.json"

ANCHOR_LNG, ANCHOR_LAT = 139.7671, 35.6812
RES = 10
AREA_RADIUS_M = 2800

KX = 111320 * math.cos(math.radians(ANCHOR_LAT))
KY = 110540


def centre_to_cell(x, z):
    """Invert the baked local frame: x=-east, z=+north."""
    lng = ANCHOR_LNG + (-x) / KX
    lat = ANCHOR_LAT + z / KY
    return h3.latlng_to_cell(lat, lng, RES)


def fmt(v):
    """Baked-number style: integers bare, else one decimal."""
    return "%g" % round(v, 1)


def main():
    gate = json.loads(GATE.read_text())

    # --- the gate's aggregation, recomputed from the census ---
    features = json.loads(FEATURES.read_text())
    agg = {}
    in_area = 0
    height_known = 0
    for f in features:
        if f["d"] > AREA_RADIUS_M:
            continue
        in_area += 1
        cid = h3.latlng_to_cell(f["y"], f["x"], RES)
        a = agg.setdefault(cid, {"n": 0, "nh": 0, "max": None, "tallest": None})
        a["n"] += 1
        h = f.get("h")
        if isinstance(h, (int, float)) and h > 0:
            a["nh"] += 1
            height_known += 1
            if a["max"] is None or h > a["max"]:
                a["max"] = h
                a["tallest"] = f
    assert in_area == 27445 == gate["buildingsInArea"], in_area
    assert len(agg) == 1173 == gate["cellsTotal"], len(agg)
    assert height_known == 26186, height_known
    assert round(height_known / in_area, 4) == gate["heightCoverageShare"]

    # --- geometry verbatim from the baked storeys module ---
    text = STOREYS_TS.read_text()
    arr = text[text.index("= [") + 3: text.index("];", text.index("= ["))]
    baked = []
    for m in re.finditer(
            r"\{ c: \[([-\d.]+),([-\d.]+)\], ring: \[(.*?)\], h: [-\d.]+, "
            r"s: (\d+), n: (\d+),", arr, re.S):
        x, z = float(m.group(1)), float(m.group(2))
        baked.append({
            "id": centre_to_cell(x, z),
            "c_raw": f"[{m.group(1)},{m.group(2)}]",
            "ring_raw": m.group(3),
            "n_storeys_module": int(m.group(5)),
        })
    assert len(baked) == 1173, len(baked)
    assert {b["id"] for b in baked} == set(agg), "cell set mismatch vs census"

    # --- join + the dark rule (no height record at all) ---
    out = []
    for b in baked:
        a = agg[b["id"]]
        assert a["n"] == b["n_storeys_module"], (b["id"], a["n"], b["n_storeys_module"])
        dark = a["max"] is None
        clat, clng = h3.cell_to_latlng(b["id"])
        out.append({
            "id": b["id"], "c_raw": b["c_raw"], "ring_raw": b["ring_raw"],
            "lng": clng, "lat": clat,
            "m": 0.0 if dark else float(a["max"]),
            "n": a["n"], "cov": a["nh"] / a["n"], "dark": dark,
            "tallest": a["tallest"],
        })

    standing = [c for c in out if not c["dark"]]
    dark_cells = [c for c in out if c["dark"]]
    assert len(standing) == 1153 == gate["cellsWithDefinedMax"], len(standing)
    assert len(dark_cells) == 20 == gate["cellsNoHeightRecord"], len(dark_cells)
    assert all(c["cov"] == 0 for c in dark_cells)

    # --- class design asserted against the gate ---
    vals = sorted(c["m"] for c in standing)

    def pct_higher(p):
        rank = math.ceil(p / 100 * len(vals))
        return vals[max(0, rank - 1)]

    ths = [pct_higher(p) for p in (50, 80, 95, 99)]
    assert ths == gate["classThresholds_p50_p80_p95_p99"], ths
    counts = [0] * 5
    for c in standing:
        c["cls"] = sum(1 for t in ths if c["m"] >= t)
        counts[c["cls"]] += 1
    assert counts == gate["classCounts_bottomToTop"], counts
    peak = max(standing, key=lambda c: c["m"])
    assert peak["m"] == 235.2 == gate["maxHeightDistribution"]["max"]
    assert peak["id"] == gate["top20"][0]["cell"], peak["id"]
    assert peak["tallest"]["id"] == gate["fieldTallestBuilding"]["id"]

    logs = [math.log10(c["m"]) for c in standing]
    lo, hi = min(logs), max(logs)
    for c in out:
        c["vn"] = 0.0 if c["dark"] else (math.log10(c["m"]) - lo) / (hi - lo)
        c["h"] = 0.0 if c["dark"] else c["m"]

    meta = {
        "anchor": {"lng": ANCHOR_LNG, "lat": ANCHOR_LAT},
        "h3Resolution": RES,
        "fill": 0.92,
        "areaRadiusM": AREA_RADIUS_M,
        "featuresInArea": in_area,
        "aggregatedBuildings": in_area,
        "heightKnownBuildings": height_known,
        "excludedNoHeight": in_area - height_known,
        "heightCoverageShare": round(height_known / in_area, 4),
        "cellsTotal": len(out),
        "cellsStanding": len(standing),
        "cellsFlatDark": len(dark_cells),
        "maxHeightM": peak["m"],
        "tallestCell": {
            "lng": round(peak["lng"], 5), "lat": round(peak["lat"], 5),
            "heightM": peak["m"], "buildings": peak["n"],
            "coverage": round(peak["cov"], 3),
        },
    }

    lines = [
        "// GENERATED by scripts/aggregate_tallest_cells.py — do not edit by hand.",
        "// EXP-056 『一番高い棟の地図』: PLATEAU buildings aggregated",
        "// into the SAME 1,173 H3 resolution-10 cells as EXP-039/044/",
        "// 050 (geometry copied verbatim from src/storeysCells.ts, so",
        "// the field's three portraits compare cell-for-cell). Each",
        "// cell's quantity is the MAXIMUM of its buildings' recorded",
        "// bldg:measuredHeight — the single tallest building standing",
        "// in the cell — NOT a sum. A cell is dark only when NO",
        "// building in it carries a height record at all (20 cells):",
        "// EXP-050's coverage rule guards a sum (a thin record",
        "// understates a total), but a max over a thin record still",
        "// names a real building at its real height, so the class",
        "// population is the 1,153 cells with a defined max",
        "// (queue-4 P4 gate, ~/workspace/.tmp/exp056/gate.json).",
        "// h carries the max itself (the flat map never extrudes).",
        "// Coordinates are local metres in the SDK's geodetic tangent",
        "// frame at the anchor (+X = West, +Y = Up, +Z = North).",
        "// Source census: ~/workspace/.tmp/exp033/features.json",
        "// (28,174 features).",
        "",
        "export interface TallestCell {",
        "  /** Centre in local metres [x = -east, z = +north]. */",
        "  c: [number, number];",
        "  /** Drawn outline (H3 boundary shrunk by the fill factor), local metres. */",
        "  ring: Array<[number, number]>;",
        "  /** The cell's max height itself, metres (0 for dark cells). The flat map never extrudes. */",
        "  h: number;",
        "  /** Max recorded measuredHeight among the cell's buildings, metres. 0 for dark cells. */",
        "  m: number;",
        "  /** Buildings in the cell. */",
        "  n: number;",
        "  /** Share of the cell's buildings that have a height record (0..1). */",
        "  cov: number;",
        "  /** 1 = no building in the cell carries a height record: flat and dark in every phase. */",
        "  dark: 0 | 1;",
        "  /** log10(max height) normalised over the standing field (shape only). */",
        "  vn: number;",
        "}",
        "",
        f"export const TALLEST_META = {json.dumps(meta, ensure_ascii=False, indent=2)} as const;",
        "",
        "export const TALLEST_CELLS: TallestCell[] = [",
    ]
    for c in out:
        lines.append(
            f"  {{ c: {c['c_raw']}, ring: [{c['ring_raw']}], "
            f"h: {fmt(c['h'])}, m: {fmt(c['m'])}, n: {c['n']}, "
            f"cov: {round(c['cov'], 3)}, dark: {1 if c['dark'] else 0}, "
            f"vn: {round(c['vn'], 3)} }},"
        )
    lines.append("];")
    lines.append("")
    OUT.write_text("\n".join(lines))

    # Scratch copy for the framing computation (lng/lat geometry).
    scratch = []
    for c in out:
        boundary = h3.cell_to_boundary(c["id"])
        scratch.append({
            "id": c["id"], "lng": c["lng"], "lat": c["lat"],
            "ringLngLat": [[lng, lat] for lat, lng in boundary],
            "m": c["m"], "dark": 1 if c["dark"] else 0,
            "cls": c.get("cls", -1), "n": c["n"],
        })
    CELLS_JSON.write_text(json.dumps(scratch, ensure_ascii=False))
    print(f"wrote {OUT}: {len(out)} cells ({len(standing)} standing, "
          f"{len(dark_cells)} dark), {in_area} buildings, "
          f"max {peak['m']} m in cell {peak['id']}")


if __name__ == "__main__":
    main()
