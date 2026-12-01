#!/usr/bin/env python3
"""EXP-039 『体積の稜線』 — offline aggregation of PLATEAU building
volumes into H3 cells (humo's division of labour: scripts/ preprocess,
the runtime builds geometry from the result; zero new runtime deps).

Input:  the EXP-033/038 census scratch (features with centroid,
        measured height and roof-edge area per building):
        ~/workspace/.tmp/exp033/features.json
Output: src/volumeCells.ts — a GENERATED TypeScript module (do not
        edit by hand; re-run this script). The viewer imports it and
        VolumeRidgeDesc builds one hexagonal prism per cell at runtime.

The one rule, applied exactly:
  cell volume  = sum over the cell's buildings of
                 bldg:buildingRoofEdgeArea x bldg:measuredHeight
                 (stage.ts's volumeOf — defined only when BOTH
                 records exist and are positive)
  prism height = cell volume / DRAWN hexagon base area
                 (the hexagon area is (3*sqrt(3)/2)*r^2 for a regular
                 hexagon; here the drawn outline's own shoelace area,
                 so each prism's geometric volume EQUALS the cell's
                 measured building-volume sum — the EXP-039 spike
                 review's mandatory fix: never pi*r^2)
  coverage     = buildings with a volume / buildings in the cell.
                 A cell under the coverage threshold is rendered
                 laid flat and dark: its measured sum says more
                 about the record than about the city.

Coordinates: local metres in the SDK's geodetic tangent frame at the
anchor (MeshConfig.geodetic, "West-Up-North": +X = West, +Y = Up,
+Z = North — @navaramap/three MeshConfig docs), so x = -east,
z = +north, with the viewer's own equirectangular constants
(111320 * cos(lat), 110540 — the stage.ts formula family).

Pre-registered parameters (EXP-039.md, implementation section):
  H3 resolution 10, area = census features within 2800 m of Tokyo
  Station, fill 0.92 (gap between prisms), coverage threshold 0.5.

Run:  PYTHONPATH=~/workspace/pylibs python3 scripts/aggregate_volume_cells.py
      (h3 and pyproj live in ~/workspace/pylibs on this machine)
"""
import json
import math
import sys
from pathlib import Path

import h3

ROOT = Path(__file__).resolve().parent.parent
FEATURES = Path.home() / "workspace/.tmp/exp033/features.json"
OUT = ROOT / "src/volumeCells.ts"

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


