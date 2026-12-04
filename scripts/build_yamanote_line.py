#!/usr/bin/env python3
"""EXP-072: bake the rail-line datasets into a TS module.

Sources (verified scratch datasets, do not re-derive here):
- ~/workspace/.tmp/exp072/ring_rel1972920.json — the Yamanote
  loop assembled by the EXP-072 gate (analyze4.py: platform ways
  excluded, graph over shared node coordinates, shortest paths
  between the ordered stops, EPSG:6677 metres; ring 34.46 km,
  all 31 legs connected, 0 fails). The file's polyline ends one
  short segment (64.6 m at Shinagawa) short of its start because
  the gate's concatenation dropped each leg's final point; the
  graph cycle itself is closed, so the bake closes it by
  appending the first point — that segment is real track.
- ~/workspace/.tmp/exp072/chuo_tokyo_shinjuku.json — the Chuo
  segment assembled in session 1 by the same graph method from
  rel 9069258 (Chuo Rapid, down): all 547 member ways are
  railway=rail (zero platform ways — verified by tags and by
  the absence of closed ways), Tokyo -> Shinjuku 4 legs, 0
  fails, 10.17 km (JR's official Tokyo-Shinjuku distance is
  10.3 km).
- Stop names/coords: yamanote_relations_geom.json (rel 1972920's
  stop members) + stop_nodes.json (names).

Data: OpenStreetMap, (c) OpenStreetMap contributors, ODbL 1.0.
Fetched via Overpass 2026-12-04 (gate + session 1).

Bake: project to EPSG:6677 (plane rectangular zone IX — the
gate's CRS; EPSG:3857 metres inflate by 1/cos(35.68 deg) =
1.231x and must never be used), resample to <= 25 m vertex
spacing (20 m step), express vertices as ENU metre offsets
from the loop centroid (the desc's anchor), and compute
cumulative arc length. Station arc positions are the nearest
resampled vertex to each real stop node (the stops are ring
vertices in the source graph, so the match is within one
resample step).

Output: src/yamanoteLine.ts (flat number arrays; the desc
converts ENU -> the SDK tangent frame (x = -east, y = up,
z = +north) at geometry build time).
"""
import json
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path.home() / "workspace/pylibs"))
from pyproj import Transformer

SCRATCH = pathlib.Path.home() / "workspace/.tmp/exp072"
OUT = pathlib.Path(__file__).resolve().parent.parent / "src/yamanoteLine.ts"
tr = Transformer.from_crs("EPSG:4326", "EPSG:6677", always_xy=True)
STEP_M = 20.0


def project(coords):
    return [tr.transform(lon, lat) for lon, lat in coords]


def resample(pts, step=STEP_M):
    """Arc-length resample of an open polyline; returns (points, total)."""
    cum = [0.0]
    for i in range(len(pts) - 1):
        cum.append(cum[-1] + math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]))
    total = cum[-1]
    out = []
    s, j = 0.0, 0
    while s < total:
        while j < len(cum) - 2 and cum[j + 1] < s:
            j += 1
        f = (s - cum[j]) / max(1e-9, cum[j + 1] - cum[j])
        out.append((pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f,
                    pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f))
        s += step
    out.append(pts[-1])
    return out, total


def fmt(nums):
    lines = []
    for i in range(0, len(nums), 60):
        lines.append("  " + ", ".join(repr(float(v)) for v in nums[i:i + 60]) + ",")
    return "\n".join(lines)


