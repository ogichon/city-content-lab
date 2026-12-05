#!/usr/bin/env python3
"""EXP-086 『車は2倍走らされる』 — bake the distance-race pairs.

Source: the EXP-086 gate's cache (~/workspace/.tmp/exp086/raw/) —
Whereabouts /v1/jp-route responses fetched 2026-12-06 for nine
candidate pairs (36 calls, all found). The gate REJECTED the
piece as a time race (the router's car seconds are free-flow —
the walk never wins on time) and the owner approved the
re-specified form (2026-12-06): a DISTANCE race. Both markers
travel their own route at the SAME ground speed; the pedestrian
arrives while the car is still en route. The claim is purely
the measured route-distance difference (docs/experiments/
EXP-086.md is the authority for the figures).

This bake takes the gate's three staged pairs, each in the
gate's representative direction (the car-favourable direction,
so the shown ratios are the conservative ones):
  品川 港南口 -> 高輪口 (fwd): walk 1,216 m / drive 2,520 m = 2.07x
  池袋 西口 -> 東口   (rev): walk   552 m / drive   873 m = 1.58x
  新宿 西口 -> 東口   (rev): walk   679 m / drive   961 m = 1.42x

Geometry: each route's real polyline, projected to EPSG:6677,
stored as ENU metre offsets from ONE anchor — the bbox centre
of all six routes (the EXP-081 single-anchor discipline: the
pairs sit in different parts of the city, so no shared endpoint
exists). Vertices are the raw geometry's own, with segments
over 25 m subdivided. Each mode's geometry keeps its own
snapped endpoints (the router snapped walk and drive to their
own networks; the two starts of a pair differ by at most ~59 m
and the two goals by at most ~164 m — both at 品川, where the
car can only stop on the road it can reach — and the bake
asserts a 200 m bound and records the gaps rather than editing
the geometry into a false common start).

Corridor heights (the ribbon planes' evidence): the lab's
censuses (exp032 Chiyoda+Chuo + exp045 Shinjuku, centroid +
measured height) — max building height within 25 m of either
polyline of the pair. Only the Shinjuku pair is inside a census
ward (45.8 m, asserted against a fresh computation); Shinagawa
and Ikebukuro have NO census coverage (zero census buildings
within 25 m, asserted), so their planes are a flat
schematisation with no corridor evidence — recorded as such in
EXP-086.md. Plane rule: covered pair = max(45, corridor + 10
rounded up to 5 m); uncovered pair = 50 m flat.

Camera framing per pair （仮決め）: the union bbox centre of the
pair's two polylines, heading 0 (north-up — the comparison is a
map read), pitch -48, distance = clamp(1.5 x bbox diagonal +
300, 1100, 4200).

Run: PYTHONPATH=~/workspace/pylibs python3 scripts/build_race_routes.py
"""
import json, math, os, sys
sys.path.insert(0, os.path.expanduser("~/workspace/pylibs"))
from pyproj import Transformer

GATE = os.path.expanduser("~/.tmp/exp086") if os.path.exists(os.path.expanduser("~/.tmp/exp086")) else os.path.expanduser("~/workspace/.tmp/exp086")
CENSUSES = [os.path.expanduser("~/workspace/.tmp/exp032/features.json"),
            os.path.expanduser("~/workspace/.tmp/exp045/features.json")]
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "raceRoutes.ts")
to6677 = Transformer.from_crs(4326, 6677, always_xy=True)
to4326 = Transformer.from_crs(6677, 4326, always_xy=True)

# id, name, start, goal, direction in the gate cache, the car's
# detour cause (gate doc), gate walk/drive metres, gate corridor
# (None = no census coverage).
PAIRS = [
    ("shinagawa", "品川", "港南口", "高輪口", "fwd",
     "JR・京急の線路を渡れる場所が少なく、車は旧海岸通りを南へ回って横断し、柘榴坂を登って戻る", 1216, 2520, None),
    ("ikebukuro", "池袋", "西口", "東口", "rev",
     "車は明治通りを北と南へ回って駅マッスを避ける", 552, 873, None),
    ("shinjuku", "新宿", "西口", "東口", "rev",
     "車は南へ下りて甲州街道のガードを潜り、徒歩だけが東西自由通路を抜ける", 679, 961, 45.8),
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

def load(pair_id, direction, mode):
    raw = json.load(open(f"{GATE}/raw/{pair_id}_{direction}_{mode}.json"))
    assert raw["found"], f"{pair_id} {mode}: not found"
    pts = [to6677.transform(lon, lat) for lon, lat in raw["geometry"]]
    plen = sum(math.hypot(pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1]) for i in range(1, len(pts)))
    assert abs(plen - raw["metres"]) <= 20, f"{pair_id} {mode}: geometry length {plen:.0f} vs API metres {raw['metres']}"
    return raw, pts, plen

