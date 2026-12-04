#!/usr/bin/env python3
"""EXP-081 『見えるのに、届かない』 — bake the hero pocket routes.

Source: the EXP-080 gate's cache (~/workspace/.tmp/exp080/) —
306 Whereabouts /v1/jp-route walk responses fetched 2026-12-04
(306/306 success), the gate's analysis rows, and jp-reverse
origin names cached alongside (reverse/ — the only lookups this
piece needed; the routes themselves are NOT re-fetched). The
gate (docs/experiments/EXP-080.md) REJECTED the field-wide
catchment map — severance is pockets, not a field (median
excess 99 m) — but proved a set of emblem pockets where a
station is visible yet not directly reachable. This piece is
the gate's re-specification seed (a): the pockets drawn as a
portrait in EXP-077's line grammar.

Selection (director's brief): the gate's emblems and named
zones, ~12 routes, each running to ITS OWN nearest station
(the formal difference from EXP-077's single-station fan):
  ryogoku (両国橋)      g+3_+5
  hamarikyu (浜離宮の壁) g-4_-8, g-5_-8
  palace-south (皇居南縁) g-9_-3, g-8_-3, g-9_-4
  koto (江東の運河網)    g+6_-6, g+6_-4, g+6_-8
  throat (駅北スロート)  g-6_+1, g-7_+1
  ueno (上野の駅マッス)  g-1_+10
Dropped candidate: g+4_+4 (両国駅 east bank, excess 308 m —
the weakest of the candidate set; the Ryogoku punchline is a
single line, and the station-mass micro-theme is carried by
Ueno at index 6.33).

Geometry: each route's real walk polyline, projected to
EPSG:6677, vertices kept verbatim with segments over 25 m
subdivided (the EXP-072/077 discipline — a uniform resample
cuts corners on jagged street geometry), stored as ENU metre
offsets from the anchor — the EXP-080 gate's field centre
(139.781, 35.684). There is NO shared endpoint: each route
ends at its own station (the geometry's last vertex, within
the router's destination snap of the requested station point,
asserted below). The GHOST each route pairs with is NOT baked:
the desc derives it from the route's own endpoints (snapped
start -> its station), so route and ghost share endpoints by
construction. The gate's straight/walk figures are grid-origin
based; the drawn chord is the snapped-start chord — the two
differ by at most the snap (printed per route).

Corridor heights (the ribbon-height evidence): the lab's
exp032 census (centroid + measured height), the EXP-072/077
method — max building height within 25 m of each walk
polyline, WHERE THE CENSUS COVERS. The census spans the
Chiyoda/Chuo tileset wards (lon <= ~139.792, lat <= ~35.704);
the Koto / Ryogoku-east / Ueno routes run outside it — and
outside the stage's tileset wards entirely (the stage draws
photo basemap only there) — so for those routes corrMaxM is
recorded as 0 = "no census buildings within 25 m" and the
coverage gap is stated in EXP-081.md, not papered over. The
covered maximum is 42 m (g-9_-4, past the Kasumigaseki fabric);
the piece's single plane is 60 m (recipe), clearing it with
18 m of margin.

Endpoint taper (EXP-077's bendTaperAt, reused): several heroes
share a station (木場 x2, 霞ヶ関 x2, 竹橋 x2), so each ribbon
tapers over its final approach to ITS station. taperM = 200 m
(these stations' own mass scale, smaller than Tokyo Station's
300 m). This script reports each hero's taper fade AT ITS BEND
APEX (arc length from the apex vertex to the route's end,
through the same smoothstep law) — the exhibit must sit
essentially outside the taper.

Run: PYTHONPATH=~/workspace/pylibs python3 scripts/build_pocket_routes.py
"""
import json, math, os, sys
sys.path.insert(0, os.path.expanduser("~/workspace/pylibs"))
from pyproj import Transformer

GATE = os.path.expanduser("~/workspace/.tmp/exp080")
CENSUS = os.path.expanduser("~/workspace/.tmp/exp032/features.json")
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "pocketRoutes.ts")
to6677 = Transformer.from_crs(4326, 6677, always_xy=True)

ANCHOR_LON, ANCHOR_LAT = 139.781, 35.684  # the EXP-080 gate's field centre
TAPER_M = 200

