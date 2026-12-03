#!/usr/bin/env python3
"""EXP-062 — bake src/shinjukuTallestCells.ts: per-cell MAX
building height over EXP-055's Shinjuku field (the queue-5 W3
gate's aggregation, ~/workspace/.tmp/exp062/gate.py; gate
verdict PASS on all bars, recorded in gate_results.json).

The method is EXP-056's, transferred: the SAME 399 H3
resolution-10 cells within 2,000 m of the Tocho anchor
(139.6917, 35.6896) as EXP-055 — geometry (centre + fill-0.92
ring in local metres) is copied VERBATIM from the baked
src/shinjukuStoreysCells.ts records, joined by inverting each
baked centre back to its H3 id (EXP-056's method), so the
field's two portraits compare cell-for-cell. Each cell's
quantity is the MAXIMUM of its buildings' recorded
bldg:measuredHeight (the gate's `max`) — not a sum.

The dark rule is EXP-056's (a cell is dark only when NO
building in it carries a height record at all): on this field
it never fires — all 399 cells have a defined max (the gate's
cellsNoHeightRecord = 0), so the class population is the
whole field and the percentile thresholds / class counts
below are asserted against the gate.

h rides along as the max itself (the flat map never extrudes;
if the form ever flips, the prism would stand at the tallest
building's real height). vn is log10(max) normalised over the
field (shape only, as in the sibling modules).

Run: PYTHONPATH=~/workspace/pylibs python3 scripts/aggregate_shinjuku_tallest_cells.py
"""
import json
import math
import re
from pathlib import Path

import h3

ROOT = Path(__file__).resolve().parent.parent
GATE_RESULTS = Path.home() / "workspace/.tmp/exp062/gate_results.json"
GATE_CELLS = Path.home() / "workspace/.tmp/exp062/cells.json"
STOREYS_TS = ROOT / "src/shinjukuStoreysCells.ts"
OUT = ROOT / "src/shinjukuTallestCells.ts"
CELLS_JSON = Path.home() / "workspace/.tmp/exp062/baked_cells.json"

