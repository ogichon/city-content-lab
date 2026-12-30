#!/usr/bin/env python3
"""EXP-091 『レイヤー剥離』: bake the ground-layer polygons.

Source: 東京都土地利用現況調査 GISデータ 令和3年（2021）区部
(Tokyo Metropolitan Government open data, dataset t000008d2000000019),
the SAME survey EXP-090 measured with. The land-use layer's .dbf and
.shp were Range-extracted from R03.zip (the EXP-090 pipeline) into
~/workspace/.tmp/exp090/R03/ — this script reads those local copies.

Population: every land-use polygon whose town is in 千代田区 (CODE2
101) or 中央区 (102) — 19,442 polygons. Each polygon is assigned to
one of 8 layer groups by its LU_1 code (the survey's own 大分類):

  0 公園・緑地   300, 900
  1 水          700
  2 鉄道・港湾   520
  3 道路        510
  4 公共の建物   111, 112, 113, 114
  5 仕事の建物   121, 122, 123, 124, 125, 141, 142, 143, 150
  6 その他      210, 220, 400, 611, 612, 613, 620, 800
  7 家          131, 132          (never peels — the remainder)

The shares published in PEEL_META are the survey's own AREA sums
(the gate's figures), NOT areas recomputed from the baked geometry;
the script cross-checks the two and prints both (they agree to
survey rounding). Geometry is simplified for drawing only:
Douglas-Peucker at 1.0 m in the local frame, coordinates quantised
to 0.5 m. After quantisation each ring is cleaned (consecutive
duplicate points removed); a ring left with fewer than 3 distinct
points is a sub-metre sliver that cannot be triangulated, so its
part is dropped — the drop count is printed and bounded by a hard
assert below, never silent. The bake FAILS (non-zero exit, no
output written) if any ring/hole cannot be classified, if the
dropped-part count exceeds the bound, or if the recomputed
geometry area of any group diverges from the survey's AREA sum
by more than 2,000 m2.

Coordinates: source CRS is JGD2011 plane rectangular zone IX
(EPSG:6677, per the dataset's .prj). Points are transformed to
lng/lat (EPSG:6668) with pyproj, then to local metres in the SDK's
geodetic tangent frame at the anchor (Tokyo Station), +X = West,
+Z = North — the townAreas.ts convention, using the house
constants 111320 x cos(anchor lat) and 110540 (frontDistanceAt).

Output: src/peelLayers.ts (GENERATED — do not edit by hand).
"""
import collections
import json
import math
import struct
import sys

sys.path.insert(0, '/home/hatch/workspace/pylibs')
from pyproj import Transformer  # noqa: E402

DBF = '/home/hatch/workspace/.tmp/exp090/R03/R03土地利用現況.dbf'
SHP = '/home/hatch/workspace/.tmp/exp090/R03/R03土地利用現況.shp'
OUT = '/home/hatch/workspace/ccl-exp091/src/peelLayers.ts'

ANCHOR_LNG = 139.7671
ANCHOR_LAT = 35.6812
KX = 111320 * math.cos(math.radians(ANCHOR_LAT))
KY = 110540

WARDS = {'101', '102'}

GROUP_OF = {}
for codes, g in [((300, 900), 0), ((700,), 1), ((520,), 2), ((510,), 3),
                 ((111, 112, 113, 114), 4),
                 ((121, 122, 123, 124, 125, 141, 142, 143, 150), 5),
                 ((210, 220, 400, 611, 612, 613, 620, 800), 6),
                 ((131, 132), 7)]:
    for c in codes:
        GROUP_OF[c] = g

GROUP_NAMES = ['公園・緑地', '水', '鉄道・港湾', '道路', '公共の建物',
               '仕事の建物', 'その他', '家']


def read_dbf_header(f):
    hdr = f.read(32)
    nrec, hlen, rlen = struct.unpack('<IHH', hdr[4:12])
    fields = []
    f.seek(32)
    while True:
        fd = f.read(32)
        if fd[0] == 0x0D:
            break
        fields.append((fd[:11].split(b'\x00')[0].decode('ascii', 'replace'), fd[16]))
    offs = {}
    off = 1
    for name, flen in fields:
        offs[name] = (off, flen)
        off += flen
    return nrec, hlen, rlen, offs


def signed_area(ring):
    s = 0.0
    for i in range(len(ring) - 1):
        s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
    return s / 2.0