# First pass: load everything, find the shared anchor (the bbox
# centre of all six polylines).
loaded = []
allx, ally = [], []
for pid, name, start, goal, direction, cause, gate_walk, gate_drive, gate_corr in PAIRS:
    wraw, wpts, wlen = load(pid, direction, "walk")
    draw_, dpts, dlen = load(pid, direction, "drive")
    assert wraw["metres"] == gate_walk, f"{pid}: walk API metres {wraw['metres']} vs gate {gate_walk}"
    assert draw_["metres"] == gate_drive, f"{pid}: drive API metres {draw_['metres']} vs gate {gate_drive}"
    # The two modes keep their own snapped endpoints; the starts
    # (and goals) of a pair must still be the same place.
    start_gap = math.hypot(wpts[0][0] - dpts[0][0], wpts[0][1] - dpts[0][1])
    goal_gap = math.hypot(wpts[-1][0] - dpts[-1][0], wpts[-1][1] - dpts[-1][1])
    assert start_gap <= 200 and goal_gap <= 200, f"{pid}: endpoint gaps start {start_gap:.0f} m / goal {goal_gap:.0f} m"
    for pts in (wpts, dpts):
        allx += [p[0] for p in pts]
        ally += [p[1] for p in pts]
    loaded.append((pid, name, start, goal, cause, gate_walk, gate_drive, gate_corr,
                   wraw, wpts, wlen, draw_, dpts, dlen, start_gap, goal_gap))
    print(f"{pid}: walk {wlen:.0f} (api {gate_walk}) / drive {dlen:.0f} (api {gate_drive}), endpoint gaps {start_gap:.0f}/{goal_gap:.0f} m")

ax0, ay0 = (min(allx) + max(allx)) / 2, (min(ally) + max(ally)) / 2
anchor_lng, anchor_lat = to4326.transform(ax0, ay0)
anchor_lng, anchor_lat = round(anchor_lng, 6), round(anchor_lat, 6)
# Re-derive the anchor's projected point from the rounded
# lon/lat so the baked offsets and RACE_META agree exactly.
ax0, ay0 = to6677.transform(anchor_lng, anchor_lat)
print(f"anchor (bbox centre of all six routes): {anchor_lng}, {anchor_lat}")

