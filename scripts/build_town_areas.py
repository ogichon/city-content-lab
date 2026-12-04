#!/usr/bin/env python3
"""EXP-075 『器と住人』 — offline baking of the gate's town-area
census (町丁目 polygons + resident population + PLATEAU building
volume) into the stage's area module.

Input:  the EXP-075 gate's own products (~/workspace/.tmp/exp075):
        final.json — the joined per-area rows (262 areas with land
          in the r=2,800 m circle: population/households from the
          2020 census small areas via Re:Earth Whereabouts
          /v1/jp-reverse, building volume from the PLATEAU 2023
          LOD2 Chiyoda/Chuo tilesets, centroid join), with the
          gate's eligible (173) / near_zero (22) / residential (14)
          sets already computed;
        areas.json — the same areas' real polygons (GeoJSON,
          fetched by area_code from the same API).
Output: src/townAreas.ts — a GENERATED TypeScript module (do not
        edit by hand; re-run this script). The viewer imports it
        and TownMapDesc builds one flat polygon cell per area.

The gate's numbers are asserted, not assumed (EXP-075.md): the
eligible field is 173 areas with 225,285,002 m3 of buildings and
166,712 residents; the near-zero core (22 areas, population <= 50
and volume >= 500,000 m3) holds 35.4% of that volume on 224
residents; the emblem pair is 丸の内1丁目 (15,407,688 m3, 10
residents) against 佃2丁目 (10,374 residents, 228 m3 per resident).
If the gate data ever changes under this script, the build fails
instead of drifting.

Classes: by building volume per resident (m3/person) under the
recipe thresholds [400, 2000, 10000, 50000] — class 0 (below 400)
holds all 14 of the gate's residential areas, class 1 is exactly
the gate's 81-area middle band, class 4 (>= 50,000, plus the 11
areas whose population is exactly 0, whose ratio is unbounded)
holds 20 of the 22 near-zero areas. The shades are solved HERE,
in displayed terms through B1's chain C (AgX; exposure =
shadowpm 1.15 x the viewer's 1.25 = 1.4375; the flat-map top-face
light term at the wide shot's pitch -40 deg): displayed relative
luminance targets [0.600, 0.372, 0.231, 0.143, 0.089] (geometric,
x0.62 per step — widened in session 2, see below), class 0 — the
inhabited pole — the BRIGHTEST
(the colour is decided by how many people live there; the hollow
core is the ladder's dark end). The solved factors are baked
into TOWN_META; the recipe carries the same numbers (the recipe
is the single source the desc reads; the test pins the two
copies equal).

Session 2 (EXP-075.md) widened the ladder: session 1's x0.70
steps were too tight under the buildings in the wide hold (the
hollow core read by building height, not by its darkness, and
the mid steps collapsed), so the targets are now geometric
x0.62 with a darker top-class (hollow-core) end — class 0's
0.600 is unchanged, class 4 falls to 0.089, still 2.0x the
unrevealed state's displayed 0.044, so an arrived class 4
stays a visible lightening from the unrevealed dark.

Honesty baked into the data: areas with a population but NO
building census (67 areas in the five wards the tilesets do not
cover) and the 22 rim-cut areas the gate excluded from ranking
are drawn DARK (the EXP-050 coverage-dark convention — the
record's thinness stays dark), never as zero volume. Their dark
reason is baked per area ("nocensus" / "rim") so the record can
say which is which even though the stage shows one dark.

Coordinates: local metres in the SDK's geodetic tangent frame at
the anchor (Tokyo Station; +X = West, +Y = Up, +Z = North),
x = -east, z = +north, with the viewer's own equirectangular
constants (111320 * cos(lat), 110540 — the
aggregate_volume_cells.py convention). Polygon rings are baked
WITHOUT the closing duplicate vertex; holes do not occur in
this dataset (asserted: 0 hole rings, 265 parts over 262 areas).

Run:  python3 scripts/build_town_areas.py
"""
import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SCRATCH = Path.home() / "workspace/.tmp/exp075"
FINAL = SCRATCH / "final.json"
AREAS = SCRATCH / "areas.json"
OUT = ROOT / "src/townAreas.ts"