def point_in_ring(pt, ring):
    x, y = pt
    inside = False
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def dp(points, tol):
    """Douglas-Peucker on an open polyline; endpoints kept."""
    if len(points) <= 2:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        ax, ay = points[a]
        bx, by = points[b]
        dx, dy = bx - ax, by - ay
        norm = math.hypot(dx, dy)
        worst, wi = -1.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            if norm == 0:
                d = math.hypot(px - ax, py - ay)
            else:
                d = abs(dy * px - dx * py + bx * ay - by * ax) / norm
            if d > worst:
                worst, wi = d, i
        if worst > tol:
            keep[wi] = True
            stack.append((a, wi))
            stack.append((wi, b))
    return [p for p, k in zip(points, keep) if k]


def simplify_ring(ring_lnglat):
    """ring_lnglat: local-metre [x, z] points WITHOUT closing dup.
    Returns simplified ring (no closing dup), or None if degenerate."""
    if len(ring_lnglat) < 3:
        return None
    closed = ring_lnglat + [ring_lnglat[0]]
    simp = dp(closed, 1.0)
    out = simp[:-1] if len(simp) > 1 and simp[0] == simp[-1] else simp
    if len(out) < 3:
        return ring_lnglat[:3] if len(ring_lnglat) >= 3 else None
    return out


