#!/usr/bin/env python3
"""EXP-051 『用途の稜線』 — offline aggregation of PLATEAU building
volumes into H3 cells, split by usage category (EXP-036 x EXP-039:
the hexagonal ridge morphs through usages — each phase, every
cell's prism height is that cell's total real volume OF ONE USAGE
ONLY).

Input:  the EXP-033/038 census scratch (features with centroid,
        measured height, roof-edge area and usage per building):
        ~/workspace/.tmp/exp033/features.json
Output: src/usageCells.ts — a GENERATED TypeScript module (do not
        edit by hand; re-run this script). The viewer imports it
        and UsageRidgeDesc builds the prism field at runtime.

The geometry is EXP-039's, unchanged: the SAME 1,173 H3
resolution-10 cells over the SAME field (census features within
2800 m of Tokyo Station), the SAME drawn outlines (fill 0.92) and
the SAME coverage rule (a cell whose TOTAL volume coverage is
under 0.5 is dark: laid flat in EVERY phase — EXP-051 keeps
EXP-039's rule verbatim, so the four usage portraits share one
honest ground). Per cell and per shown usage:

  usage volume  = sum over the cell's buildings OF THAT USAGE of
                  bldg:buildingRoofEdgeArea x bldg:measuredHeight
                  (stage.ts's volumeOf — both records, positive)
  usage height  = usage volume / DRAWN hexagon base area
                  (EXP-039's mandatory rule: the prism's geometric
                  volume equals the cell's measured usage-volume
                  sum; never pi*r^2)
  usage norm    = log10(usage volume) normalised over the usage's
                  own standing nonzero cells (the flat phase's
                  legend for that usage's field)

The shown set (gate: docs/experiments/EXP-051.md — every usage
with relief >= ~8x and a distinct peak district was measured;
these four were chosen for geographic contrast and mass):
  0 業務施設 (offices)      peak 219.6 m, Otemachi
  1 共同住宅 (apartments)   peak 108.1 m, Kachidoki
  2 商業施設 (commercial)   peak 190.1 m, Yurakucho
  3 運輸倉庫施設 (transport) drawn peak 48.2 m, the Tokyo Station
    block. The usage's RAW field peaks at 84.8 m in the cell
    centred on the station (139.76883, 35.68292), but that cell's
    TOTAL coverage is 0.333 (9 buildings, 3 with a volume
    record), so under the shared dark rule it stays flat in every
    phase — the piece does not draw what the record cannot
    support, and the drawn transport peak is the station block's
    standing south cell (48.2 m). The gate table in EXP-051.md
    reports the raw fields; this module's META reports the DRAWN
    (standing-only) fields.
Omitted honestly (named in the piece's caption and record):
住宅 (max 2.6 m — cannot stand as a ridge), 店舗等併用住宅
(35.1 m carpet), 文教厚生施設 / 官公庁施設 / 宿泊施設 /
供給処理施設 / 作業所併用住宅 / 工場， and buildings with no
usage record.

Coordinates: local metres in the SDK's geodetic tangent frame at
the anchor (+X = West, +Y = Up, +Z = North), as EXP-039.

Run:  PYTHONPATH=~/workspace/pylibs python3 scripts/aggregate_usage_cells.py
"""
import json
import math
import sys
from collections import Counter
from pathlib import Path

import h3

ROOT = Path(__file__).resolve().parent.parent
FEATURES = Path.home() / "workspace/.tmp/exp033/features.json"
OUT = ROOT / "src/usageCells.ts"

ANCHOR_LNG, ANCHOR_LAT = 139.7671, 35.6812  # PLACES.tokyo camera target (Tokyo Station)
RES = 10
AREA_RADIUS_M = 2800
FILL = 0.92
COVERAGE_THRESHOLD = 0.5

USAGES = ["業務施設", "共同住宅", "商業施設", "運輸倉庫施設"]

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