pairs = []
for pid, name, start, goal, cause, gate_walk, gate_drive, gate_corr, wraw, wpts, wlen, draw_, dpts, dlen, start_gap, goal_gap in loaded:
    # corridor: max census height within 25 m of either polyline
    segs = []
    for pts in (wpts, dpts):
        segs += [(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    corr = 0.0
    near = 0
    for bx, by, bh in buildings:
        if min(seg_dist(bx, by, a[0], a[1], b[0], b[1]) for a, b in segs) <= 25.0:
            near += 1
            corr = max(corr, bh)
    if gate_corr is None:
        assert near == 0, f"{pid}: expected no census coverage, found {near} buildings within 25 m"
        corridor = None
        plane = 50
    else:
        assert abs(corr - gate_corr) <= 1.0, f"{pid}: corridor25 {corr} vs gate {gate_corr}"
        corridor = corr
        plane = max(45, 5 * math.ceil((corr + 10) / 5))
    # camera framing: union bbox centre of the pair's polylines
    xs = [p[0] for p in wpts + dpts]
    ys = [p[1] for p in wpts + dpts]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    diag = math.hypot(max(xs) - min(xs), max(ys) - min(ys))
    cam_dist = int(round(max(1100, min(4200, diag * 1.5 + 300))))
    cam_lng, cam_lat = to4326.transform(cx, cy)
    def bake(pts):
        sub = subdivide(pts)
        enu = [(round(x - ax0, 1), round(y - ay0, 1)) for x, y in sub]
        blen = sum(math.hypot(enu[i][0] - enu[i-1][0], enu[i][1] - enu[i-1][1]) for i in range(1, len(enu)))
        return enu, blen
    wenu, wblen = bake(wpts)
    denu, dblen = bake(dpts)
    assert abs(wblen - wlen) <= 20 and abs(dblen - dlen) <= 20, f"{pid}: baked lengths drifted"
    pairs.append({
        "id": pid, "name": name, "startName": start, "goalName": goal, "cause": cause,
        "walkApiM": gate_walk, "driveApiM": gate_drive,
        "ratio": round(gate_drive / gate_walk, 2),
        "walkLengthM": round(wblen), "driveLengthM": round(dblen),
        "startGapM": round(start_gap), "goalGapM": round(goal_gap),
        "corridor25M": corridor, "planeM": plane,
        "camLng": round(cam_lng, 6), "camLat": round(cam_lat, 6), "camDistanceM": cam_dist,
        "walkPts": wenu, "drivePts": denu,
    })
    print(f"{pid}: corridor={corridor} plane={plane} cam=({cam_lng:.6f},{cam_lat:.6f}) d={cam_dist} baked walk={wblen:.0f} drive={dblen:.0f}")

def fmt_pts(pts):
    return ", ".join(f"{e},{n}" for e, n in pts)

body = []
for p in pairs:
    corr = "null" if p["corridor25M"] is None else f"{p['corridor25M']}"
    body.append(f"""  {{
    id: "{p['id']}",
    name: "{p['name']}",
    startName: "{p['startName']}",
    goalName: "{p['goalName']}",
    cause: "{p['cause']}",
    walkApiM: {p['walkApiM']},
    driveApiM: {p['driveApiM']},
    ratio: {p['ratio']},
    walkLengthM: {p['walkLengthM']},
    driveLengthM: {p['driveLengthM']},
    startGapM: {p['startGapM']},
    goalGapM: {p['goalGapM']},
    corridor25M: {corr},
    planeM: {p['planeM']},
    camLng: {p['camLng']},
    camLat: {p['camLat']},
    camDistanceM: {p['camDistanceM']},
    camHeadingDeg: 0,
    camPitchDeg: 48,
    walkPts: [{fmt_pts(p['walkPts'])}],
    drivePts: [{fmt_pts(p['drivePts'])}],
  }}""")

ts = f"""// GENERATED by scripts/build_race_routes.py — do not edit by hand.
// EXP-086 『車は2倍走らされる』: the three distance-race pairs —
// real Whereabouts /v1/jp-route geometries (fetched by the
// EXP-086 gate, 2026-12-06; raw responses cached in
// ~/workspace/.tmp/exp086/raw/), each pair in the gate's
// representative (car-favourable) direction:
//   品川 港南口 -> 高輪口: walk 1,216 m / drive 2,520 m = 2.07x
//   池袋 西口 -> 東口:     walk   552 m / drive   873 m = 1.58x
//   新宿 西口 -> 東口:     walk   679 m / drive   961 m = 1.42x
// Walk routes are OpenStreetMap data and drive routes are
// Overture Maps + OpenStreetMap data, both via Re:Earth
// Whereabouts — ODbL 1.0 (see the attribution in the header of
// scripts/build_race_routes.py and the stage caption).
//
// Frame: local ENU metre offsets from ONE anchor — the bbox
// centre of all six routes (the EXP-081 single-anchor
// discipline; the pairs share no endpoint). Vertices are the
// raw geometry's own, with segments over 25 m subdivided in
// EPSG:6677. Each mode keeps its own snapped endpoints (the
// router snapped each mode to its own network; startGapM /
// goalGapM record the pair's two starts / goals' separation —
// at most 59 m / 164 m, both at 品川 — and the build script
// asserts a 200 m bound instead of editing a false common
// start).
// walkApiM / driveApiM are the API's own metres (the gate's
// figures — the captions use these); walkLengthM /
// driveLengthM are the baked polyline lengths (EPSG:6677),
// agreeing within 20 m (asserted). corridor25M is the max
// census building height within 25 m of either polyline
// (exp032 + exp045 censuses) — null where the censuses do not
// cover the pair （品川・池袋）: their planeM is then a flat
// 50 m schematisation with no corridor evidence, recorded in
// EXP-086.md. The covered pair's plane is max(45, corridor +
// 10 rounded up to 5 m). cam* is the pair's framing （仮決め）:
// the union bbox centre, north-up, pitch -48, distance =
// clamp(1.5 x bbox diagonal + 300, 1100, 4200).

export interface RaceMeta {{
  /** Anchor (bbox centre of all six routes): lon / lat. */
  anchorLng: number;
  anchorLat: number;
  /** Baked pair count. */
  pairCount: number;
}}

export const RACE_META: RaceMeta = {{
  anchorLng: {anchor_lng},
  anchorLat: {anchor_lat},
  pairCount: {len(pairs)},
}};

export interface RacePair {{
  id: string;
  /** Station name (the menu / caption label). */
  name: string;
  /** The staged direction's start / goal place names. */
  startName: string;
  goalName: string;
  /** Why the car detours (the gate's named cause). */
  cause: string;
  /** The API's own route metres (the gate's figures). */
  walkApiM: number;
  driveApiM: number;
  /** driveApiM / walkApiM, 2 dp (the gate's ratio). */
  ratio: number;
  /** Baked polyline lengths, metres (EPSG:6677). */
  walkLengthM: number;
  driveLengthM: number;
  /** Separation of the two modes' own snapped start / goal
   *  points, metres (each mode ends where its network ends). */
  startGapM: number;
  goalGapM: number;
  /** Max census height within 25 m of either polyline, or
   *  null where the censuses do not cover the pair. */
  corridor25M: number | null;
  /** This pair's ribbon plane, metres above the anchor plane. */
  planeM: number;
  /** The pair's camera framing: target lon / lat, distance,
   *  heading, pitch (degrees, pitch stored positive-down). */
  camLng: number;
  camLat: number;
  camDistanceM: number;
  camHeadingDeg: number;
  camPitchDeg: number;
  /** Flat ENU metre pairs from the anchor. */
  walkPts: number[];
  drivePts: number[];
}}

export const RACE_PAIRS: RacePair[] = [
{",\n".join(body)}
];
"""
with open(OUT, "w") as f:
    f.write(ts)
print(f"wrote {OUT} ({len(ts)} bytes)")