ANCHOR_LNG, ANCHOR_LAT = 139.7671, 35.6812  # PLACES.tokyo camera target (Tokyo Station)
FIELD_RADIUS_M = 2600.0
THRESHOLDS = [400, 2000, 10000, 50000]
LADDER_TARGETS = [0.600, 0.372, 0.231, 0.143, 0.089]  # displayed rel. luminance, classes 0..4 (x0.62/step, session 2)

KX = 111320 * math.cos(math.radians(ANCHOR_LAT))
KY = 110540


def to_local(lng, lat):
    """lng/lat -> SDK tangent-frame local metres (x = -east, z = +north)."""
    east = (lng - ANCHOR_LNG) * KX
    north = (lat - ANCHOR_LAT) * KY
    return (-east, north)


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
    """Displayed relative luminance of a flat-map top face whose
    porcelain shade factor is `shade`, through B1 chain C. The
    light term is the map shader's (0.75 + 0.45 * diff) with diff
    from the view-space top normal at the shot pitch (the
    build_breath_cells.py model of the same shader family)."""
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
        lo, hi = 0.005, 1.30
        for _ in range(80):
            mid = (lo + hi) / 2
            if displayed_lum_top(mid) < target:
                lo = mid
            else:
                hi = mid
        shades.append(round((lo + hi) / 2, 3))
    return shades


def class_of(pop, vpr):
    """The class rule (stage.ts's townClassOf, mirrored): a
    zero-population area's ratio is unbounded — the top class."""
    if pop == 0:
        return len(THRESHOLDS)
    cls = 0
    for t in THRESHOLDS:
        if vpr >= t:
            cls += 1
    return cls