def main():
    # --- Yamanote ring ---
    ring_ll = json.loads((SCRATCH / "ring_rel1972920.json").read_text())["coords"]
    ring = project(ring_ll)
    gap = math.hypot(ring[0][0] - ring[-1][0], ring[0][1] - ring[-1][1])
    assert gap < 200, f"closing gap unexpectedly large: {gap}"
    ring_closed = ring + [ring[0]]
    rs, total = resample(ring_closed)
    gaps = [math.hypot(rs[i + 1][0] - rs[i][0], rs[i + 1][1] - rs[i][1]) for i in range(len(rs) - 1)]
    assert max(gaps) <= 25.0, f"resample gap {max(gaps)}"
    assert 34.2 < total / 1000 < 34.7, f"ring length {total/1000:.2f} km vs gate 34.46 km"

    # anchor = centroid of the resampled ring
    cx = sum(p[0] for p in rs) / len(rs)
    cy = sum(p[1] for p in rs) / len(rs)
    inv = Transformer.from_crs("EPSG:6677", "EPSG:4326", always_xy=True)
    clon, clat = inv.transform(cx, cy)

    def enu(p):
        return (round(p[0] - cx, 2), round(p[1] - cy, 2))

    # arc length at each resampled vertex
    arc = [0.0]
    for i in range(len(rs) - 1):
        arc.append(arc[-1] + math.hypot(rs[i + 1][0] - rs[i][0], rs[i + 1][1] - rs[i][1]))

    # --- stations (rel 1972920 stop members, in relation order) ---
    geom = json.loads((SCRATCH / "yamanote_relations_geom.json").read_text())
    rel = next(e for e in geom["elements"] if e["id"] == 1972920)
    stops = [(m["ref"], (m["lon"], m["lat"])) for m in rel["members"]
             if m["type"] == "node" and m.get("role", "").startswith("stop")]
    names = {e["id"]: e.get("tags", {}).get("name", "?")
             for e in json.loads((SCRATCH / "stop_nodes.json").read_text())["elements"]}
    stations = []
    seen = set()
    for sid, ll in stops:
        name = names.get(sid, f"#{sid}")
        if name in seen:
            continue  # Shinagawa appears at both ends of the relation
        seen.add(name)
        sp = tr.transform(ll[0], ll[1])
        best_i, best_d = -1, 1e18
        for i, p in enumerate(rs):
            d = (p[0] - sp[0]) ** 2 + (p[1] - sp[1]) ** 2
            if d < best_d:
                best_d, best_i = d, i
        assert best_d ** 0.5 < 30, f"stop {name} is {best_d ** 0.5:.1f} m off the ring"
        stations.append({"name": name, "arcM": round(arc[best_i], 1)})
    assert len(stations) == 30, f"{len(stations)} unique stations"
    canonical = ["品川", "大崎", "五反田", "目黒", "恵比寿", "渋谷", "原宿", "代々木", "新宿", "新大久保",
                 "高田馬場", "目白", "池袋", "大塚", "巣鴨", "駒込", "田端", "西日暮里", "日暮里", "鶯谷",
                 "上野", "御徒町", "秋葉原", "神田", "東京", "有楽町", "新橋", "浜松町", "田町", "高輪ゲートウェイ"]
    got = [s["name"] for s in stations]
    assert got == canonical, f"station order differs from the gate's canonical order: {got}"
    # The baked travel direction (Shinagawa -> Osaki -> ... ) is the
    # OUTER loop (sotogawa: west side northbound). Direction A in the
    # piece = this order; direction B = the inner loop.
    ring_flat = [c for p in rs for c in enu(p)]

    # --- Chuo segment Tokyo -> Shinjuku ---
    chuo_ll = json.loads((SCRATCH / "chuo_tokyo_shinjuku.json").read_text())["coords"]
    chuo = project(chuo_ll)
    cs, ctotal = resample(chuo)
    cgaps = [math.hypot(cs[i + 1][0] - cs[i][0], cs[i + 1][1] - cs[i][1]) for i in range(len(cs) - 1)]
    assert max(cgaps) <= 25.0
    assert 10.0 < ctotal / 1000 < 10.4, f"chuo length {ctotal/1000:.2f} km vs measured 10.17 km"
    chuo_flat = [c for p in cs for c in enu(p)]

    stations_ts = ",\n".join(
        f'  {{ name: "{s["name"]}", arcM: {s["arcM"]} }}' for s in stations)

    out = f"""// GENERATED by scripts/build_yamanote_line.py — do not edit by hand.
// EXP-072 『走る線』: the Yamanote loop and the Chuo segment
// (Tokyo -> Shinjuku) as baked centrelines. Source: OpenStreetMap
// route relations 1972920 (JR Yamanote, one direction's track —
// the piece draws ONE representative line per the gate's
// decision; direction is shown by the pulses) and 9069258 (Chuo
// Rapid, down), fetched via Overpass 2026-12-04 and assembled by
// the gate's graph method (platform ways excluded, shortest
// paths between the ordered stops; the Yamanote ring's closing
// segment at Shinagawa, 64.6 m, is restored by the bake — the
// gate verified all 31 legs connected, 0 fails). Data:
// (c) OpenStreetMap contributors, ODbL 1.0.
//
// Frame: local ENU metre offsets from the loop centroid
// (META.anchorLng/Lat), z-up. Vertices resampled to <= 25 m
// spacing (20 m step) in EPSG:6677 before offsetting. The
// ring's baked travel direction (Shinagawa -> Osaki -> Shibuya
// -> Shinjuku -> Ikebukuro -> Ueno -> Tokyo -> Shinagawa) is
// the OUTER loop; the reverse is the inner loop. Heights are
// NOT in this data (OSM ways carry none): the ribbon's height
// is the piece's schematisation, set by the recipe.

export interface RailLineMeta {{
  /** Anchor (the loop centroid): longitude / latitude. */
  anchorLng: number;
  anchorLat: number;
  /** Ring length, metres (gate: 34.46 km). */
  ringLengthM: number;
  /** Ring vertex count (resampled, includes the closing seam). */
  ringCount: number;
  /** Chuo segment length, metres (session 1: 10.17 km). */
  chuoLengthM: number;
  /** Chuo vertex count. */
  chuoCount: number;
}}

export const RAIL_META: RailLineMeta = {{
  anchorLng: {clon:.7f},
  anchorLat: {clat:.7f},
  ringLengthM: {total:.1f},
  ringCount: {len(rs)},
  chuoLengthM: {ctotal:.1f},
  chuoCount: {len(cs)},
}};

/** Yamanote ring vertices, flat ENU pairs [east, north] x {len(rs)}.
 *  The last vertex repeats the first (the closed seam). */
export const YAMANOTE_RING: number[] = [
{fmt(ring_flat)}
];

/** The ring's 30 stations in baked travel order (outer loop),
 *  with the arc position of the nearest ring vertex. */
export const YAMANOTE_STATIONS: Array<{{ name: string; arcM: number }}> = [
{stations_ts}
];

/** Chuo segment vertices, flat ENU pairs [east, north] x {len(cs)},
 *  Tokyo (arc 0) -> Shinjuku. Same anchor as the ring. */
export const CHUO_SEGMENT: number[] = [
{fmt(chuo_flat)}
];
"""
    OUT.write_text(out)
    print(f"wrote {OUT} ({len(out)} bytes)")
    print(f"ring: {len(rs)} vertices, {total/1000:.2f} km, anchor {clon:.6f},{clat:.6f}")
    print(f"chuo: {len(cs)} vertices, {ctotal/1000:.2f} km")
    print(f"stations: {len(stations)}, first arcs: {[(s['name'], s['arcM']) for s in stations[:4]]}")


if __name__ == "__main__":
    main()
