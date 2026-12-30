#!/usr/bin/env python3
"""EXP-088 『遠さの極地』 — bake the flagship far route.

Source: the EXP-088 gate's cache (~/workspace/.tmp/exp088/) —
the Whereabouts /v1/jp-route DRIVE response for grid point 881
(raw/881.json, fetched 2026-12-06 by the gate): Tokyo Station
-> Minamiaiki-mura Mikawa-Tachihara, Nagano. The gate record
(docs/experiments/EXP-088.md) is the authority for the figures:
drive 224,475 m / nominal 13,591 s, straight 106,492 m from
the gate's KSJ origin point, ratio 2.11. The route geometry is
Overture + OpenStreetMap data via Re:Earth Whereabouts
((c) OpenStreetMap contributors, ODbL 1.0).

Geometry: the route's real drive polyline, projected to
EPSG:6677, stored as ENU metre offsets from the anchor —
Tokyo Station (139.767049, 35.681126, the EXP-085 anchor).
The raw geometry starts ~150 m WSW of the anchor (the router's
own snapped start), so the first vertex is NOT (0, 0); the
ghost (below) runs between the geometry's own endpoints.
Segments over 400 m are subdivided (the EXP-077 discipline at
regional scale — a uniform resample cuts corners).

The GHOST is the straight line the piece sets against the
route: the WGS84 geodesic between the geometry's endpoints,
sampled with Geod.npts. Its baked length must reproduce the
gate's straight figure (asserted, tolerance below); the
climax arc — the route arc length at which the drawing head
has covered the ghost's whole length — leaves
remainingAtGhostM = lengthM - ghostM of route still to draw
(the gate's arithmetic: 224.5 - 106.5 = ~118 km).

Heights (a staging profile, not a flight claim): the stage
renders real terrain (Re:Earth Terrain) under a photo
basemap, and the mesh hangs in the anchor's tangent frame, so
a vertex at ENU distance d from the anchor needs
    required = terrain + CLEARANCE - d^2 / (2R)
to rest CLEARANCE metres over the ground: terrain is the GSI
elevation API's value sampled every <= 1,500 m of arc and
linearly interpolated (cached in the gate dir; the API is a
bake-time source only — the stage makes no runtime call),
CLEARANCE = 300 m, and -d^2/(2R) is the tangent frame's drop
below the ellipsoid (~890 m at the destination — omitting it
would bury the line's far end under the terrain it crosses).
The profile is the least 0.08-Lipschitz majorant of required
(the EXP-085 envelope method, computed on the vertex
sequence), so it never dips under required and never steps.
The same rule profiles the ghost. Asserts pin the clearance
and the grade.

PLATEAU at the destination: NONE. The full PLATEAU coverage
master (387 municipality catalogues, 2020-2025; checked
2026-12-31 by name and by bbox containment) has no Minamiaiki
or Shimonita catalogue — Nagano contributes 8 cities, Gunma
3, and neither destination point falls inside any catalogue
bbox. The arrival side is map + route, as the design's
fallback registered (EXP-088.md, session 1).

Run: PYTHONPATH=~/workspace/pylibs python3 scripts/build_far_route.py
"""
import json, math, os, sys, time, urllib.request
sys.path.insert(0, os.path.expanduser("~/workspace/pylibs"))
from pyproj import Transformer, Geod

GATE = os.path.expanduser("~/workspace/.tmp/exp088")
RAW = os.path.join(GATE, "raw", "881.json")
STATUS = os.path.join(GATE, "route_status.json")
GRID = os.path.join(GATE, "grid.json")
ELEV_CACHE = os.path.join(GATE, "elev_far.json")
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "farRoute.ts")
to6677 = Transformer.from_crs(4326, 6677, always_xy=True)
from6677 = Transformer.from_crs(6677, 4326, always_xy=True)
geod = Geod(ellps="WGS84")

ANCHOR = (139.767049, 35.681126)  # Tokyo Station (the EXP-085 anchor)
GATE_STRAIGHT_M = 106492          # gate record, from the KSJ origin
GATE_RATIO = 2.11
DEST_NAME = "長野県南佐久郡南相木村三川立原"
SUBDIV_GAP_M = 400.0
ELEV_STEP_M = 1500.0
CLEARANCE_M = 300.0
PROFILE_SLOPE = 0.08
EARTH_R_M = 6371000.0