def main():
    fin = json.loads(FINAL.read_text())
    areas = json.loads(AREAS.read_text())
    rows = {r["code"]: r for r in fin["rows"]}
    eligible = {r["code"] for r in fin["eligible"]}
    near_zero = {r["code"] for r in fin["near_zero"]}
    residential = {r["code"] for r in fin["residential"]}

    # ---- the gate's numbers, asserted (EXP-075.md) ----
    assert len(rows) == 262, f"262 areas with land in the circle, got {len(rows)}"
    assert len(eligible) == 173, f"eligible field must be 173 areas, got {len(eligible)}"
    elig_vol = sum(rows[c]["vol_m3"] for c in eligible)
    elig_pop = sum(rows[c]["pop"] for c in eligible)
    assert elig_vol == 225285002, f"eligible volume total drifted: {elig_vol}"
    assert elig_pop == 166712, f"eligible population total drifted: {elig_pop}"
    assert len(near_zero) == 22 and len(residential) == 14
    nz_vol = sum(rows[c]["vol_m3"] for c in near_zero)
    nz_pop = sum(rows[c]["pop"] for c in near_zero)
    assert nz_pop == 224, f"near-zero core population drifted: {nz_pop}"
    assert round(100.0 * nz_vol / elig_vol, 1) == 35.4, "near-zero core volume share must be 35.4%"
    by_area = {r["area"]: r for r in rows.values()}
    maru = by_area["丸の内1丁目"]
    assert (maru["pop"], maru["vol_m3"]) == (10, 15407688), "Marunouchi 1-chome emblem drifted"
    tsuku = by_area["佃2丁目"]
    assert (tsuku["pop"], tsuku["vol_m3"]) == (10374, 2368907), "Tsukuda 2-chome emblem drifted"
    assert round(tsuku["vol_per_res"]) == 228, "Tsukuda ratio must round to 228 m3/person"
    ote = by_area["大手町1丁目"]
    assert (ote["pop"], ote["vol_m3"]) == (0, 13354352), "Otemachi 1-chome emblem drifted"
    nai = by_area["内幸町1丁目"]
    assert (nai["pop"], nai["vol_m3"]) == (1, 4715067), "Uchisaiwaicho 1-chome emblem drifted"
    assert sum(1 for c in eligible if rows[c]["pop"] == 0) == 11, "11 eligible areas have exactly 0 residents"

    shades = solve_shades()
    print("ladder (displayed rel. lum targets -> solved porcelain shade factors):")
    for k, (t, s) in enumerate(zip(LADDER_TARGETS, shades)):
        print(f"  class {k}: target {t:.3f} -> shade {s:.3f} (check {displayed_lum_top(s):.3f})")

    # ---- bake the areas ----
    out_areas = []
    class_counts = [0] * 5
    dark_counts = {"nocensus": 0, "rim": 0}
    part_total = 0
    hole_total = 0
    for code in sorted(rows):
        r = rows[code]
        assert code in areas, f"{code} missing its polygon"
        geom = areas[code]["geometry"]
        polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
        parts = []
        for poly in polys:
            part_total += 1
            hole_total += len(poly) - 1
            rings_local = []
            for ring in poly:
                pts = [to_local(lng, lat) for lng, lat in ring]
                if len(pts) > 1 and pts[0] == pts[-1]:
                    pts = pts[:-1]  # drop the closing duplicate (the desc treats rings as loops)
                rings_local.append([[round(x, 1), round(z, 1)] for x, z in pts])
            parts.append({"ring": rings_local[0], "holes": rings_local[1:]})
        # representative centre: vertex mean of the largest part's outer ring
        big = max(parts, key=lambda p: len(p["ring"]))["ring"]
        cx = round(sum(p[0] for p in big) / len(big), 1)
        cz = round(sum(p[1] for p in big) / len(big), 1)
        if code in eligible:
            cls = class_of(r["pop"], r["vol_per_res"])
            class_counts[cls] += 1
            dark = 0
            dark_reason = ""
            vpr = None if r["pop"] == 0 else round(r["vol_per_res"], 1)
        else:
            cls = -1
            dark = 1
            dark_reason = "rim" if r["census_ward"] else "nocensus"
            dark_counts[dark_reason] += 1
            vpr = None if r["pop"] == 0 else round(r["vol_per_res"], 1)
        out_areas.append({
            "code": code, "area": r["area"], "muni": r["muni"],
            "pop": r["pop"], "hh": r["hh"], "vol": r["vol_m3"], "vpr": vpr,
            "cls": cls, "dark": dark, "darkReason": dark_reason,
            "c": [cx, cz], "parts": parts,
        })
    assert part_total == 265, f"polygon parts must be 265, got {part_total}"
    assert hole_total == 0, f"this dataset has no hole rings, got {hole_total}"
    assert class_counts == [18, 81, 34, 14, 26], f"class counts under {THRESHOLDS}: {class_counts}"
    assert dark_counts == {"nocensus": 67, "rim": 22}, f"dark split drifted: {dark_counts}"
    assert all(class_of(rows[c]["pop"], rows[c]["vol_per_res"]) == 0 for c in residential), \
        "all 14 residential areas must land in class 0"
    nz_classes = [class_of(rows[c]["pop"], rows[c]["vol_per_res"]) for c in near_zero]
    assert nz_classes.count(4) == 20 and nz_classes.count(3) == 2, "near-zero core: 20 in class 4, 2 in class 3"
    print(f"class counts (thresholds {THRESHOLDS}): {class_counts}; dark: {dark_counts}")

    meta = {
        "anchor": {"lng": ANCHOR_LNG, "lat": ANCHOR_LAT},
        "fieldRadiusM": FIELD_RADIUS_M,
        "areaCount": len(out_areas),
        "eligibleCount": len(eligible),
        "darkNoCensus": dark_counts["nocensus"],
        "darkRim": dark_counts["rim"],
        "thresholds": THRESHOLDS,
        "shades": shades,
        "ladderTargets": LADDER_TARGETS,
        "classCounts": class_counts,
        "eligibleVolTotal": elig_vol,
        "eligiblePopTotal": elig_pop,
        "nearZero": {"count": len(near_zero), "volSharePct": round(100.0 * nz_vol / elig_vol, 1), "pop": nz_pop},
        "emblems": {
            "marunouchi1": {"area": "丸の内1丁目", "pop": 10, "vol": 15407688, "vpr": 1540769},
            "tsukuda2": {"area": "佃2丁目", "pop": 10374, "vol": 2368907, "vpr": 228},
            "otemachi1": {"area": "大手町1丁目", "pop": 0, "vol": 13354352},
            "uchisaiwaicho1": {"area": "内幸町1丁目", "pop": 1, "vol": 4715067},
        },
    }

    lines = []
    lines.append("// GENERATED by scripts/build_town_areas.py — do not edit by hand.")
    lines.append("// EXP-075 『器と住人』: the gate's town-area census — the real")
    lines.append("// 町丁目 (census small-area) polygons around Tokyo Station,")
    lines.append("// each area's resident population (令和2年国勢調査 小地域,")
    lines.append("// e-Stat, via Re:Earth Whereabouts /v1/jp-reverse) joined by")
    lines.append("// the gate's centroid rule to its PLATEAU 2023 LOD2 building")
    lines.append("// volume (roof-edge area x measured height, a lower bound).")
    lines.append("// vpr is the area's building volume per resident (m3/person);")
    lines.append("// it is null where the population is exactly 0 (the ratio is")
    lines.append("// unbounded — the class rule sends those areas to the top")
    lines.append("// class). dark areas carry no class: 67 have a population but")
    lines.append("// no building census (the five wards the tilesets do not")
    lines.append("// cover) and 22 are rim-cut areas the gate excluded from")
    lines.append("// ranking; both render in the coverage-dark treatment, never")
    lines.append("// as zero volume (darkReason keeps the record distinct).")
    lines.append("// Coordinates are local metres in the SDK's geodetic tangent")
    lines.append("// frame at the anchor (+X = West, +Y = Up, +Z = North); rings")
    lines.append("// are baked without the closing duplicate vertex.")
    lines.append("")
    lines.append("export interface TownAreaPart {")
    lines.append("  /** Outer ring, local metres [x = -east, z = +north]. */")
    lines.append("  ring: Array<[number, number]>;")
    lines.append("  /** Interior rings (none occur in this dataset; the field is kept for the form). */")
    lines.append("  holes: Array<Array<[number, number]>>;")
    lines.append("}")
    lines.append("")
    lines.append("export interface TownArea {")
    lines.append("  /** Census small-area code. */")
    lines.append("  code: string;")
    lines.append("  /** Town name (e.g. 丸の内1丁目). */")
    lines.append("  area: string;")
    lines.append("  /** Ward name. */")
    lines.append("  muni: string;")
    lines.append("  /** Resident population, 2020 census (常住人口). */")
    lines.append("  pop: number;")
    lines.append("  /** Households, 2020 census. */")
    lines.append("  hh: number;")
    lines.append("  /** Building volume joined to this area, m3 (lower bound; 0 where no building census). */")
    lines.append("  vol: number;")
    lines.append("  /** Building volume per resident, m3/person; null where pop is 0 or no census. */")
    lines.append("  vpr: number | null;")
    lines.append("  /** Class index under the recipe thresholds, -1 for dark areas. */")
    lines.append("  cls: number;")
    lines.append("  /** 1 where the area renders coverage-dark (no class). */")
    lines.append("  dark: 0 | 1;")
    lines.append("  /** Why dark: \"nocensus\" | \"rim\" | \"\" (classed areas). */")
    lines.append("  darkReason: string;")
    lines.append("  /** Representative centre (vertex mean of the largest part's ring), local metres. */")
    lines.append("  c: [number, number];")
    lines.append("  /** The area's real polygon parts. */")
    lines.append("  parts: TownAreaPart[];")
    lines.append("}")
    lines.append("")
    lines.append("export const TOWN_AREAS: TownArea[] = [")
    for a in out_areas:
        lines.append("  " + json.dumps(a, ensure_ascii=False) + ",")
    lines.append("];")
    lines.append("")
    lines.append("export const TOWN_META = " + json.dumps(meta, ensure_ascii=False, indent=2) + " as const;")
    lines.append("")
    OUT.write_text("\n".join(lines))
    print(f"wrote {OUT} — {len(out_areas)} areas, eligible vol {elig_vol}, pop {elig_pop}")


if __name__ == "__main__":
    main()
