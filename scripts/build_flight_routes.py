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

Ribbon heights (session 2 — the owner's CHECK 1 found the
session-1 flat planes floating 43–210 m (median) above the
local fabric; the bake diagnosis is in EXP-085.md): each
vertex's height comes from a DRAPE profile over the lab's
censuses (exp032 Chiyoda+Chuo + exp045 Shinjuku, centroid +
measured height):
  obstacle(s) = max census height whose centroid lies within
    25 m of the polyline point at arc s (5 m grid; 0 where no
    census building is near — outside the census wards the
    stage draws no PLATEAU fabric, so the street is the
    photo basemap and the obstacle is the ground itself);
  required(s) = max(15, obstacle(s) + 12);
  profile = the least 0.10-Lipschitz majorant of required
    (the profile never climbs or dives steeper than 10 m per
    100 m, so it cannot jitter, and it is >= required at
    every grid point by construction).
Collision rule (asserted below): at every baked vertex the
profile clears every census building within 25 m of that
vertex by >= 12 m (less a 0.75 m grid/rounding tolerance),
and the corridor maxima (max building within 25 m of the
polyline, the EXP-072 spike's method) still reproduce the
gate's measured values.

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

# census lookup: grid index over the projected buildings
CELL = 100.0
bgrid = {}
for i, (bx, by, bh) in enumerate(buildings):
    bgrid.setdefault((int(bx // CELL), int(by // CELL)), []).append(i)

def max_h_within(x, y, r):
    best = 0.0
    cx, cy = int(x // CELL), int(y // CELL)
    span = int(r // CELL) + 1
    for gx in range(cx - span, cx + span + 1):
        for gy in range(cy - span, cy + span + 1):
            for i in bgrid.get((gx, gy), ()):
                bx, by, bh = buildings[i]
                if bh > best and (bx - x) ** 2 + (by - y) ** 2 <= r * r:
                    best = bh
    return best

DRAPE_MARGIN = 12.0   # clearance above the local obstacle, m
DRAPE_FLOOR = 15.0    # lowest ribbon height (over open ground), m
DRAPE_SLOPE = 0.10    # max profile grade: 10 m per 100 m
DRAPE_GRID = 5.0      # obstacle sampling step along the arc, m
DRAPE_RADIUS = 25.0   # obstacle disc around the centreline, m

def drape_profile(pts):
    """Per-vertex ribbon heights for the projected polyline pts:
    the least DRAPE_SLOPE-Lipschitz majorant of
    max(DRAPE_FLOOR, obstacle + DRAPE_MARGIN), sampled on a
    DRAPE_GRID arc grid and evaluated at each vertex's arc."""
    cum = [0.0]
    for i in range(1, len(pts)):
        cum.append(cum[-1] + math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    total = cum[-1]
    ns = int(total // DRAPE_GRID)
    req = []
    j = 0
    for k in range(ns + 1):
        s = k * DRAPE_GRID
        while j < len(pts) - 2 and cum[j + 1] < s:
            j += 1
        seg = cum[j + 1] - cum[j]
        f = 0.0 if seg == 0 else (s - cum[j]) / seg
        x = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f
        y = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f
        req.append(max(DRAPE_FLOOR, max_h_within(x, y, DRAPE_RADIUS) + DRAPE_MARGIN))
    env = req[:]
    for i in range(1, len(env)):
        env[i] = max(env[i], env[i - 1] - DRAPE_SLOPE * DRAPE_GRID)
    for i in range(len(env) - 2, -1, -1):
        env[i] = max(env[i], env[i + 1] - DRAPE_SLOPE * DRAPE_GRID)

    def at(s):
        if s <= 0:
            return env[0]
        if s >= ns * DRAPE_GRID:
            return env[-1]
        k = int(s // DRAPE_GRID)
        f = (s - k * DRAPE_GRID) / DRAPE_GRID
        return env[k] + (env[k + 1] - env[k]) * f

    return [at(s) for s in cum], cum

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
    sub = subdivide(pts)
    hs_raw, _ = drape_profile(sub)
    hs = [round(h, 1) for h in hs_raw]
    # the collision rule, asserted per vertex: the profile
    # clears every census building within 25 m of the vertex
    # by >= DRAPE_MARGIN (0.75 m of grid/rounding tolerance),
    # and adjacent heights respect the slope limit.
    for i, (vx, vy) in enumerate(sub):
        obs = max_h_within(vx, vy, DRAPE_RADIUS)
        assert hs[i] >= obs + DRAPE_MARGIN - 0.75, \
            f"{key}: vertex {i} height {hs[i]} clears local obstacle {obs} by < {DRAPE_MARGIN} m"
        if i > 0:
            seg = math.hypot(sub[i][0] - sub[i - 1][0], sub[i][1] - sub[i - 1][1])
            assert abs(hs[i] - hs[i - 1]) <= DRAPE_SLOPE * seg + 0.25, \
                f"{key}: profile slope at vertex {i} exceeds {DRAPE_SLOPE}"
    enu = [(round(x - ax0, 1), round(y - ay0, 1)) for x, y in sub]
    assert enu[0] == (0.0, 0.0), f"{key}: first ENU vertex {enu[0]}"
    blen = sum(math.hypot(enu[i][0] - enu[i-1][0], enu[i][1] - enu[i-1][1]) for i in range(1, len(enu)))
    assert abs(blen - plen) <= 20, f"{key}: baked length {blen:.0f} vs geometry {plen:.0f}"
    routes.append({
        "id": key, "name": name, "destLng": geom[-1][0], "destLat": geom[-1][1],
        "lengthM": round(blen), "apiM": raw["metres"], "corridor25M": corr,
        "profileMaxM": max(hs), "hs": hs, "pts": enu,
    })
    med = sorted(hs)[len(hs) // 2]
    print(f"{key}: verts={len(enu)} length={blen:.0f} api={raw['metres']} corridor25={corr} "
          f"profile med={med} max={max(hs)} start={hs[0]} end={hs[-1]}")

def fmt_pts(pts):
    return ", ".join(f"{e},{n}" for e, n in pts)

def fmt_hs(hs):
    return ", ".join(f"{h}" for h in hs)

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
    profileMaxM: {r['profileMaxM']},
    pts: [{fmt_pts(r['pts'])}],
    hs: [{fmt_hs(r['hs'])}],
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
// method), asserted against the gate's measured values.
// hs is the route's DRAPE profile (session 2): one ribbon
// height per vertex — the least 0.10-Lipschitz majorant of
// max(15, obstacle + 12), where obstacle(s) is the max census
// height within 25 m of the centreline at arc s (0 outside
// the census wards, where the stage draws no PLATEAU fabric).
// The build asserts every vertex clears its local obstacle
// by >= 12 m and the profile's grade never exceeds 0.10.
// profileMaxM is the profile's maximum (informational).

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
  /** The drape profile's maximum height, metres. */
  profileMaxM: number;
  /** Flat ENU metre pairs from the anchor: [e0, n0, e1, n1, ...]. */
  pts: number[];
  /** The drape profile: one ribbon height per vertex
   *  (hs.length === pts.length / 2), metres above the anchor
   *  plane. See the header for the rule and its asserts. */
  hs: number[];
}}

export const FLIGHT_ROUTES: FlightRoute[] = [
{",\n".join(body)}
];
"""
with open(OUT, "w") as f:
    f.write(ts)
print(f"wrote {OUT} ({len(ts)} bytes)")