raw = json.load(open(RAW))
status = json.load(open(STATUS))["881"]
assert raw["found"] and status["found"]
assert raw["metres"] == status["metres"] == 224475, (raw["metres"], status["metres"])
assert raw["seconds"] == status["seconds"] == 13591
# The destination name is the gate's reverse-geocoded address
# for this grid point (rev/881.json, census-derived) — assert
# the hardcoded DEST_NAME against it, and the gate ratio
# against the gate's own pair, so neither can drift silently.
rev881 = json.load(open(os.path.join(GATE, "rev", "881.json")))
assert rev881["results"][0]["address"] == DEST_NAME, rev881["results"][0]["address"]
assert abs(raw["metres"] / GATE_STRAIGHT_M - GATE_RATIO) < 0.005, raw["metres"] / GATE_STRAIGHT_M
grid881 = next(p for p in json.load(open(GRID)) if p["id"] == 881)
assert abs(grid881["straight_m"] - GATE_STRAIGHT_M) < 1.0
geom = raw["geometry"]
START = tuple(geom[0])
END = tuple(geom[-1])

# ---- elevation sampling (GSI, cached) -------------------------------
elev_cache = {}
if os.path.exists(ELEV_CACHE):
    elev_cache = json.load(open(ELEV_CACHE))

def elevation(lon, lat):
    key = f"{lon:.5f},{lat:.5f}"
    if key in elev_cache:
        return elev_cache[key]
    url = ("https://cyberjapandata2.gsi.go.jp/general/dem/scripts/"
           f"getelevation.php?lon={lon}&lat={lat}&outtype=JSON")
    for attempt in range(2):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "ccl-exp088-bake"})
            with urllib.request.urlopen(req, timeout=20) as r:
                val = json.load(r).get("elevation")
            if val is not None:
                elev_cache[key] = float(val)
                return float(val)
        except Exception as e:
            print(f"  elev retry {attempt} for {key}: {e}")
        time.sleep(0.5)
    raise RuntimeError(f"elevation unavailable for {key}")