def main():
    features = json.loads(FEATURES.read_text())
    cells = {}
    in_area = 0
    for f in features:
        if f["d"] > AREA_RADIUS_M:
            continue
        in_area += 1
        cell = h3.latlng_to_cell(f["y"], f["x"], RES)
        agg = cells.setdefault(cell, {"n": 0, "nk": 0, "vol": 0.0})
        agg["n"] += 1
        roof, h = f.get("roof"), f.get("h")
        if isinstance(roof, (int, float)) and isinstance(h, (int, float)) and roof > 0 and h > 0:
            agg["nk"] += 1
            agg["vol"] += roof * h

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
        # The mandatory hexagon-area rule: height from the DRAWN base
        # area, so prism volume == cell volume exactly.
        height = 0.0 if dark else agg["vol"] / area
        out.append({
            "id": cell_id, "lng": clng, "lat": clat, "c": centre, "ring": ring,
            "area": area, "n": agg["n"], "nk": agg["nk"], "vol": agg["vol"],
            "cov": cov, "dark": dark, "h": height,
        })

    standing = [c for c in out if not c["dark"]]
    assert all(c["h"] > 0 for c in standing), "standing cell with no height"
    assert all(c["h"] == 0 for c in out if c["dark"]), "dark cell with height"
    total_n = sum(c["n"] for c in out)
    total_nk = sum(c["nk"] for c in out)
    assert total_n == in_area, f"cell building sum {total_n} != features in area {in_area}"

    logs = [math.log10(c["vol"]) for c in standing]
    lo, hi = min(logs), max(logs)
    for c in out:
        c["vn"] = 0.0 if c["dark"] or c["vol"] <= 0 else (math.log10(c["vol"]) - lo) / (hi - lo)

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
        "volumeKnownBuildings": total_nk,
        "excludedNoVolume": total_n - total_nk,
        "cellsTotal": len(out),
        "cellsStanding": len(standing),
        "cellsFlatDark": len(out) - len(standing),
        "totalVolumeM3": round(sum(c["vol"] for c in out)),
        "maxHeightM": round(tallest["h"], 1),
        "tallestCell": {
            "lng": round(tallest["lng"], 5), "lat": round(tallest["lat"], 5),
            "heightM": round(tallest["h"], 1), "volumeM3": round(tallest["vol"]),
            "buildings": tallest["n"], "coverage": round(tallest["cov"], 3),
        },
    }

    def r1(v):
        return round(v, 1)

    lines = [
        "// GENERATED by scripts/aggregate_volume_cells.py — do not edit by hand.",
        "// EXP-039 『体積の稜線』: PLATEAU buildings aggregated into H3",
        "// resolution-10 cells. Each cell's volume is the sum of its",
        "// buildings' real volumes (roof-edge area x measured height,",
        "// stage.ts's volumeOf); each prism's height is that volume",
        "// divided by the DRAWN hexagon's base area, so the prism's",
        "// geometric volume equals the cell's measured volume sum.",
        "// Cells under the coverage threshold (share of buildings with",
        "// a volume) are dark: laid flat, they never rise. Coordinates",
        "// are local metres in the SDK's geodetic tangent frame at the",
        "// anchor (+X = West, +Y = Up, +Z = North). Source census:",
        "// ~/workspace/.tmp/exp033/features.json (28,174 features).",
        "",
        "export interface VolumeCell {",
        "  /** Centre in local metres [x = -east, z = +north]. */",
        "  c: [number, number];",
        "  /** Drawn outline (H3 boundary shrunk by the fill factor), local metres. */",
        "  ring: Array<[number, number]>;",
        "  /** Prism height in metres: cell volume / drawn base area. 0 for dark cells. */",
        "  h: number;",
        "  /** Cell volume sum, m3. */",
        "  v: number;",
        "  /** Buildings in the cell. */",
        "  n: number;",
        "  /** Share of the cell's buildings that have a volume (0..1). */",
        "  cov: number;",
        "  /** 1 = below the coverage threshold: laid flat and dark, never rises. */",
        "  dark: 0 | 1;",
        "  /** log10(volume) normalised over the standing field (flat-phase map shading only). */",
        "  vn: number;",
        "}",
        "",
        f"export const VOLUME_RIDGE_META = {json.dumps(meta, ensure_ascii=False, indent=2)} as const;",
        "",
        "export const VOLUME_CELLS: VolumeCell[] = [",
    ]
    for c in out:
        ring = ",".join(f"[{r1(x)},{r1(z)}]" for x, z in c["ring"])
        lines.append(
            f"  {{ c: [{r1(c['c'][0])},{r1(c['c'][1])}], ring: [{ring}], "
            f"h: {r1(c['h'])}, v: {round(c['vol'])}, n: {c['n']}, "
            f"cov: {round(c['cov'], 3)}, dark: {1 if c['dark'] else 0}, vn: {round(c['vn'], 3)} }},"
        )
    lines.append("];")
    lines.append("")
    OUT.write_text("\n".join(lines))

    print(f"features in area (d<={AREA_RADIUS_M} m): {in_area}")
    print(f"buildings aggregated: {total_n}  volume-known: {total_nk}  excluded (no volume): {total_n - total_nk}")
    print(f"cells: {len(out)} total, {len(standing)} standing, {len(out) - len(standing)} flat-dark (coverage < {COVERAGE_THRESHOLD})")
    print(f"total volume: {meta['totalVolumeM3']:,} m3")
    print(f"standing heights m: min {heights[0]:.1f} p50 {pct(0.5):.1f} p90 {pct(0.9):.1f} p99 {pct(0.99):.1f} max {heights[-1]:.1f}")
    print(f"tallest cell: h={tallest['h']:.1f} m vol={tallest['vol']:,.0f} m3 n={tallest['n']} cov={tallest['cov']:.2f} at ({tallest['lng']:.5f}, {tallest['lat']:.5f})")
    top5 = sorted(standing, key=lambda c: -c["h"])[:5]
    for t in top5:
        print(f"  top: h={t['h']:.1f} vol={t['vol']:,.0f} n={t['n']} cov={t['cov']:.2f} at ({t['lng']:.5f}, {t['lat']:.5f})")
    print(f"wrote {OUT} ({OUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    sys.exit(main())
