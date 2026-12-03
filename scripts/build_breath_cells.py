#!/usr/bin/env python3
"""EXP-074 『呼吸する街・勾配』 — offline baking of the MLIT/Agoop
1km-mesh human-flow census into the stage's cell module.

Input:  the EXP-071 gate's extracted data (the exact product Day 9
        used — 国土交通省「全国の人流オープンデータ」, Agoop 提供,
        G空間情報センター CKAN dataset mlit-1km-fromto):
        ~/workspace/.tmp/exp071/attribute/attribute_mesh1km_2020.csv
        ~/workspace/.tmp/exp071/13/2021/12/monthly_mdp_mesh1km.csv
        Slice: 2021-12, dayflag=1 (weekday), timezone 0 = day band,
        1 = late-night band (the dataset's native bands; values are
        monthly-average staying population per day).
Output: src/breathCells.ts — a GENERATED TypeScript module (do not
        edit by hand; re-run this script). The viewer imports it and
        BreathMeshDesc builds one square prism per mesh at runtime.

The field is EXP-071's field A: the 21 meshes whose centres lie
within 2,600 m of Tokyo Station — the gate's census field, with
both day and night rows present for all 21 (coverage 21/21, the
gate's bar (c)). Field B (the three wards' 39) was considered and
rejected in EXP-074.md: it splits into a centre cluster and a
Shinjuku cluster no single framing holds, and its three
night-dominant meshes sit outside the tokyo place's framing.

The one rule, applied exactly:
  prism height (day state)   = day population   x HEIGHT_SCALE
  prism height (night state) = night population x HEIGHT_SCALE
  with HEIGHT_SCALE = 0.002 m/person, so the field peak (Tokyo
  Station mesh, 218,623) stands 437.2 m by day and 110.6 m at
  night. The colour class is the mesh's day/night RATIO under the
  recipe's thresholds [2, 3, 4] (the classOf rule: the count of
  thresholds met-or-exceeded), and the class shades are solved
  HERE, in displayed terms: the four targets are displayed
  relative luminances [0.600, 0.408, 0.278, 0.189] (geometric,
  x0.68 per step) for classes 0..3 under the stage's display
  chain (B1's chain C: AgX, exposure = shadowpm 1.15 x the
  viewer's 1.25 = 1.4375, the ridge top-face light term
  0.75 + 0.45 x diff at pitch -40 deg). Class 0 (ratio < 2, the
  flattest) is the BRIGHTEST — the survivor pole (EXP-037):
  at night the deep centre has collapsed and the meshes that
  barely breathe carry the skyline. The solved factors are
  printed and baked into BREATH_META; the recipe carries the
  same numbers (the recipe is the single source the desc reads;
  the test pins the two copies equal).

Coordinates: local metres in the SDK's geodetic tangent frame at
the anchor (MeshConfig.geodetic, "West-Up-North": +X = West,
+Y = Up, +Z = North), x = -east, z = +north, with the viewer's
own equirectangular constants (111320 * cos(lat), 110540 — the
aggregate_volume_cells.py convention). Each mesh's drawn outline
is its true 1km-mesh square (centre +/- 1/160 deg lng, 1/240 deg
lat — the standard 3rd-mesh extents) shrunk toward its centre by
FILL = 0.96, the grout line that lets each pillar read as its own
slab (EXP-039's fill discipline, at this grain).

The gate's emblem facts are asserted, not assumed: Tokyo Station
mesh 53394611 = 218,623 -> 55,313 (ratio 3.95), Otemachi mesh
53394621 = 199,555 -> 45,839 (ratio 4.35), Tsukishima mesh
53393692 = 24,705 -> 20,465 (ratio 1.21). If the source data ever
changes under this script, the build fails instead of drifting.

Run:  python3 scripts/build_breath_cells.py
"""
import csv
import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SCRATCH = Path.home() / "workspace/.tmp/exp071"
ATTR = SCRATCH / "attribute/attribute_mesh1km_2020.csv"
FLOW = SCRATCH / "13/2021/12/monthly_mdp_mesh1km.csv"
OUT = ROOT / "src/breathCells.ts"