# group index: 0 ryogoku, 1 hamarikyu, 2 palace-south, 3 koto,
# 4 station-north throat, 5 ueno (stage.ts's pocketGroupAt order)
HEROES = [
    # (grid id, group, origin label, barrier label)
    ("g+3_+5", 0, "蔵前1丁目（両国橋西詰）", "隅田川 — 渡河は両国橋そのもの"),
    ("g-4_-8", 1, "浜離宮庭園（東岸）", "浜離宮の壁と汐留川"),
    ("g-5_-8", 1, "浜離宮庭園（西岸）", "浜離宮の壁と汐留川"),
    ("g-9_-3", 2, "霞が関2丁目（桜田門の南）", "皇居の敷地と濠の南縁"),
    ("g-8_-3", 2, "霞が関1丁目", "皇居の敷地と濠の南縁"),
    ("g-9_-4", 2, "霞が関3丁目", "皇居の敷地と濠の南縁"),
    ("g+6_-6", 3, "木場1丁目", "江東の運河網"),
    ("g+6_-4", 3, "富岡2丁目", "江東の運河網"),
    ("g+6_-8", 3, "塩浜1丁目", "江東の運河網"),
    ("g-6_+1", 4, "大手町北（千代田）", "JR線路マッス＋日本橋川"),
    ("g-7_+1", 4, "竹橋の南（千代田）", "JR線路マッス＋日本橋川"),
    ("g-1_+10", 5, "上野7丁目", "駅舎と線路ヤードそのもの"),
]

rows = {r["id"]: r for r in json.load(open(f"{GATE}/rows.json"))}
emblems = {e["id"]: e for e in json.load(open(f"{GATE}/analysis.json"))["emblems"]}
origins = {p["id"]: p for p in json.load(open(f"{GATE}/origins.json"))["points"]}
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
    """Keep every real vertex (the bend's shape is the exhibit);
    only subdivide segments longer than max_gap (EXP-072/077)."""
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

def smoothstep(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)

def taper_fade(dist_from_end):
    return 0.3 + 0.7 * smoothstep(dist_from_end / TAPER_M)

ax0, ay0 = to6677.transform(ANCHOR_LON, ANCHOR_LAT)
print(f"anchor (EXP-080 field centre): {ANCHOR_LON}, {ANCHOR_LAT}")

routes = []
global_corr_max = 0.0
for gid, group, origin, barrier in HEROES:
    raw = json.load(open(f"{GATE}/raw/{gid}.json"))
    geom = raw["geometry"]
    pts = [to6677.transform(lon, lat) for lon, lat in geom]
    plen = sum(math.hypot(pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1]) for i in range(1, len(pts)))
    assert abs(plen - raw["metres"]) <= 6, f"{gid}: geometry length {plen:.0f} vs API metres {raw['metres']}"
    # The endpoint is the route's own station: the geometry's
    # last vertex must sit within the router's destination snap
    # of the requested station point (origins.json).
    o = origins[gid]
    st_x, st_y = to6677.transform(o["station_lon"], o["station_lat"])
    end_gap = math.hypot(pts[-1][0] - st_x, pts[-1][1] - st_y)
    dest_snap = raw["legs"][0]["snapped"][1]
    assert end_gap <= dest_snap + 2, f"{gid}: geometry end {end_gap:.1f} m from the station point vs dest snap {dest_snap:.1f}"
    (sx, sy), (ex, ey) = pts[0], pts[-1]
    devs = [seg_dist(px, py, sx, sy, ex, ey) for px, py in pts]
    dev_drawn = max(devs)
    apex_i = devs.index(dev_drawn)
    # Arc length from the apex vertex to the route's end — the
    # taper must leave the bend (the exhibit) essentially full.
    apex_arc_from_end = sum(math.hypot(pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1])
                            for i in range(apex_i + 1, len(pts)))
    apex_fade = taper_fade(apex_arc_from_end)
    dev_gate = emblems[gid]["max_dev_m"] if gid in emblems else None
    # Corridor heights within 25 m of the polyline (census —
    # coverage-limited, see the header note).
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
        "station": r["station"], "stationLng": o["station_lon"], "stationLat": o["station_lat"],
        "straightM": round(r["straight_m"]), "walkM": round(r["walk_m"]),
        "excessM": round(r["walk_m"] - r["straight_m"]), "index": round(r["index"], 3),
        "devGateM": dev_gate, "devDrawnM": round(dev_drawn),
        "snapM": round(r["snap_m"]), "endSnapM": round(dest_snap),
        "corrMaxM": corr_max, "apexFade": round(apex_fade, 3),
        "pts": enu, "count": len(rs),
    })
    print(f"{gid} g{group} {origin} -> {r['station']}: straight {round(r['straight_m'])} walk {round(r['walk_m'])} "
          f"excess {round(r['walk_m']-r['straight_m'])} idx {r['index']:.3f} devGate {dev_gate} devDrawn {round(dev_drawn)} "
          f"snap {round(r['snap_m'])}m endSnap {round(dest_snap)}m corr25max {corr_max} apexFade {apex_fade:.3f} n {len(rs)}")
total_walk = sum(r["walkM"] for r in routes)
print(f"routes {len(routes)}, total walk {total_walk} m, covered corridor max {global_corr_max} m")