def main():
    features = json.loads(FEATURES.read_text())
    cells = {}
    in_area = 0
    for f in features:
        if f["d"] > AREA_RADIUS_M:
            continue
        in_area += 1
        cell = h3.latlng_to_cell(f["y"], f["x"], RES)
        agg = cells.setdefault(cell, {
            "n": 0, "nk": 0, "vol": 0.0,
            "u_n": [0] * len(USAGES), "u_nk": [0] * len(USAGES),
            "u_vol": [0.0] * len(USAGES), "addr": Counter(),
        })
        agg["n"] += 1
        if f.get("address"):
            agg["addr"][f["address"]] += 1
        roof, h = f.get("roof"), f.get("h")
        has_vol = isinstance(roof, (int, float)) and isinstance(h, (int, float)) and roof > 0 and h > 0
        if has_vol:
            agg["nk"] += 1
            agg["vol"] += roof * h
        usage = f.get("usage")
        if usage in USAGES:
            ui = USAGES.index(usage)
            agg["u_n"][ui] += 1
            if has_vol:
                agg["u_nk"][ui] += 1
                agg["u_vol"][ui] += roof * h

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
        height = 0.0 if dark else agg["vol"] / area
        hu = [0.0 if dark else agg["u_vol"][ui] / area for ui in range(len(USAGES))]
        out.append({
            "id": cell_id, "lng": clng, "lat": clat, "c": centre, "ring": ring,
            "area": area, "n": agg["n"], "nk": agg["nk"], "vol": agg["vol"],
            "cov": cov, "dark": dark, "h": height, "hu": hu,
            "u_n": agg["u_n"], "u_nk": agg["u_nk"], "u_vol": agg["u_vol"],
            "addr": agg["addr"],
        })

    standing = [c for c in out if not c["dark"]]
    assert all(c["h"] > 0 for c in standing), "standing cell with no height"
    assert all(c["h"] == 0 and all(v == 0 for v in c["hu"]) for c in out if c["dark"]), "dark cell with height"
    total_n = sum(c["n"] for c in out)
    total_nk = sum(c["nk"] for c in out)
    assert total_n == in_area, f"cell building sum {total_n} != features in area {in_area}"

    logs = [math.log10(c["vol"]) for c in standing]
    lo, hi = min(logs), max(logs)
    for c in out:
        c["vn"] = 0.0 if c["dark"] or c["vol"] <= 0 else (math.log10(c["vol"]) - lo) / (hi - lo)
    # Per-usage norms: each usage's flat-phase legend is normalised
    # over that usage's own standing nonzero cells.
    for ui in range(len(USAGES)):
        ulogs = [math.log10(c["u_vol"][ui]) for c in standing if c["u_vol"][ui] > 0]
        ulo, uhi = min(ulogs), max(ulogs)
        for c in out:
            if ui == 0:
                c["vnu"] = [0.0] * len(USAGES)
            c["vnu"][ui] = 0.0 if c["dark"] or c["u_vol"][ui] <= 0 else (math.log10(c["u_vol"][ui]) - ulo) / (uhi - ulo)

    out.sort(key=lambda c: (c["c"][1], c["c"][0]))  # EXP-039's stable order: north, then west-x

    usage_meta = []
    for ui, usage in enumerate(USAGES):
        nz = [c for c in standing if c["u_vol"][ui] > 0]
        hs = sorted(c["hu"][ui] for c in nz)
        peak = max(nz, key=lambda c: c["hu"][ui])
        med = hs[len(hs) // 2] if len(hs) % 2 else (hs[len(hs) // 2 - 1] + hs[len(hs) // 2]) / 2
        usage_meta.append({
            "usage": usage,
            "buildings": sum(c["u_n"][ui] for c in out),
            "volumeBuildings": sum(c["u_nk"][ui] for c in out),
            "totalVolumeM3": round(sum(c["u_vol"][ui] for c in out)),
            "nonzeroCells": len(nz),
            "maxHeightM": round(peak["hu"][ui], 1),
            "medianHeightM": round(med, 2),
            "reliefRatio": round(peak["hu"][ui] / med, 1),
            "peakCell": {
                "lng": round(peak["lng"], 5), "lat": round(peak["lat"], 5),
                "heightM": round(peak["hu"][ui], 1), "volumeM3": round(peak["u_vol"][ui]),
                "buildings": peak["u_nk"][ui],
                "district": peak["addr"].most_common(1)[0][0] if peak["addr"] else "",
            },
        })

    tallest = max(standing, key=lambda c: c["h"])
    meta = {
        "anchor": {"lng": ANCHOR_LNG, "lat": ANCHOR_LAT},
        "h3Resolution": RES,
        "fill": FILL,
        "coverageThreshold": COVERAGE_THRESHOLD,
        "areaRadiusM": AREA_RADIUS_M,
        "featuresInArea": in_area,
        "aggregatedBuildings": total_n,
        "volumeKnownBuildings": total_nk,
        "excludedNoVolume": total_n - total_nk,
        "cellsTotal": len(out),
        "cellsStanding": len(standing),
        "cellsFlatDark": len(out) - len(standing),
        "totalVolumeM3": round(sum(c["vol"] for c in out)),
        "maxHeightM": round(tallest["h"], 1),
        "usages": usage_meta,
    }

    def r1(v):
        return round(v, 1)

    lines = [
        "// GENERATED by scripts/aggregate_usage_cells.py — do not edit by hand.",
        "// EXP-051 『用途の稜線』: PLATEAU buildings aggregated into the",
        "// SAME H3 resolution-10 cells as EXP-039 (src/volumeCells.ts),",
        "// with each cell's volume additionally split by usage category",
        "// (EXP-036's categories). Per cell and per shown usage, the",
        "// prism height is that usage's volume sum divided by the DRAWN",
        "// hexagon's base area, so the prism's geometric volume equals",
        "// the cell's measured volume OF THAT USAGE (EXP-039's rule).",
        "// The dark rule is EXP-039's, on TOTAL coverage: cells under",
        "// the threshold are flat and dark in EVERY phase. Coordinates",
        "// are local metres in the SDK's geodetic tangent frame at the",
        "// anchor (+X = West, +Y = Up, +Z = North). Usage order is",
        "// USAGE_RIDGE_ORDER: 0 業務施設 / 1 共同住宅 / 2 商業施設 /",
        "// 3 運輸倉庫施設. Source census:",
        "// ~/workspace/.tmp/exp033/features.json (28,174 features).",
        "",
        "export const USAGE_RIDGE_ORDER = [\"業務施設\", \"共同住宅\", \"商業施設\", \"運輸倉庫施設\"] as const;",
        "",
        "export interface UsageCell {",
        "  /** Centre in local metres [x = -east, z = +north]. */",
        "  c: [number, number];",
        "  /** Drawn outline (H3 boundary shrunk by the fill factor), local metres. */",
        "  ring: Array<[number, number]>;",
        "  /** Total prism height in metres (all usages, as EXP-039). 0 for dark cells. */",
        "  h: number;",
        "  /** Total cell volume sum, m3 (all usages, as EXP-039). */",
        "  v: number;",
        "  /** Buildings in the cell. */",
        "  n: number;",
        "  /** Share of the cell's buildings that have a volume (0..1). */",
        "  cov: number;",
        "  /** 1 = below the TOTAL coverage threshold: laid flat and dark in every phase. */",
        "  dark: 0 | 1;",
        "  /** log10(total volume) normalised over the standing field (EXP-039's norm). */",
        "  vn: number;",
        "  /** Per-usage prism heights in metres, in USAGE_RIDGE_ORDER. 0 where the cell has no volume of that usage, and for dark cells. */",
        "  hu: [number, number, number, number];",
        "  /** Per-usage volume sums, m3, in USAGE_RIDGE_ORDER. */",
        "  vu: [number, number, number, number];",
        "  /** Per-usage log10(volume) norms over that usage's own standing nonzero cells (flat-phase shading). */",
        "  vnu: [number, number, number, number];",
        "}",
        "",
        f"export const USAGE_RIDGE_META = {json.dumps(meta, ensure_ascii=False, indent=2)} as const;",
        "",
        "export const USAGE_CELLS: UsageCell[] = [",
    ]
    for c in out:
        ring = ",".join(f"[{r1(x)},{r1(z)}]" for x, z in c["ring"])
        hu = ",".join(str(r1(v)) for v in c["hu"])
        vu = ",".join(str(round(v)) for v in c["u_vol"])
        vnu = ",".join(str(round(v, 3)) for v in c["vnu"])
        lines.append(
            f"  {{ c: [{r1(c['c'][0])},{r1(c['c'][1])}], ring: [{ring}], "
            f"h: {r1(c['h'])}, v: {round(c['vol'])}, n: {c['n']}, "
            f"cov: {round(c['cov'], 3)}, dark: {1 if c['dark'] else 0}, vn: {round(c['vn'], 3)}, "
            f"hu: [{hu}], vu: [{vu}], vnu: [{vnu}] }},"
        )
    lines.append("];")
    lines.append("")
    OUT.write_text("\n".join(lines))

    print(f"features in area (d<={AREA_RADIUS_M} m): {in_area}")
    print(f"buildings aggregated: {total_n}  volume-known: {total_nk}  excluded (no volume): {total_n - total_nk}")
    print(f"cells: {len(out)} total, {len(standing)} standing, {len(out) - len(standing)} flat-dark (coverage < {COVERAGE_THRESHOLD})")
    for m in usage_meta:
        print(f"{m['usage']}: vol-buildings {m['volumeBuildings']}  total {m['totalVolumeM3']:,} m3  "
              f"nonzero standing cells {m['nonzeroCells']}  max {m['maxHeightM']} m  median {m['medianHeightM']} m  "
              f"relief {m['reliefRatio']}x  peak {m['peakCell']['district']} ({m['peakCell']['lng']}, {m['peakCell']['lat']})")
    print(f"wrote {OUT} ({OUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    sys.exit(main())