ANCHOR_LNG, ANCHOR_LAT = 139.7671, 35.6812  # PLACES.tokyo camera target (Tokyo Station)
FIELD_RADIUS_M = 2600.0
HEIGHT_SCALE = 0.002
FILL = 0.96
THRESHOLDS = [2.0, 3.0, 4.0]
LADDER_TARGETS = [0.600, 0.408, 0.278, 0.189]  # displayed rel. luminance, classes 0..3

KX = 111320 * math.cos(math.radians(ANCHOR_LAT))
KY = 110540


def to_local(lng, lat):
    """lng/lat -> SDK tangent-frame local metres (x = -east, z = +north)."""
    east = (lng - ANCHOR_LNG) * KX
    north = (lat - ANCHOR_LAT) * KY
    return (-east, north)


def dist_from_station(lng, lat):
    return math.hypot((lng - ANCHOR_LNG) * KX, (lat - ANCHOR_LAT) * KY)


# ---------- B1 chain C (AgX), for the displayed-luminance ladder ----------
def _mat(cols):
    return np.column_stack(cols)


_SRGB_TO_2020 = _mat([(0.6274, 0.0691, 0.0164), (0.3293, 0.9195, 0.0880), (0.0433, 0.0113, 0.8956)])
_2020_TO_SRGB = _mat([(1.6605, -0.1246, -0.0182), (-0.5876, 1.1329, -0.1006), (-0.0728, -0.0083, 1.1187)])
_AGX_INSET = _mat([(0.856627153315983, 0.137318972929847, 0.11189821299995),
                   (0.0951212405381588, 0.761241990602591, 0.0767994186031903),
                   (0.0482516061458583, 0.101439036467562, 0.811302368396859)])