def fmt_pts(pts):
    lines = []
    for i in range(0, len(pts), 16):
        lines.append("    " + ", ".join(f"{v:.2f}" for v in pts[i:i + 16]) + ",")
    return "\n".join(lines)

route_blocks = []
for r in routes:
    route_blocks.append(f"""  {{ id: "{r['id']}", group: {r['group']}, origin: "{r['origin']}", barrier: "{r['barrier']}",
    station: "{r['station']}", stationLng: {r['stationLng']}, stationLat: {r['stationLat']},
    straightM: {r['straightM']}, walkM: {r['walkM']}, excessM: {r['excessM']}, index: {r['index']},
    devGateM: {r['devGateM'] if r['devGateM'] is not None else 'null'}, devDrawnM: {r['devDrawnM']}, snapM: {r['snapM']}, endSnapM: {r['endSnapM']}, corrMaxM: {r['corrMaxM']}, apexFade: {r['apexFade']}, count: {r['count']},
    pts: [
{fmt_pts(r['pts'])}
    ] }},""")

src = f"""// GENERATED by scripts/build_pocket_routes.py — do not edit by hand.
// EXP-081 『見えるのに、届かない』: the 12 hero pocket routes —
// real Whereabouts /v1/jp-route walk geometries (fetched by the
// EXP-080 gate, 2026-12-04, 306/306 success; raw responses
// cached in ~/workspace/.tmp/exp080/raw/), selected from the
// gate's measured emblems and named zones. Each route runs from
// a severed point to ITS OWN nearest station — the formal
// difference from EXP-077's single-station fan. Routes are
// OpenStreetMap data via Re:Earth Whereabouts — (c)
// OpenStreetMap contributors, ODbL 1.0.
//
// Frame: local ENU metre offsets from the anchor — the EXP-080
// gate's field centre (139.781, 35.684). There is NO shared
// endpoint: each route's last vertex is its own station (the
// geometry end, within endSnapM of the requested station point
// — asserted by the build script). Vertices are the raw
// geometry's own, with segments over 25 m subdivided in
// EPSG:6677 (a uniform resample cuts corners on jagged street
// geometry — the EXP-072/077 discipline).
// straightM / walkM / excessM / index are the GATE's figures
// (grid origin -> its nearest station, docs/experiments/
// EXP-080.md); devGateM is the gate's max lateral deviation on
// that chord (null where the gate's emblem table did not list
// the route), devDrawnM the same measure on the DRAWN chord
// (the route's own snapped start -> its station) — the two
// differ by the snap (snapM). corrMaxM is the exp032-census
// corridor maximum within 25 m of the polyline (0 = no census
// buildings there — the census covers the Chiyoda/Chuo tileset
// wards; the Koto / Ryogoku-east / Ueno routes run outside it
// AND outside the stage's tileset wards, see EXP-081.md).
// apexFade is EXP-077's bendTaperAt fade at the route's bend
// apex under this piece's taperM (200 m) — the exhibit sits
// essentially outside the taper. The ghost each route pairs
// with is derived by the desc from the route's endpoints,
// never baked.

export interface PocketRouteMeta {{
  /** Anchor (the EXP-080 field centre): lon / lat. */
  anchorLng: number;
  anchorLat: number;
  /** Hero route count. */
  routeCount: number;
  /** Sum of the heroes' real walk lengths, metres. */
  totalWalkM: number;
  /** Max building height within 25 m of any hero polyline
   *  WHERE THE CENSUS COVERS (exp032) — the ribbon height's
   *  evidence (see the coverage note above). */
  corridorMaxM: number;
}}

export const POCKET_META: PocketRouteMeta = {{
  anchorLng: {ANCHOR_LON},
  anchorLat: {ANCHOR_LAT},
  routeCount: {len(routes)},
  totalWalkM: {total_walk},
  corridorMaxM: {global_corr_max},
}};

export interface PocketRoute {{
  id: string;
  /** 0 = Ryogoku bridge (Sumida), 1 = Hamarikyu wall, 2 = palace
   *  south edge, 3 = Koto canals, 4 = station-north rail throat,
   *  5 = Ueno station mass. */
  group: number;
  origin: string;
  barrier: string;
  /** This route's own nearest station (its endpoint). */
  station: string;
  stationLng: number;
  stationLat: number;
  straightM: number;
  walkM: number;
  excessM: number;
  index: number;
  devGateM: number | null;
  devDrawnM: number;
  snapM: number;
  endSnapM: number;
  corrMaxM: number;
  apexFade: number;
  count: number;
  /** Flat ENU pairs [east, north] from the anchor; the last
   *  vertex is this route's station endpoint. */
  pts: number[];
}}

export const POCKET_ROUTES: PocketRoute[] = [
{chr(10).join(route_blocks)}
];
"""
with open(OUT, "w") as f:
    f.write(src)
print("wrote", OUT)
