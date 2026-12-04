#!/usr/bin/env python3
"""EXP-077 『濠と線路』 — bake the hero bend routes.

Source: the EXP-076 gate's cache (~/workspace/.tmp/exp076/) —
241 Whereabouts /v1/jp-route walk responses fetched 2026-12-04
(241/241 success), the gate's analysis rows, and jp-reverse
origin names cached alongside. NO new API calls: the 11 hero
routes are selected from the gate's measured rows (the gate
record, docs/experiments/EXP-076.md, is the authority for
straight / walk / excess / index).

Selection (director's brief): large lateral bend AND large
excess metres, spread over the gate's three named barrier
groups, no near-duplicates:
  palace (皇居の濠)      g-6_+2, g-6_+4, g-7_+0, g-7_-1
  north  (駅北スロート)  g-3_+1, g-3_+2, g-2_+0, g-1_+0
  south  (駅南の高架)    g+0_-1, g+1_-1, g+1_-3

Geometry: each route's real walk polyline, projected to
EPSG:6677, resampled to <= 25 m (20 m step, the EXP-072
discipline), stored as ENU metre offsets from the anchor — the
routes' shared endpoint, Tokyo Station (all 11 geometries end
at exactly (139.767, 35.6811), asserted below). The GHOST each
route is paired with is NOT baked: the desc derives it from the
route's own endpoints (the snapped start and the station), so
route and ghost share endpoints by construction. The gate's
straight/walk figures are origin-based (grid point -> station);
the drawn chord is the snapped-start chord — the two differ by
at most the snap distance (<= 200 m by the gate's validity cut;
the heroes' snaps are printed by this script), and EXP-077.md
records both bend figures (gate chord vs drawn chord).

Corridor heights (the ribbon-height evidence): the lab's exp032
census (centroid + measured height, 24,092 buildings with
height) — max building height within 25 m of each walk polyline,
the EXP-072 spike's method. Global max is asserted <= 67 m;
the piece's single height is 75 m (recipe), clearing it with
8 m of margin.

Run: PYTHONPATH=~/workspace/pylibs python3 scripts/build_bend_routes.py
"""
import json, math, os, sys
sys.path.insert(0, os.path.expanduser("~/workspace/pylibs"))
from pyproj import Transformer

GATE = os.path.expanduser("~/workspace/.tmp/exp076")
CENSUS = os.path.expanduser("~/workspace/.tmp/exp032/features.json")
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "bendRoutes.ts")
to6677 = Transformer.from_crs(4326, 6677, always_xy=True)

# group index: 0 palace, 1 north, 2 south (stage.ts's bendGroupAt order)
HEROES = [
    # (grid id, group, origin label, barrier label)
    ("g-6_+2", 0, "皇居・東御苑（千代田）", "皇居の濠・北東角"),
    ("g-6_+4", 0, "九段南2丁目", "皇居の濠・北"),
    ("g-7_+0", 0, "隼町", "皇居の濠・桜田門"),
    ("g-7_-1", 0, "永田町1丁目", "皇居の濠・南西"),
    ("g-3_+1", 1, "大手門前（千代田）", "駅北の線路スロート＋日本橋川"),
    ("g-3_+2", 1, "皇居東・大手門北（千代田）", "駅北の線路スロート＋日本橋川"),
    ("g-2_+0", 1, "皇居外苑", "駅舎と線路そのもの"),
    ("g-1_+0", 1, "丸の内2丁目", "駅舎と線路そのもの"),
    ("g+0_-1", 2, "丸の内1丁目", "駅南のJR線路高架"),
    ("g+1_-1", 2, "京橋1丁目", "駅南のJR線路高架"),
    ("g+1_-3", 2, "銀座1丁目", "駅南のJR線路高架"),
]