def main():
    transformer = Transformer.from_crs('EPSG:6677', 'EPSG:6668', always_xy=True)
    groups = [[] for _ in range(8)]          # baked parts per group
    dbf_area = collections.Counter()         # survey AREA sums per group
    geom_area = collections.Counter()        # shoelace sums (plane coords) per group
    total_dbf = 0.0
    n_poly = 0
    n_rings = 0
    n_pts_raw = 0
    n_pts_out = 0
    anomalies = 0
    dropped_parts = 0
    dropped_holes = 0
    office_area = 0.0

    with open(DBF, 'rb') as df, open(SHP, 'rb') as sf:
        nrec, hlen, rlen, offs = read_dbf_header(df)
        df.seek(hlen)
        sf.seek(100)  # SHP header
        for i in range(nrec):
            rec = df.read(rlen)
            rhdr = sf.read(8)
            if len(rhdr) < 8:
                break
            _recno, clen_words = struct.unpack('>2i', rhdr)
            content = sf.read(clen_words * 2)
            o, l = offs['CODE2']
            if rec[o:o + l].decode('ascii', 'replace').strip() not in WARDS:
                continue
            o, l = offs['LU_1']
            lu1 = int(rec[o:o + l].decode('ascii', 'replace').strip())
            o, l = offs['AREA']
            area = float(rec[o:o + l].decode('ascii', 'replace').strip())
            g = GROUP_OF[lu1]
            dbf_area[g] += area
            total_dbf += area
            if lu1 == 121:
                office_area += area
            stype = struct.unpack('<i', content[:4])[0]
            if stype == 0:
                continue
            if stype != 5:
                anomalies += 1
                continue
            nparts, npoints = struct.unpack('<2i', content[36:44])
            parts = struct.unpack(f'<{nparts}i', content[44:44 + 4 * nparts])
            poff = 44 + 4 * nparts
            pts = struct.unpack(f'<{2 * npoints}d', content[poff:poff + 16 * npoints])
            rings = []
            for pi in range(nparts):
                a = parts[pi]
                b = parts[pi + 1] if pi + 1 < nparts else npoints
                ring = [(pts[2 * j], pts[2 * j + 1]) for j in range(a, b)]
                if len(ring) >= 4:
                    rings.append(ring)
            n_poly += 1
            n_rings += len(rings)
            n_pts_raw += npoints
            # classify rings: shapefile outer rings wind clockwise
            # (negative signed area in east/north plane coords).
            outers, holes = [], []
            for ring in rings:
                (outers if signed_area(ring) < 0 else holes).append(ring)
            if not outers and rings:
                # fallback: largest ring is the outer
                rings.sort(key=lambda r: -abs(signed_area(r)))
                outers, holes = rings[:1], rings[1:]
                anomalies += 1
            geom = sum(abs(signed_area(r)) for r in outers) - sum(abs(signed_area(r)) for r in holes)
            geom_area[g] += geom
            # assign holes to the smallest containing outer
            hole_of = collections.defaultdict(list)
            for h in holes:
                best = None
                for oi, oring in enumerate(outers):
                    if point_in_ring(h[0], oring):
                        if best is None or abs(signed_area(oring)) < abs(signed_area(outers[best])):
                            best = oi
                if best is None:
                    anomalies += 1
                else:
                    hole_of[best].append(h)

            def to_local(ring):
                lngs, lats = transformer.transform([p[0] for p in ring], [p[1] for p in ring])
                loc = [(-(lng - ANCHOR_LNG) * KX, (lat - ANCHOR_LAT) * KY)
                       for lng, lat in zip(lngs, lats)]
                # drop closing duplicate
                if len(loc) > 1 and loc[0] == loc[-1]:
                    loc = loc[:-1]
                s = simplify_ring(loc)
                if s is None:
                    return None
                q = [[round(x * 2) / 2, round(z * 2) / 2] for x, z in s]
                # Clean quantisation duplicates (consecutive, incl.
                # the wrap); a ring with < 3 DISTINCT points cannot
                # be triangulated and must not reach the mesh (its
                # indices would desync from the emitted vertices).
                cleaned = []
                for pt in q:
                    if not cleaned or cleaned[-1] != pt:
                        cleaned.append(pt)
                if len(cleaned) > 1 and cleaned[0] == cleaned[-1]:
                    cleaned = cleaned[:-1]
                if len({(x, z) for x, z in cleaned}) < 3:
                    return None
                return cleaned

            for oi, oring in enumerate(outers):
                ring_local = to_local(oring)
                if ring_local is None:
                    dropped_parts += 1
                    continue
                hole_locals = []
                for h in hole_of.get(oi, []):
                    hl = to_local(h)
                    if hl is not None:
                        hole_locals.append(hl)
                    else:
                        dropped_holes += 1
                n_pts_out += len(ring_local) + sum(len(h) for h in hole_locals)
                groups[g].append({'ring': ring_local, 'holes': hole_locals})

    print(f'polygons kept: {n_poly}, rings: {n_rings}, points raw {n_pts_raw} -> baked {n_pts_out}, anomalies {anomalies}, dropped parts {dropped_parts}, dropped holes {dropped_holes}')
    # Hard gates (independent review, EXP-091): the cross-checks
    # above are the bake's only correctness proof, so they must
    # FAIL the bake rather than merely print.
    assert anomalies == 0, f'{anomalies} unclassified rings/holes'
    assert dropped_parts <= 20, f'{dropped_parts} dropped parts exceeds the bound'
    assert dropped_holes <= 20, f'{dropped_holes} dropped holes exceeds the bound'
    for g in range(8):
        assert abs(geom_area[g] - dbf_area[g]) <= 2000, \
            f'group {g}: geometry {geom_area[g]:.0f} m2 vs survey AREA {dbf_area[g]:.0f} m2'
    print(f'{"group":14s} {"DBF km2":>9s} {"geom km2":>9s} {"share%":>7s} {"parts":>7s}')
    meta_groups = []
    for g in range(8):
        share = 100 * dbf_area[g] / total_dbf
        print(f'{GROUP_NAMES[g]:14s} {dbf_area[g]/1e6:9.3f} {geom_area[g]/1e6:9.3f} {share:7.2f} {len(groups[g]):7d}')
        meta_groups.append({'name': GROUP_NAMES[g], 'areaKm2': round(dbf_area[g] / 1e6, 3),
                            'sharePct': round(share, 2)})
    print(f'total DBF {total_dbf/1e6:.3f} km2, geom {sum(geom_area.values())/1e6:.3f} km2')

    with open(OUT, 'w') as f:
        f.write('// GENERATED by scripts/build_peel_layers.py — do not edit by hand.\n')
        f.write('// EXP-091 『レイヤー剥離』: the real land-use polygons of\n')
        f.write('// 千代田区 + 中央区 (Tokyo Metropolitan Government land-use\n')
        f.write('// survey, 2021 / 令和3年区部, LU_1 major classes grouped into\n')
        f.write('// 8 layers), baked in the SDK tangent frame at Tokyo Station\n')
        f.write('// (+X = West, +Z = North), rings without the closing duplicate.\n')
        f.write('// Shares in PEEL_META are the survey\'s own AREA sums (the\n')
        f.write('// gate\'s figures); geometry is simplified at 1.0 m and\n')
        f.write('// quantised to 0.5 m for drawing only. Group order is the\n')
        f.write('// peel order; group 7 （家） never peels.\n\n')
        f.write('export interface PeelPart {\n')
        f.write('  /** Outer ring, local metres [x = -east, z = +north]. */\n')
        f.write('  ring: Array<[number, number]>;\n')
        f.write('  holes: Array<Array<[number, number]>>;\n')
        f.write('}\n\n')
        f.write('export const PEEL_META = ')
        f.write(json.dumps({'anchor': {'lng': ANCHOR_LNG, 'lat': ANCHOR_LAT},
                            'totalKm2': round(total_dbf / 1e6, 3),
                            'groups': meta_groups,
                            'facts': {'officeSharePct': round(100 * office_area / total_dbf, 2)}},
                           ensure_ascii=False, indent=2))
        f.write(' as const;\n\n')
        f.write('export const PEEL_GROUPS: PeelPart[][] = ')
        f.write(json.dumps(groups, ensure_ascii=False, separators=(',', ':')))
        f.write(';\n')
    print('wrote', OUT)


if __name__ == '__main__':
    main()