def cum_of(pts):
    cum = [0.0]
    for i in range(1, len(pts)):
        cum.append(cum[-1] + math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    return cum

def sample_elevations(lonlat_pts, cum):
    """Terrain at arc positions every <= ELEV_STEP_M plus both
    ends, as (arc, elev) pairs covering [0, total]."""
    total = cum[-1]
    arcs = [0.0]
    while arcs[-1] + ELEV_STEP_M < total:
        arcs.append(arcs[-1] + ELEV_STEP_M)
    arcs.append(total)
    out = []
    j = 0
    for s in arcs:
        while j < len(lonlat_pts) - 2 and cum[j + 1] < s:
            j += 1
        seg = cum[j + 1] - cum[j]
        f = 0.0 if seg == 0 else (s - cum[j]) / seg
        lon = lonlat_pts[j][0] + (lonlat_pts[j + 1][0] - lonlat_pts[j][0]) * f
        lat = lonlat_pts[j][1] + (lonlat_pts[j + 1][1] - lonlat_pts[j][1]) * f
        out.append((s, elevation(lon, lat)))
        time.sleep(0.15)
    return out

def elev_at(samples, s):
    if s <= samples[0][0]:
        return samples[0][1]
    for i in range(1, len(samples)):
        if s <= samples[i][0]:
            (s0, e0), (s1, e1) = samples[i - 1], samples[i]
            return e0 + (e1 - e0) * ((s - s0) / (s1 - s0))
    return samples[-1][1]

def profile(pts6677, cum, samples, ax0, ay0):
    """Least PROFILE_SLOPE-Lipschitz majorant of
    terrain + CLEARANCE - d^2/(2R), computed on the vertex
    sequence itself (the EXP-085 envelope method): required
    is evaluated at every vertex, then the two-pass envelope
    raises it until no edge falls steeper than the grade —
    so hs >= required holds at every vertex exactly (a
    fixed-grid envelope only holds it at grid points, and
    the assert below caught a 1.2 m between-grid dip)."""
    req = []
    for i, (x, y) in enumerate(pts6677):
        d = math.hypot(x - ax0, y - ay0)
        req.append(elev_at(samples, cum[i]) + CLEARANCE_M - d * d / (2 * EARTH_R_M))
    env = req[:]
    for i in range(1, len(env)):
        env[i] = max(env[i], env[i - 1] - PROFILE_SLOPE * (cum[i] - cum[i - 1]))
    for i in range(len(env) - 2, -1, -1):
        env[i] = max(env[i], env[i + 1] - PROFILE_SLOPE * (cum[i + 1] - cum[i]))
    return env, req, env

def subdivide(pts, max_gap=SUBDIV_GAP_M):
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

# ---- the route --------------------------------------------------------
pts6677 = [to6677.transform(lon, lat) for lon, lat in geom]
plen = cum_of(pts6677)[-1]
print(f"route: raw verts={len(geom)} projected length={plen:.0f} api={raw['metres']}")
assert abs(plen - raw["metres"]) <= 800, f"projected {plen:.0f} vs API {raw['metres']}"
sub = subdivide(pts6677)
cum = cum_of(sub)
total = cum[-1]
sub_lonlat = [from6677.transform(x, y) for x, y in sub]
samples = sample_elevations(sub_lonlat, cum)
hs_raw, req_grid, _ = profile(sub, cum, samples, ax0, ay0)
hs = [round(h, 1) for h in hs_raw]
enu = [(round(x - ax0, 1), round(y - ay0, 1)) for x, y in sub]
blen = cum_of(enu)[-1]
assert abs(blen - total) < 1.0
# clearance + grade asserts, per vertex
for i, (vx, vy) in enumerate(sub):
    d = math.hypot(vx - ax0, vy - ay0)
    need = elev_at(samples, cum[i]) + CLEARANCE_M - d * d / (2 * EARTH_R_M)
    assert hs[i] >= need - 1.0, f"route vertex {i}: hs {hs[i]} < required {need:.1f} - 1"
    if i > 0:
        seg = math.hypot(sub[i][0] - sub[i - 1][0], sub[i][1] - sub[i - 1][1])
        assert abs(hs[i] - hs[i - 1]) <= PROFILE_SLOPE * seg + 0.3, f"route slope at {i}"
print(f"route baked: verts={len(enu)} length={blen:.0f} hs start={hs[0]} end={hs[-1]} max={max(hs)}")

# ---- the ghost ----------------------------------------------------------
_, _, ghost_m = geod.inv(START[0], START[1], END[0], END[1])
print(f"ghost: geodesic={ghost_m:.0f} gate straight={GATE_STRAIGHT_M}")
assert abs(ghost_m - GATE_STRAIGHT_M) <= 500, f"ghost {ghost_m:.0f} vs gate {GATE_STRAIGHT_M}"
npts = max(16, int(ghost_m // ELEV_STEP_M))
ghost_ll = [START] + geod.npts(START[0], START[1], END[0], END[1], npts) + [END]
ghost_ll = [(p[0], p[1]) for p in ghost_ll]
g6677 = [to6677.transform(lon, lat) for lon, lat in ghost_ll]
gcum = cum_of(g6677)
gsamples = sample_elevations(ghost_ll, gcum)
ghs_raw, _, _ = profile(g6677, gcum, gsamples, ax0, ay0)
ghs = [round(h, 1) for h in ghs_raw]
genu = [(round(x - ax0, 1), round(y - ay0, 1)) for x, y in g6677]
for i, (vx, vy) in enumerate(g6677):
    d = math.hypot(vx - ax0, vy - ay0)
    need = elev_at(gsamples, gcum[i]) + CLEARANCE_M - d * d / (2 * EARTH_R_M)
    assert ghs[i] >= need - 1.0, f"ghost vertex {i}: hs {ghs[i]} < required {need:.1f} - 1"
    if i > 0:
        seg = math.hypot(g6677[i][0] - g6677[i - 1][0], g6677[i][1] - g6677[i - 1][1])
        assert abs(ghs[i] - ghs[i - 1]) <= PROFILE_SLOPE * seg + 0.3, f"ghost slope at {i}"
print(f"ghost baked: verts={len(genu)} hs start={ghs[0]} end={ghs[-1]} max={max(ghs)}")

remaining = blen - ghost_m
print(f"remaining at ghost end: {remaining:.0f}")
assert 115000 <= remaining <= 121000, remaining

# ---- final framing ------------------------------------------------------
all_e = [p[0] for p in enu] + [p[0] for p in genu]
all_n = [p[1] for p in enu] + [p[1] for p in genu]
ce, cn = (min(all_e) + max(all_e)) / 2, (min(all_n) + max(all_n)) / 2
cam_lng, cam_lat = from6677.transform(ax0 + ce, ay0 + cn)
span_e, span_n = max(all_e) - min(all_e), max(all_n) - min(all_n)
print(f"finalCam centre=({cam_lng:.5f},{cam_lat:.5f}) spanE={span_e:.0f} spanN={span_n:.0f}")

json.dump(elev_cache, open(ELEV_CACHE, "w"))

def fmt(arr, per=8):
    out = []
    for i in range(0, len(arr), per):
        out.append(",".join(str(v) for v in arr[i:i + per]))
    return ", ".join(out)

flat = [v for p in enu for v in p]
gflat = [v for p in genu for v in p]
ts = f"""// GENERATED by scripts/build_far_route.py — do not edit by hand.
// EXP-088 『遠さの極地』: the flagship far route — the real
// Whereabouts /v1/jp-route DRIVE geometry from Tokyo Station
// to Minamiaiki-mura Mikawa-Tachihara, Nagano (the EXP-088
// gate's grid point 881, fetched 2026-12-06; raw response
// cached in ~/workspace/.tmp/exp088/raw/881.json), baked with
// its straight-line GHOST. Routes are Overture +
// OpenStreetMap data via Re:Earth Whereabouts —
// (c) OpenStreetMap contributors, ODbL 1.0.
//
// Frame: local ENU metre offsets from the anchor — Tokyo
// Station (139.767049, 35.681126, the EXP-085 anchor). The
// router's geometry starts at (139.765516, 35.680907), ~150 m
// WSW of the anchor, so the first vertex is not (0, 0).
// Vertices are the raw geometry's own, with segments over
// 400 m subdivided in EPSG:6677 (the EXP-077 discipline at
// regional scale).
// lengthM is the baked polyline length (EPSG:6677); apiM is
// the API's own metres (the gate's 224,475). ghostM is the
// WGS84 geodesic between the geometry's endpoints; the gate's
// straight figure (106,492 m, from its KSJ origin point) is
// pinned in FAR_META and the bake asserts the two agree
// within 500 m. remainingAtGhostM = lengthM - ghostM: when
// the drawing head has covered the ghost's whole length,
// this much route is still left (the piece's climax).
// hs / ghostHs are staging profiles, NOT flight claims: the
// least 0.08-Lipschitz majorant of terrain + 300 m clearance
// - d^2/(2R), where terrain is the GSI elevation API sampled
// every <= 1,500 m of arc (bake-time only) and d^2/(2R) is
// the tangent frame's drop below the ellipsoid. The build
// asserts, per vertex of BOTH strips, clearance >= 299 m
// over the SAMPLED-AND-INTERPOLATED terrain (not the true
// terrain between samples) and grade <= 0.08 plus a 0.3 m
// rounding allowance on short edges.
// There is NO PLATEAU dataset for the destination
// municipality (coverage master checked 2026-12-31 —
// EXP-088.md session 1): the arrival side is map + route.

export interface FarMeta {{
  /** Anchor (Tokyo Station): lon / lat. */
  anchorLng: number;
  anchorLat: number;
  /** The API's own route metres (the gate's figure). */
  apiM: number;
  /** The API's own nominal seconds (free-flow; the piece
   *  states it only as 名目 — EXP-086's lesson). */
  apiSec: number;
  /** The gate's straight-line metres (KSJ origin). */
  gateStraightM: number;
  /** The gate's ratio, drive / straight. */
  gateRatio: number;
  /** Destination name (the gate's reverse-geocoded name). */
  destName: string;
  /** The route geometry's endpoint, lon / lat. */
  destLng: number;
  destLat: number;
  /** Baked geodesic ghost length, metres. */
  ghostM: number;
  /** Route metres still undrawn when the head reaches the
   *  ghost's full length. */
  remainingAtGhostM: number;
  /** Final framing centre (bbox centre of route + ghost). */
  finalCamLng: number;
  finalCamLat: number;
  /** Bbox spans of route + ghost, metres (E / N). */
  spanEM: number;
  spanNM: number;
}}

export const FAR_META: FarMeta = {{
  anchorLng: {ANCHOR[0]},
  anchorLat: {ANCHOR[1]},
  apiM: {raw["metres"]},
  apiSec: {raw["seconds"]},
  gateStraightM: {GATE_STRAIGHT_M},
  gateRatio: {GATE_RATIO},
  destName: "{DEST_NAME}",
  destLng: {END[0]},
  destLat: {END[1]},
  ghostM: {round(ghost_m)},
  remainingAtGhostM: {round(remaining)},
  finalCamLng: {round(cam_lng, 5)},
  finalCamLat: {round(cam_lat, 5)},
  spanEM: {round(span_e)},
  spanNM: {round(span_n)},
}};

export interface FarRoute {{
  /** Baked polyline length, metres (EPSG:6677). */
  lengthM: number;
  /** Flat ENU metre pairs from the anchor. */
  pts: number[];
  /** Staging profile: one height per vertex. */
  hs: number[];
  /** The ghost's flat ENU metre pairs from the anchor. */
  ghostPts: number[];
  /** The ghost's staging profile, one height per vertex. */
  ghostHs: number[];
}}

export const FAR_ROUTE: FarRoute = {{
  lengthM: {round(blen)},
  pts: [{fmt(flat)}],
  hs: [{fmt(hs)}],
  ghostPts: [{fmt(gflat)}],
  ghostHs: [{fmt(ghs)}],
}};
"""
open(OUT, "w").write(ts)
print(f"wrote {OUT} ({len(ts)} bytes); elev cache {len(elev_cache)} entries")