rows = {r["id"]: r for r in json.load(open(f"{GATE}/rows.json"))}
emblems = {e["id"]: e for e in json.load(open(f"{GATE}/analysis.json"))["emblems"]}
buildings = []
for b in json.load(open(CENSUS)):
    if b.get("h"):
        x, y = to6677.transform(b["x"], b["y"])
        buildings.append((x, y, b["h"]))

def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy
    t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L2))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))

def subdivide(pts, max_gap=25.0):
    """Keep every real vertex (the bend's shape is the exhibit —
    a uniform resample cuts corners on jagged street geometry,
    measured at 2.5% of length on the palace routes); only
    subdivide segments longer than max_gap so no gap exceeds
    it (the EXP-072 <= 25 m discipline)."""
    out = [pts[0]]
    for i in range(1, len(pts)):
        (ax, ay), (bx, by) = pts[i - 1], pts[i]
        seg = math.hypot(bx - ax, by - ay)
        n = max(1, math.ceil(seg / max_gap))
        for k in range(1, n):
            t = k / n
            out.append((ax + (bx - ax) * t, ay + (by - ay) * t))
        out.append((bx, by))
    return out

# Anchor: the shared endpoint (asserted identical for all heroes).
ends = set()
for gid, *_ in HEROES:
    g = json.load(open(f"{GATE}/raw/{gid}.json"))["geometry"]
    ends.add((g[-1][0], g[-1][1]))
assert len(ends) == 1, f"hero endpoints differ: {ends}"
(anchor_lon, anchor_lat) = next(iter(ends))
ax0, ay0 = to6677.transform(anchor_lon, anchor_lat)
print(f"anchor (Tokyo Station endpoint): {anchor_lon}, {anchor_lat}")

