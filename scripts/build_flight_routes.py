#!/usr/bin/env python3
"""EXP-085 『時速300km』 — bake the flight routes.

Source: the EXP-085 gate's cache (~/workspace/.tmp/exp085/raw/) —
Whereabouts /v1/jp-route WALK responses fetched 2026-12-06 from
Tokyo Station to the seven gate candidates (7/7 found in both
modes; the gate record, docs/experiments/EXP-085.md, is the
authority for the mode choice and the figures). This bake takes
the four spike destinations — 東京タワー / 上野駅 / 東京スカイ
ツリー / 東京都庁 (four compass points, four durations, the
Tocho route ending inside the Shinjuku tileset ward).

Geometry: each route's real walk polyline, projected to
EPSG:6677, stored as ENU metre offsets from the anchor — Tokyo
Station (every geometry STARTS at exactly (139.767049,
35.681126), asserted below, so every route's first vertex is
(0, 0)). Vertices are the raw geometry's own, with segments
over 25 m subdivided (the EXP-072/077 discipline — a uniform
resample cuts corners on street geometry).

Corridor heights (the ribbon heights' evidence): the lab's
censuses (exp032 Chiyoda+Chuo + exp045 Shinjuku, centroid +
measured height) — max building height within 25 m of each
polyline (the EXP-072 spike's method), asserted against the
gate's measured values. Each route's ribbon flies at
max(60, corridor25 + 15 rounded up to 5 m): the flight plane
clears its own corridor; per-route heights (unlike EXP-077's
single portrait plane) because each route is its own flight.

Run: PYTHONPATH=~/workspace/pylibs python3 scripts/build_flight_routes.py
"""
import json, math, os, sys
sys.path.insert(0, os.path.expanduser("~/workspace/pylibs"))
from pyproj import Transformer

GATE = os.path.expanduser("~/.tmp/exp085") if os.path.exists(os.path.expanduser("~/.tmp/exp085")) else os.path.expanduser("~/workspace/.tmp/exp085")
CENSUSES = [os.path.expanduser("~/workspace/.tmp/exp032/features.json"),
            os.path.expanduser("~/workspace/.tmp/exp045/features.json")]
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "flightRoutes.ts")
to6677 = Transformer.from_crs(4326, 6677, always_xy=True)

ANCHOR = (139.767049, 35.681126)  # Tokyo Station

# bake order = menu order (short -> long). corridor25 = the gate's
# measured max building height within 25 m of the walk polyline.
ROUTES = [
    ("tokyo-tower", "東京タワー", 43.4),
    ("ueno", "上野駅", 78.2),
    ("skytree", "東京スカイツリー", 167.2),
    ("tocho", "東京都庁", 226.0),
]

buildings = []
for path in CENSUSES:
    for b in json.load(open(path)):
        if b.get("h"):
            x, y = to6677.transform(b["x"], b["y"])
            buildings.append((x, y, b["h"]))
print(f"census buildings with height: {len(buildings)}")

def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy
    t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L2))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))

def subdivide(pts, max_gap=25.0):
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

