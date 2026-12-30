#!/usr/bin/env python3
"""EXP-092 『日本一だった土地』: bake the land-price column field.

Source: the Phase 5 land-price genealogy asset
(reearth-agent-skills/examples/phase5-land-price-timetravel/data/
land_price_history.geojson), itself built from the Ministry of Land,
Infrastructure, Transport and Tourism's official land-price survey
(地価公示). Each genealogy carries annual prices p1983..p2025
(yen/m2) and per-year coordinates cYYYY for the survey points of the
five central wards (814 genealogies).

Population: the genealogies of 千代田・中央・新宿 — the three wards
the viewer has PLATEAU tilesets for (place `loop`) — 458 genealogies.

Per point the bake emits:
  - local position in the SDK tangent frame at the frame anchor
    (139.7293, 35.6870), +X = West, +Z = North (the townAreas.ts
    convention, house constants 111320 x cos(anchor lat) / 110540),
    taken from the point's LAST present year's coordinate;
  - a hero flag (1 = Ginza 4-103, 2 = Nishi-Shinjuku 1-7-3 — the two
    1991 national maxima, 38,500,000 yen/m2 each, asserted);
  - a presence mask over the key years (bit i set iff the point was
    actually surveyed at key year i; the bake asserts the per-key
    popcounts equal the surveyed counts). The shader interpolates
    heights only between two present key years — a point appears
    and disappears AT key years, never grows out of an unsurveyed
    year (independent review finding, 2026-12-31);
  - column heights at 11 key years [1983, 1988, 1991, 1994, 1998,
    2002, 2006, 2010, 2015, 2020, 2025], where the height is the
    log-scale mapping h = clamp((log10(price) - 4.4) * 88, 0, 300).
    A key year with no observation is 0 OUTSIDE the genealogy's
    observed span, and log-space interpolated between the nearest
    observed years INSIDE the span (the interpolation count is
    printed; the design doc discloses it).

PRICE_META carries the per-year field statistics for ALL years
1983-2025 (n, median, share of points above 10,000,000 yen/m2
— strictly greater, matching the captions' 「超」 — max)
over this population — the caption's figures — plus the hero facts
and the constant-panel median index (points present in both 1991
and 2025, five-ward panel: median of price/price1991 per year),
which the closing caption quotes.

The bake FAILS (non-zero exit, no output) if the population, the
heroes, the per-year counts for 1991/2002/2025, or the hero values
diverge from the EXP-092 gate record.

Output: src/priceHistory.ts (GENERATED — do not edit by hand).
"""
import json
import math
import statistics
import sys

SRC = '/home/hatch/workspace/reearth-agent-skills/examples/phase5-land-price-timetravel/data/land_price_history.geojson'
OUT = '/home/hatch/workspace/ccl-exp092/src/priceHistory.ts'

ANCHOR_LNG = 139.7293
ANCHOR_LAT = 35.6870
WARDS = {'千代田', '中央', '新宿'}
YEARS = list(range(1983, 2026))
KEY_YEARS = [1983, 1988, 1991, 1994, 1998, 2002, 2006, 2010, 2015, 2020, 2025]
HEROES = [
    (1, '銀座４丁目１０３番１', '中央区銀座4丁目103番1外'),
    (2, '西新宿１丁目７番３', '新宿区西新宿1丁目7番3'),
]


def height(price):
    if price is None or price <= 0:
        return 0.0
    return max(0.0, min(300.0, (math.log10(price) - 4.4) * 88.0))