routes = []
global_corr_max = 0.0
for gid, group, origin, barrier in HEROES:
    raw = json.load(open(f"{GATE}/raw/{gid}.json"))
    geom = raw["geometry"]
    pts = [to6677.transform(lon, lat) for lon, lat in geom]
    plen = sum(math.hypot(pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1]) for i in range(1, len(pts)))
    assert abs(plen - raw["metres"]) <= 6, f"{gid}: geometry length {plen:.0f} vs API metres {raw['metres']}"
    (sx, sy), (ex, ey) = pts[0], pts[-1]
    dev_drawn = max(seg_dist(px, py, sx, sy, ex, ey) for px, py in pts)
    dev_gate = emblems[gid]["max_dev_m"] if gid in emblems else None
    # corridor heights within 25 m of the polyline
    segs = [(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    minx = min(p[0] for p in pts) - 30; maxx = max(p[0] for p in pts) + 30
    miny = min(p[1] for p in pts) - 30; maxy = max(p[1] for p in pts) + 30
    corr = [h for (x, y, h) in buildings
            if minx <= x <= maxx and miny <= y <= maxy
            and min(seg_dist(x, y, a[0], a[1], b[0], b[1]) for a, b in segs) <= 25]
    corr_max = max(corr) if corr else 0.0
    global_corr_max = max(global_corr_max, corr_max)
    rs = subdivide(pts)
    enu = []
    for (x, y) in rs:
        enu += [round(x - ax0, 2), round(y - ay0, 2)]
    r = rows[gid]
    routes.append({
        "id": gid, "group": group, "origin": origin, "barrier": barrier,
        "straightM": round(r["straight_m"]), "walkM": round(r["walk_m"]),
        "excessM": round(r["walk_m"] - r["straight_m"]), "index": round(r["index"], 3),
        "devGateM": dev_gate, "devDrawnM": round(dev_drawn),
        "snapM": r["snap_m"], "corrMaxM": corr_max, "pts": enu, "count": len(rs),
    })
    print(f"{gid} g{group} {origin}: straight {round(r['straight_m'])} walk {round(r['walk_m'])} "
          f"excess {round(r['walk_m']-r['straight_m'])} idx {r['index']:.3f} devGate {dev_gate} devDrawn {round(dev_drawn)} "
          f"snap {r['snap_m']}m corr25max {corr_max} n {len(rs)}")
assert global_corr_max <= 67.0, f"corridor max {global_corr_max} exceeds the recorded 67 m"
total_walk = sum(r["walkM"] for r in routes)
print(f"routes {len(routes)}, total walk {total_walk} m, global corr25 max {global_corr_max} m")

def fmt_pts(pts):
    lines = []
    for i in range(0, len(pts), 16):
        lines.append("    " + ", ".join(f"{v:.2f}" for v in pts[i:i + 16]) + ",")
    return "\n".join(lines)

route_blocks = []
for r in routes:
    route_blocks.append(f"""  {{ id: "{r['id']}", group: {r['group']}, origin: "{r['origin']}", barrier: "{r['barrier']}",
    straightM: {r['straightM']}, walkM: {r['walkM']}, excessM: {r['excessM']}, index: {r['index']},
    devGateM: {r['devGateM'] if r['devGateM'] is not None else 'null'}, devDrawnM: {r['devDrawnM']}, snapM: {r['snapM']}, count: {r['count']},
    pts: [
{fmt_pts(r['pts'])}
    ] }},""")

src = f"""// GENERATED by scripts/build_bend_routes.py — do not edit by hand.
// EXP-077 『濠と線路』: the 11 hero bend routes — real Whereabouts
// /v1/jp-route walk geometries (fetched by the EXP-076 gate,
// 2026-12-04, 241/241 success; raw responses cached in
// ~/workspace/.tmp/exp076/raw/), selected from the gate's
// measured rows for large lateral bend AND large excess metres
// across its three named barrier groups. Routes are
// OpenStreetMap data via Re:Earth Whereabouts — (c)
// OpenStreetMap contributors, ODbL 1.0.
//
// Frame: local ENU metre offsets from the anchor — Tokyo
// Station, the routes' shared endpoint (every geometry ends at
// exactly (139.767, 35.6811), asserted by the build script), so
// every route's last vertex is (0, 0). Vertices are the raw
// geometry's own, with segments over 25 m subdivided in
// EPSG:6677 before offsetting (a uniform resample cuts corners
// on jagged street geometry — 2.5% of length on the palace
// routes — so the bake keeps every real vertex).
// straightM / walkM / excessM / index are the GATE's figures
// (grid origin -> station, docs/experiments/EXP-076.md);
// devGateM is the gate's max lateral deviation on that chord
// (null where the gate's emblem table did not list the route),
// devDrawnM the same measure on the DRAWN chord (the route's
// own snapped start -> station) — the two differ by the snap
// (snapM). The ghost each route pairs with is derived by the
// desc from the route's endpoints, never baked.

export interface BendRouteMeta {{
  /** Anchor (Tokyo Station, the shared endpoint): lon / lat. */
  anchorLng: number;
  anchorLat: number;
  /** Hero route count. */
  routeCount: number;
  /** Sum of the heroes' real walk lengths, metres. */
  totalWalkM: number;
  /** Max building height within 25 m of any hero polyline
   *  (exp032 census) — the ribbon height's evidence. */
  corridorMaxM: number;
}}

export const BEND_META: BendRouteMeta = {{
  anchorLng: {anchor_lon},
  anchorLat: {anchor_lat},
  routeCount: {len(routes)},
  totalWalkM: {total_walk},
  corridorMaxM: {global_corr_max},
}};

export interface BendRoute {{
  id: string;
  /** 0 = palace moats, 1 = station-north rail throat, 2 = station-south viaduct. */
  group: number;
  origin: string;
  barrier: string;
  straightM: number;
  walkM: number;
  excessM: number;
  index: number;
  devGateM: number | null;
  devDrawnM: number;
  snapM: number;
  count: number;
  /** Flat ENU pairs [east, north] from the anchor; last = (0, 0). */
  pts: number[];
}}

export const BEND_ROUTES: BendRoute[] = [
{chr(10).join(route_blocks)}
];
"""
with open(OUT, "w") as f:
    f.write(src)
print("wrote", OUT)