_AGX_OUTSET = _mat([(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
                    (-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
                    (-0.016493938717834573, -0.016493938717834257, 1.2519364065950405)])
_AGX_MIN_EV, _AGX_MAX_EV = -12.47393, 4.026069


def _srgb_encode(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.power(np.maximum(c, 0), 1 / 2.4) - 0.055)


def _srgb_decode(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _agx(color, exposure):
    c = np.asarray(color, float) * exposure
    c = _SRGB_TO_2020 @ c
    c = _AGX_INSET @ c
    c = np.maximum(c, 1e-10)
    c = np.log2(c)
    c = (c - _AGX_MIN_EV) / (_AGX_MAX_EV - _AGX_MIN_EV)
    c = np.clip(c, 0.0, 1.0)
    x2 = c * c
    x4 = x2 * x2
    c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232
    c = _AGX_OUTSET @ c
    c = np.power(np.maximum(c, 0.0), 2.2)
    c = _2020_TO_SRGB @ c
    return np.clip(c, 0.0, 1.0)


def displayed_lum_top(shade, pitch_deg=40.0, exposure=1.15 * 1.25):
    """Displayed relative luminance of a pillar top face whose
    porcelain shade factor is `shade`, through B1 chain C. The
    light term is the ridge shader's (0.75 + 0.45 * diff) with
    diff from the view-space top normal at the shot pitch."""
    porcelain = np.array([0.749, 0.788, 0.851])
    light = np.array([-0.4, 0.7, 0.6])
    light = light / np.linalg.norm(light)
    p = math.radians(pitch_deg)
    n = np.array([0.0, math.cos(p), math.sin(p)])
    diff = 0.5 + 0.5 * float(n @ light)
    raw = porcelain * shade * (0.75 + 0.45 * diff)
    disp = _srgb_encode(_agx(raw, exposure))
    lin = _srgb_decode(disp)
    return float(0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2])


def solve_shades():
    shades = []
    for target in LADDER_TARGETS:
        lo, hi = 0.01, 1.30
        for _ in range(80):
            mid = (lo + hi) / 2
            if displayed_lum_top(mid) < target:
                lo = mid
            else:
                hi = mid
        shades.append(round((lo + hi) / 2, 3))
    return shades


def main():
    attr = {}
    with open(ATTR) as f:
        for row in csv.DictReader(f):
            if row["prefcode"] == "13":
                attr[row["mesh1kmid"]] = (float(row["lon_center"]), float(row["lat_center"]))
    flow = {}
    with open(FLOW) as f:
        for row in csv.DictReader(f):
            if row["dayflag"] != "1":
                continue
            flow.setdefault(row["mesh1kmid"], {})[row["timezone"]] = int(row["population"])

    meshes = []
    for mid, (clng, clat) in sorted(attr.items()):
        if dist_from_station(clng, clat) > FIELD_RADIUS_M:
            continue
        fl = flow.get(mid, {})
        assert "0" in fl and "1" in fl, f"mesh {mid} lacks a day or night row — the gate's coverage bar (c) fails"
        meshes.append(dict(mesh=mid, lng=clng, lat=clat, day=fl["0"], night=fl["1"]))
    assert len(meshes) == 21, f"field A must be 21 meshes, got {len(meshes)}"

    # The gate's emblem facts, asserted (EXP-071.md).
    by_id = {m["mesh"]: m for m in meshes}
    assert (by_id["53394611"]["day"], by_id["53394611"]["night"]) == (218623, 55313), "Tokyo Station emblem drifted"
    assert (by_id["53394621"]["day"], by_id["53394621"]["night"]) == (199555, 45839), "Otemachi emblem drifted"
    assert (by_id["53393692"]["day"], by_id["53393692"]["night"]) == (24705, 20465), "Tsukishima emblem drifted"

    shades = solve_shades()
    print("ladder (displayed rel. lum targets -> solved porcelain shade factors):")
    for k, (t, s) in enumerate(zip(LADDER_TARGETS, shades)):
        print(f"  class {k}: target {t:.3f} -> shade {s:.3f} (check {displayed_lum_top(s):.3f})")

    def class_of(ratio):
        return sum(1 for t in THRESHOLDS if ratio >= t)

    cells = []
    class_counts = [0, 0, 0, 0]
    for m in meshes:
        ratio = m["day"] / m["night"]
        cls = class_of(ratio)
        class_counts[cls] += 1
        cx, cz = to_local(m["lng"], m["lat"])
        ring = []
        for dlng, dlat in ((-1 / 160, -1 / 240), (1 / 160, -1 / 240), (1 / 160, 1 / 240), (-1 / 160, 1 / 240)):
            x, z = to_local(m["lng"] + dlng, m["lat"] + dlat)
            ring.append([round(cx + (x - cx) * FILL, 1), round(cz + (z - cz) * FILL, 1)])
        cells.append(dict(
            mesh=m["mesh"], c=[round(cx, 1), round(cz, 1)], ring=ring,
            day=m["day"], night=m["night"], r=round(ratio, 3),
            dh=round(m["day"] * HEIGHT_SCALE, 1), nh=round(m["night"] * HEIGHT_SCALE, 1),
        ))
    print(f"class counts (thresholds {THRESHOLDS}): {class_counts}")

    meta = dict(
        anchor={"lng": ANCHOR_LNG, "lat": ANCHOR_LAT},
        fieldRadiusM=FIELD_RADIUS_M,
        meshCount=len(cells),
        heightScale=HEIGHT_SCALE,
        fill=FILL,
        thresholds=THRESHOLDS,
        shades=shades,
        ladderTargets=LADDER_TARGETS,
        classCounts=class_counts,
        fieldDayTotal=sum(m["day"] for m in meshes),
        fieldNightTotal=sum(m["night"] for m in meshes),
        maxDayHeightM=max(c["dh"] for c in cells),
        emblems={
            "tokyoStation": {"mesh": "53394611", "day": 218623, "night": 55313, "ratio": round(218623 / 55313, 2)},
            "otemachi": {"mesh": "53394621", "day": 199555, "night": 45839, "ratio": round(199555 / 45839, 2)},
            "tsukishima": {"mesh": "53393692", "day": 24705, "night": 20465, "ratio": round(24705 / 20465, 2)},
        },
    )

    lines = []
    lines.append("// GENERATED by scripts/build_breath_cells.py — do not edit by hand.")
    lines.append("// EXP-074 『呼吸する街・勾配』: the MLIT/Agoop 1km-mesh human-flow")
    lines.append("// census (2021-12, weekday; day band / late-night band staying")
    lines.append("// population) over EXP-071's field A — the 21 meshes whose centres")
    lines.append("// lie within 2,600 m of Tokyo Station, all with both rows present.")
    lines.append("// Each cell becomes one square prism: its day height is its day")
    lines.append("// population x 0.002 m, its night height its night population x")
    lines.append("// 0.002 m, and the stage clock interpolates between the two real")
    lines.append("// states. The colour class is the mesh's day/night ratio under")
    lines.append("// the recipe thresholds [2, 3, 4]; the class shades were solved")
    lines.append("// in displayed terms through B1's chain C (see the build script).")
    lines.append("// Coordinates are local metres in the SDK's geodetic tangent frame")
    lines.append("// at the anchor (+X = West, +Y = Up, +Z = North). Source:")
    lines.append("// ~/workspace/.tmp/exp071 (the EXP-071 gate's extraction of")
    lines.append("// 国土交通省「全国の人流オープンデータ」(Agoop 提供),")
    lines.append("// https://www.geospatial.jp/ckan/dataset/mlit-1km-fromto).")
    lines.append("")
    lines.append("export interface BreathCell {")
    lines.append("  /** 1km mesh code. */")
    lines.append("  mesh: string;")
    lines.append("  /** Centre in local metres [x = -east, z = +north]. */")
    lines.append("  c: [number, number];")
    lines.append("  /** Drawn outline (the true mesh square shrunk by the fill factor), local metres. */")
    lines.append("  ring: Array<[number, number]>;")
    lines.append("  /** Day-band staying population (2021-12, weekday, monthly average per day). */")
    lines.append("  day: number;")
    lines.append("  /** Late-night-band staying population, same slice. */")
    lines.append("  night: number;")
    lines.append("  /** day / night ratio — the gradient this piece reads. */")
    lines.append("  r: number;")
    lines.append("  /** Prism height in the day state, metres (day x 0.002). */")
    lines.append("  dh: number;")
    lines.append("  /** Prism height in the night state, metres (night x 0.002). */")
    lines.append("  nh: number;")
    lines.append("  /** RidgeCellData structural fields: h mirrors dh, vn unused (0), never dark. */")
    lines.append("  h: number;")
    lines.append("  vn: number;")
    lines.append("  dark: 0 | 1;")
    lines.append("}")
    lines.append("")
    lines.append("export const BREATH_CELLS: BreathCell[] = [")
    for c in cells:
        rec = dict(c)
        rec["h"] = c["dh"]
        rec["vn"] = 0
        rec["dark"] = 0
        ordered = {k: rec[k] for k in ("mesh", "c", "ring", "day", "night", "r", "dh", "nh", "h", "vn", "dark")}
        lines.append("  " + json.dumps(ordered, ensure_ascii=False) + ",")
    lines.append("];")
    lines.append("")
    lines.append("export const BREATH_META = " + json.dumps(meta, ensure_ascii=False, indent=2) + " as const;")
    lines.append("")
    OUT.write_text("\n".join(lines))
    print(f"wrote {OUT} — {len(cells)} cells, day total {meta['fieldDayTotal']}, night total {meta['fieldNightTotal']}")


if __name__ == "__main__":
    main()