def main():
    feats = json.load(open(SRC))['features']
    pop = [f for f in feats if f['properties']['city'] in WARDS]
    assert len(pop) == 458, f'population {len(pop)} != 458 (gate record)'

    def series(p):
        return {y: p.get(f'p{y}') for y in YEARS}

    # --- heroes: unique match, 1991 value asserted
    hero_flag = {}
    hero_facts = {}
    for flag, needle, label in HEROES:
        hits = [f for f in pop if needle in f['properties']['address'].replace(' ', '').replace('　', '')]
        assert len(hits) == 1, f'hero {label}: {len(hits)} matches'
        f = hits[0]
        s = series(f['properties'])
        assert s[1991] == 38_500_000, f'hero {label} 1991 = {s[1991]}'
        hero_flag[f['properties']['genealogy_id']] = flag
        hero_facts[label] = {
            'p1991': s[1991], 'p2002': s[2002], 'p2025': s[2025],
            'recoveryPct': round(s[2025] / s[1991] * 1000) / 10,
        }

    # --- per-point bake
    points = []
    interp_fills = 0
    for f in pop:
        p = f['properties']
        s = series(p)
        present = [y for y in YEARS if s[y]]
        assert present, p['address']
        last = present[-1]
        coord = p.get(f'c{last}') or f['geometry']['coordinates']
        x = -(coord[0] - ANCHOR_LNG) * 111320.0 * math.cos(math.radians(ANCHOR_LAT))
        z = (coord[1] - ANCHOR_LAT) * 110540.0
        hs = []
        mask = 0
        for i, ky in enumerate(KEY_YEARS):
            if s[ky]:
                mask |= 1 << i
                hs.append(round(height(s[ky]), 1))
            elif present[0] <= ky <= present[-1]:
                lo = max(y for y in present if y < ky)
                hi = min(y for y in present if y > ky)
                frac = (ky - lo) / (hi - lo)
                lp = math.log10(s[lo]) + (math.log10(s[hi]) - math.log10(s[lo])) * frac
                hs.append(round(height(10 ** lp), 1))
                interp_fills += 1
            else:
                hs.append(0.0)
        points.append({
            'x': round(x, 1), 'z': round(z, 1),
            'hero': hero_flag.get(p['genealogy_id'], 0),
            'mask': mask,
            'h': hs,
        })
    points.sort(key=lambda q: (q['hero'] == 0, q['x'], q['z']))

    # --- per-year field statistics (captions), all years
    year_stats = []
    for y in YEARS:
        vals = [series(f['properties'])[y] for f in pop]
        vals = [v for v in vals if v]
        year_stats.append({
            'year': y, 'n': len(vals),
            'medianMan': round(statistics.median(vals) / 10000),
            'share10mPct': round(sum(1 for v in vals if v > 10_000_000) / len(vals) * 1000) / 10,
            'maxMan': round(max(vals) / 10000),
        })
    by_year = {st['year']: st for st in year_stats}
    assert by_year[1991]['n'] == 86 and by_year[2002]['n'] == 251 and by_year[2025]['n'] == 198, 'per-year counts diverge from gate'
    assert by_year[1991]['medianMan'] == 1200 and by_year[2002]['medianMan'] == 135, 'medians diverge from gate'
    # The presence mask must reproduce the surveyed counts at every
    # key year — the shader shows a column at a key year iff its bit
    # is set, so a mask/count divergence would falsify the field.
    for i, ky in enumerate(KEY_YEARS):
        shown = sum(1 for q in points if q['mask'] >> i & 1)
        assert shown == by_year[ky]['n'], f'mask count at {ky}: {shown} != {by_year[ky]["n"]}'

    # --- constant panel (five wards, present 1991 & 2025): median index
    panel = [f for f in feats if series(f['properties'])[1991] and series(f['properties'])[2025]]
    assert len(panel) == 63, f'panel {len(panel)} != 63'
    panel_index = {}
    for y in [1991, 1997, 2002, 2025]:
        idx = [series(f['properties'])[y] / series(f['properties'])[1991] * 100
               for f in panel if series(f['properties'])[y]]
        panel_index[y] = round(statistics.median(idx))
    assert panel_index[2002] == 18 and panel_index[2025] == 37, f'panel index {panel_index}'

    meta = {
        'anchor': {'lng': ANCHOR_LNG, 'lat': ANCHOR_LAT},
        'keyYears': KEY_YEARS,
        'pointCount': len(points),
        'yearStats': year_stats,
        'heroes': hero_facts,
        'panelIndex': panel_index,
        'panelCount': len(panel),
    }

    with open(OUT, 'w') as fh:
        fh.write('// GENERATED by scripts/build_price_history.py — do not edit by hand.\n')
        fh.write('// EXP-092 『日本一だった土地』: the official land-price survey\n')
        fh.write('// points of 千代田・中央・新宿 (genealogy asset built from\n')
        fh.write('// 国土交通省 地価公示), baked in the SDK tangent frame at the\n')
        fh.write('// frame anchor (+X = West, +Z = North). Each point carries its\n')
        fh.write('// column height (log-scale metres, see the build script) at\n')
        fh.write('// the 11 key years of PRICE_META.keyYears; height 0 means the\n')
        fh.write('// point was not surveyed that year. PRICE_META.yearStats are\n')
        fh.write('// the gate-measured per-year field statistics the captions\n')
        fh.write('// quote; panelIndex is the constant-panel median (points\n')
        fh.write('// present in both 1991 and 2025, 1991 = 100).\n\n')
        fh.write('export const PRICE_META = ' + json.dumps(meta, ensure_ascii=False, indent=1) + ';\n\n')
        fh.write('export interface PricePoint { x: number; z: number; hero: number; mask: number; h: number[] }\n\n')
        fh.write('export const PRICE_POINTS: PricePoint[] = ' + json.dumps(points, ensure_ascii=False) + ';\n')
    print(f'baked {len(points)} points, {interp_fills} interpolated key-year fills')
    print('heroes:', json.dumps(hero_facts, ensure_ascii=False))
    print('panel index:', panel_index)


if __name__ == '__main__':
    sys.exit(main())