ANCHOR_LNG, ANCHOR_LAT = 139.6917, 35.6896
RES = 10
AREA_RADIUS_M = 2000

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
    gate = json.loads(GATE_RESULTS.read_text())
    gate_cells = {c["id"]: c for c in json.loads(GATE_CELLS.read_text())}

    # --- the gate's validation basis: its aggregation reproduces
    # EXP-055's module exactly (storeys sums, volumes, counts) ---
    val = gate["validationVsExp055"]
    assert val["maxAbsDiffStoreysSum"] == 0.0
    assert val["maxAbsDiffVolumeM3"] == 0.0
    assert val["maxAbsDiffBuildingCount"] == 0

    # --- geometry verbatim from the baked shinjuku storeys module ---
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
    assert len(baked) == 399 == gate["field"]["cells"], len(baked)
    assert {b["id"] for b in baked} == set(gate_cells), "cell set mismatch vs gate"

    # --- join + the dark rule (no height record at all) ---
    assert gate["cellsWithDefinedMax"] == 399
    assert gate["cellsNoHeightRecord"] == 0
    out = []
    total_n = 0
    total_nh = 0
    for b in baked:
        g = gate_cells[b["id"]]
        assert g["n"] == b["n_storeys_module"], (b["id"], g["n"], b["n_storeys_module"])
        assert isinstance(g["max"], (int, float)) and g["max"] > 0, b["id"]
        total_n += g["n"]
        total_nh += g["nh"]
        clat, clng = h3.cell_to_latlng(b["id"])
        out.append({
            "id": b["id"], "c_raw": b["c_raw"], "ring_raw": b["ring_raw"],
            "lng": clng, "lat": clat,
            "m": float(g["max"]),
            "n": g["n"], "cov": g["nh"] / g["n"], "dark": False,
        })
    assert total_n == 13417 == gate["field"]["buildings"], total_n
    assert total_nh == gate["bar1_heightCoverage"]["known"] == 12307, total_nh
    assert round(total_nh / total_n, 4) == gate["bar1_heightCoverage"]["value"] == 0.9173

    # --- class design asserted against the gate ---
    vals = sorted(c["m"] for c in out)

    def pct_higher(p):
        rank = math.ceil(p / 100 * len(vals))
        return vals[max(0, rank - 1)]

    ths = [pct_higher(p) for p in (50, 80, 95, 99)]
    assert ths == gate["classThresholds_p50_p80_p95_p99"], ths
    counts = [0] * 5
    for c in out:
        c["cls"] = sum(1 for t in ths if c["m"] >= t)
        counts[c["cls"]] += 1
    assert counts == gate["classCounts_bottomToTop"], counts

    # --- gate bars re-asserted from the joined field ---
    tall = [c for c in out if c["m"] >= 150]
    assert len(tall) == gate["bar2_tallCells"]["cells_ge_150"] == 17
    tall_ids = {c["id"] for c in tall}
    seen = set()
    clusters = []
    for c in tall:
        if c["id"] in seen:
            continue
        stack = [c["id"]]
        seen.add(c["id"])
        size = 0
        while stack:
            cur = stack.pop()
            size += 1
            for nb in h3.grid_disk(cur, 1):
                if nb in tall_ids and nb not in seen:
                    seen.add(nb)
                    stack.append(nb)
        clusters.append(size)
    assert max(clusters) == gate["bar2_tallCells"]["largestCluster"] == 6, clusters
    by_max = sorted(gate_cells.values(), key=lambda g: -g["max"])[:20]
    by_sto = sorted(gate_cells.values(), key=lambda g: -g["ssum"])[:20]
    overlap = len({g["id"] for g in by_max} & {g["id"] for g in by_sto})
    assert overlap == gate["bar3_top20Overlap"]["vsStoreysSum"] == 0, overlap

    peak = max(out, key=lambda c: c["m"])
    assert peak["m"] == 226 == gate["maxHeightDistribution"]["max"]
    assert peak["id"] == gate["fieldMaxCell"]["cell"], peak["id"]
    assert gate["fieldMaxCell"]["tallest"]["name"] == "東京都庁第一本庁舎"
    assert gate["fieldMaxCell"]["claimConfirmed"] is True

    logs = [math.log10(c["m"]) for c in out]
    lo, hi = min(logs), max(logs)
    for c in out:
        c["vn"] = (math.log10(c["m"]) - lo) / (hi - lo)
        c["h"] = c["m"]

    meta = {
        "anchor": {"lng": ANCHOR_LNG, "lat": ANCHOR_LAT},
        "h3Resolution": RES,
        "fill": 0.92,
        "areaRadiusM": AREA_RADIUS_M,
        "featuresInArea": total_n,
        "aggregatedBuildings": total_n,
        "heightKnownBuildings": total_nh,
        "excludedNoHeight": total_n - total_nh,
        "heightCoverageShare": round(total_nh / total_n, 4),
        "cellsTotal": len(out),
        "cellsStanding": len(out),
        "cellsFlatDark": 0,
        "maxHeightM": peak["m"],
        "tallestBuildingName": gate["fieldMaxCell"]["tallest"]["name"],
        "tallestCell": {
            "lng": round(peak["lng"], 5), "lat": round(peak["lat"], 5),
            "heightM": peak["m"], "buildings": peak["n"],
            "coverage": round(peak["cov"], 3),
        },
    }

    lines = [
        "// GENERATED by scripts/aggregate_shinjuku_tallest_cells.py — do not edit by hand.",
        "// EXP-062 『新宿の一番高い棟の地図』: PLATEAU buildings",
        "// aggregated into the SAME 399 H3 resolution-10 cells as",
        "// EXP-055 (geometry copied verbatim from",
        "// src/shinjukuStoreysCells.ts, so the field's two portraits",
        "// compare cell-for-cell). Each cell's quantity is the",
        "// MAXIMUM of its buildings' recorded bldg:measuredHeight",
        "// — the single tallest building standing in the cell —",
        "// NOT a sum. EXP-056's dark rule (a cell is dark only when",
        "// NO building in it carries a height record at all) never",
        "// fires on this field: all 399 cells have a defined max,",
        "// so the class population is the whole field (queue-5 W3",
        "// gate, ~/workspace/.tmp/exp062/gate_results.json). The",
        "// field maximum is the Tokyo Metropolitan Government",
        "// Building No. 1 itself, census-measured at 226 m (the",
        "// captions use the measured value, never the nominal",
        "// 243 m). h carries the max itself (the flat map never",
        "// extrudes). Coordinates are local metres in the SDK's",
        "// geodetic tangent frame at the anchor (+X = West,",
        "// +Y = Up, +Z = North). Source census: ~/workspace/.tmp/",
        "// exp045/features.json (EXP-045/046's Shinjuku census);",
        "// aggregation and gate: ~/workspace/.tmp/exp062/.",
        "",
        'import type { TallestCell } from "./tallestCells";',
        "",
        f"export const SHINJUKU_TALLEST_META = {json.dumps(meta, ensure_ascii=False, indent=2)} as const;",
        "",
        "export const SHINJUKU_TALLEST_CELLS: TallestCell[] = [",
    ]
    for c in out:
        lines.append(
            f"  {{ c: {c['c_raw']}, ring: [{c['ring_raw']}], "
            f"h: {fmt(c['h'])}, m: {fmt(c['m'])}, n: {c['n']}, "
            f"cov: {round(c['cov'], 3)}, dark: 0, "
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
            "m": c["m"], "dark": 0,
            "cls": c["cls"], "n": c["n"],
        })
    CELLS_JSON.write_text(json.dumps(scratch, ensure_ascii=False))
    print(f"wrote {OUT}: {len(out)} cells (all standing, 0 dark), "
          f"{total_n} buildings, max {peak['m']} m in cell {peak['id']}")


if __name__ == "__main__":
    main()