ax0, ay0 = to6677.transform(*ANCHOR)
routes = []
for key, name, corr_gate in ROUTES:
    raw = json.load(open(f"{GATE}/raw/{key}-walk.json"))
    geom = raw["geometry"]
    assert (geom[0][0], geom[0][1]) == ANCHOR, f"{key}: geometry starts at {geom[0]}, not the anchor"
    pts = [to6677.transform(lon, lat) for lon, lat in geom]
    plen = sum(math.hypot(pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1]) for i in range(1, len(pts)))
    assert abs(plen - raw["metres"]) <= 20, f"{key}: geometry length {plen:.0f} vs API metres {raw['metres']}"
    # corridor: max census height within 25 m of the polyline
    segs = [(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    corr = 0.0
    for bx, by, bh in buildings:
        if bh <= corr:
            continue
        if min(seg_dist(bx, by, a[0], a[1], b[0], b[1]) for a, b in segs) <= 25.0:
            corr = bh
    assert abs(corr - corr_gate) <= 1.0, f"{key}: corridor25 {corr} vs gate {corr_gate}"
    ribbon = max(60, 5 * math.ceil((corr + 15) / 5))
    sub = subdivide(pts)
    enu = [(round(x - ax0, 1), round(y - ay0, 1)) for x, y in sub]
    assert enu[0] == (0.0, 0.0), f"{key}: first ENU vertex {enu[0]}"
    blen = sum(math.hypot(enu[i][0] - enu[i-1][0], enu[i][1] - enu[i-1][1]) for i in range(1, len(enu)))
    assert abs(blen - plen) <= 20, f"{key}: baked length {blen:.0f} vs geometry {plen:.0f}"
    routes.append({
        "id": key, "name": name, "destLng": geom[-1][0], "destLat": geom[-1][1],
        "lengthM": round(blen), "apiM": raw["metres"], "corridor25M": corr,
        "ribbonM": ribbon, "pts": enu,
    })
    print(f"{key}: verts={len(enu)} length={blen:.0f} api={raw['metres']} corridor25={corr} ribbon={ribbon}")

def fmt_pts(pts):
    return ", ".join(f"{e},{n}" for e, n in pts)

body = []
for r in routes:
    body.append(f"""  {{
    id: "{r['id']}",
    name: "{r['name']}",
    destLng: {r['destLng']},
    destLat: {r['destLat']},
    lengthM: {r['lengthM']},
    apiM: {r['apiM']},
    corridor25M: {r['corridor25M']},
    ribbonM: {r['ribbonM']},
    pts: [{fmt_pts(r['pts'])}],
  }}""")

ts = f"""// GENERATED by scripts/build_flight_routes.py — do not edit by hand.
// EXP-085 『時速300km』: the four spike flight routes — real
// Whereabouts /v1/jp-route WALK geometries (fetched by the
// EXP-085 gate, 2026-12-06, 7/7 candidates found in both modes;
// raw responses cached in ~/workspace/.tmp/exp085/raw/), baked
// from Tokyo Station to 東京タワー / 上野駅 / 東京スカイツリー /
// 東京都庁. Routes are OpenStreetMap data via Re:Earth
// Whereabouts — (c) OpenStreetMap contributors, ODbL 1.0.
//
// Frame: local ENU metre offsets from the anchor — Tokyo
// Station (every geometry starts at exactly (139.767049,
// 35.681126), asserted by the build script), so every route's
// first vertex is (0, 0). Vertices are the raw geometry's own,
// with segments over 25 m subdivided in EPSG:6677 before
// offsetting (a uniform resample cuts corners on street
// geometry — the EXP-077 discipline).
// lengthM is the baked polyline length (EPSG:6677); apiM is
// the API's own metres (the two agree within 20 m, asserted).
// corridor25M is the max census building height within 25 m
// of the polyline (exp032 + exp045 censuses, the EXP-072
// method); ribbonM is the route's flight plane =
// max(60, corridor25 + 15 rounded up to 5 m), asserted against
// the gate's measured corridor values.

export interface FlightMeta {{
  /** Anchor (Tokyo Station, every route's start): lon / lat. */
  anchorLng: number;
  anchorLat: number;
  /** Baked route count. */
  routeCount: number;
}}

export const FLIGHT_META: FlightMeta = {{
  anchorLng: {ANCHOR[0]},
  anchorLat: {ANCHOR[1]},
  routeCount: {len(routes)},
}};

export interface FlightRoute {{
  id: string;
  /** Destination name (the menu / caption label). */
  name: string;
  /** The route's snapped destination endpoint, lon / lat. */
  destLng: number;
  destLat: number;
  /** Baked polyline length, metres (EPSG:6677). */
  lengthM: number;
  /** The API's own route metres. */
  apiM: number;
  /** Max census building height within 25 m of the polyline. */
  corridor25M: number;
  /** This route's flight plane, metres above the anchor plane. */
  ribbonM: number;
  /** Flat ENU metre pairs from the anchor: [e0, n0, e1, n1, ...]. */
  pts: number[];
}}

export const FLIGHT_ROUTES: FlightRoute[] = [
{",\n".join(body)}
];
"""
with open(OUT, "w") as f:
    f.write(ts)
print(f"wrote {OUT} ({len(ts)} bytes)")
