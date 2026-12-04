#!/usr/bin/env python3
"""EXP-073: bake the edit-spark dataset into a TS module.

Source (do NOT re-derive, do NOT re-query Overpass): the gate's
saved augmented-diff extracts, ~/workspace/.tmp/exp073/raw/
(60 files, ~165 MB of XML — the gate record, docs/experiments/
EXP-073.md, is the provenance; the scratch README carries the
exact queries). Parsing reuses the gate's own verified parser
(~/workspace/.tmp/exp073/analyze.py: parse_file — create =
direct child, modify = <new>, delete = metadata from
<new visible="false">, geometry from <old>).

Definitions (the gate's, made precise):
- An "edit" is a DIRECT version change: the action's own
  timestamp falls inside ITS FILE's query window (the files
  partition the year: nodes/ways in half-month windows,
  relations in month windows). Member-driven echo actions
  (~4%, the gate's 2,835 out-of-window rows) carry timestamps
  outside their file's window and drop out — each direct edit
  is counted exactly once, at its true time. Reconciliation
  with the gate record: the gate's headline 63,796 (its
  analysis3) additionally counted 1,015 in-year cross-window
  echoes; this bake's direct total is 65,616 - 2,835 =
  62,781, and the in-field figures differ from the gate's by
  the same echoes (41,766 -> 41,576; 15,683 -> 15,627). The
  spatial cross-check is exact where it matters: 412
  non-empty 250 m cells and a 43.7% top-decile share under
  both counts.
- The PLATEAU import is the dedicated account
  yoisho2734_import (self-declaring changesets: "Plateau
  import: [...]", source MLIT_PLATEAU). Its edits are
  EXCLUDED from the spark field and counted for the caption's
  disclosure (gate condition 3). Human editors who used
  RapiD with PLATEAU as a tracing layer (the gate's grey
  zone, a few hundred edits) are NOT the import account:
  a person made those edits, so they count as human edits.
- Relations were fetched geometry-free (the gate: the
  geometry variant explodes — 317 actions = 126 MB), and
  their members' positions are not in the saved extracts, so
  relation edits get NO spark position and are excluded from
  the field; their count is baked into META for the record
  and the caption.
- A way's position is the gate parser's representative point
  (the mean of its member nodes); a delete's position is its
  last visible version's point. Both are the gate's own
  convention, kept so the geography is the gate's geography.

Bake: project to EPSG:6677 (the lab's CRS since EXP-072;
EPSG:3857 metres inflate by 1.231x and must never be used),
express positions as ENU metre offsets from the field centre
(Tokyo Station, 139.7671 / 35.6812 — the EXP-039 field,
radius 2,800 m), and map each edit's timestamp linearly onto
the piece's loop: the year [2025-12-01, 2026-12-01) -> the
loop's loopSec seconds (META.loopSec — the recipe asserts
its shots sum to the same total).

Output: src/editSparks.ts (flat number arrays; the desc
converts ENU -> the SDK tangent frame at build time).
"""
import glob
import json
import math
import pathlib
import sys
from collections import Counter
from datetime import datetime, timezone

HOME = pathlib.Path.home()
sys.path.insert(0, str(HOME / "workspace/pylibs"))
sys.path.insert(0, str(HOME / "workspace/.tmp/exp073"))
from analyze import parse_file  # the gate's verified adiff parser
from pyproj import Transformer

RAW = HOME / "workspace/.tmp/exp073/raw"
OUT = pathlib.Path(__file__).resolve().parent.parent / "src/editSparks.ts"
CENTRE_LON, CENTRE_LAT, RADIUS_M = 139.7671, 35.6812, 2800.0
IMPORT_USER = "yoisho2734_import"
YEAR_START = datetime(2025, 12, 1, tzinfo=timezone.utc)
YEAR_END = datetime(2026, 12, 1, tzinfo=timezone.utc)
YEAR_SEC = (YEAR_END - YEAR_START).total_seconds()  # 365 days
LOOP_SEC = 30.0

tr = Transformer.from_crs("EPSG:4326", "EPSG:6677", always_xy=True)
CX, CY = tr.transform(CENTRE_LON, CENTRE_LAT)


def window_of(fname):
    """The query window a raw file was fetched with (the
    scratch README's scheme): nodes/ways half-monthly,
    relations monthly."""
    base = fname.split("adiff_")[1].replace(".xml", "")
    tag, _typ = base.rsplit("_", 1)
    if tag.endswith(("a", "b")) and len(tag) == 8:
        y, m, half = int(tag[:4]), int(tag[5:7]), tag[7]
        if half == "a":
            return datetime(y, m, 1, tzinfo=timezone.utc), datetime(y, m, 16, tzinfo=timezone.utc)
        ny, nm = (y + 1, 1) if m == 12 else (y, m + 1)
        return datetime(y, m, 16, tzinfo=timezone.utc), datetime(ny, nm, 1, tzinfo=timezone.utc)
    y, m = int(tag[:4]), int(tag[5:7])
    ny, nm = (y + 1, 1) if m == 12 else (y, m + 1)
    return datetime(y, m, 1, tzinfo=timezone.utc), datetime(ny, nm, 1, tzinfo=timezone.utc)


def parse_ts(s):
    return datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def fmt(nums, per=40):
    lines = []
    for i in range(0, len(nums), per):
        lines.append("  " + ", ".join(repr(float(v)) for v in nums[i:i + per]) + ",")
    return "\n".join(lines)


def fmt_int(nums, per=40):
    lines = []
    for i in range(0, len(nums), per):
        lines.append("  " + ", ".join(str(int(v)) for v in nums[i:i + per]) + ",")
    return "\n".join(lines)


def main():
    total = 0
    direct = []
    for f in sorted(glob.glob(str(RAW / "adiff_*.xml"))):
        w0, w1 = window_of(f)
        for r in parse_file(f):
            total += 1
            if r["ts"] is None:
                continue
            ts = parse_ts(r["ts"])
            if w0 <= ts < w1:
                direct.append((ts, r))
    assert total == 65616, f"total actions {total} vs the gate's 65,616"
    # 65,616 - 2,835 (the gate's own out-of-window echo count,
    # analyze2) = 62,781: the gate's 63,796 headline carried
    # 1,015 further in-year cross-window echoes (see header).
    assert len(direct) == 62781, f"direct edits {len(direct)} vs 62,781 reconciled"

    relations_human = relations_import = 0
    infield = []
    for ts, r in direct:
        if r["etype"] == "relation":
            if r["user"] == IMPORT_USER:
                relations_import += 1
            else:
                relations_human += 1
            continue
        assert r["lat"] is not None, "node/way direct edit without a point"
        x, y = tr.transform(r["lon"], r["lat"])
        e, n = x - CX, y - CY
        if math.hypot(e, n) <= RADIUS_M:
            infield.append((ts, r, e, n))
    assert len(infield) == 41576, f"in-field direct {len(infield)} vs 41,576 reconciled (gate 41,766 with echoes)"
    imp = [t for t in infield if t[1]["user"] == IMPORT_USER]
    human = [t for t in infield if t[1]["user"] != IMPORT_USER]
    assert len(imp) == 15627, f"in-field import {len(imp)} vs 15,627 reconciled (gate 15,683 with echoes)"
    assert len(human) == 25949, f"sparks {len(human)}"
    assert relations_human == 1527, f"human relations {relations_human}"

    human.sort(key=lambda t: t[0])
    by_type = Counter((r["etype"], r["action"]) for _, r, _, _ in human)
    cell = Counter((int(e // 250), int(n // 250)) for _, _, e, n in human)
    counts = sorted(cell.values(), reverse=True)
    td = max(1, math.ceil(len(counts) * 0.10))
    top_decile = sum(counts[:td]) / sum(counts)
    assert len(counts) == 412, f"cells {len(counts)} vs the gate's 412"
    assert abs(top_decile - 0.437) < 0.002, f"top-decile share {top_decile:.3f} vs the gate's 0.437"
    assert counts[0] >= 850, f"hottest cell {counts[0]} (gate 906 in its tangent grid, echoes included)"

    pos, birth = [], []
    for ts, _r, e, n in human:
        pos += [round(e, 1), round(n, 1)]
        birth.append(round((ts - YEAR_START).total_seconds() / YEAR_SEC * LOOP_SEC, 3))
    assert all(0 <= b < LOOP_SEC for b in birth)
    assert all(birth[i] <= birth[i + 1] for i in range(len(birth) - 1)), "births ascend"

    out = f"""// GENERATED by scripts/build_edit_sparks.py — do not edit by hand.
// EXP-073 『編集の火花』: one year of OpenStreetMap edits in
// the EXP-039 field (Tokyo Station centre, radius 2,800 m),
// 2025-12-01 -> 2026-12-01, baked as spark events. Source:
// the EXP-073 gate's saved Overpass augmented-diff extracts
// (~/workspace/.tmp/exp073/raw — fetched 2026-12-04 for the
// gate; the bake reads them, nothing is re-queried). Data:
// (c) OpenStreetMap contributors, ODbL 1.0.
//
// The field holds HUMAN edits only: the dedicated PLATEAU
// import account's edits (META.importInField of them inside
// the field — 37.6% of the field's direct edits) are excluded
// here and disclosed in the piece's caption, per the gate's
// binding condition. Human editors who traced with RapiD over
// a PLATEAU layer (the gate's grey zone) count as human — a
// person made those edits. Relation edits carry no position
// in the saved extracts (fetched geometry-free) and are
// excluded from the field; META.relationsHumanExcluded
// counts them. An edit's position is the gate parser's
// representative point (a node's own point; a way's member-
// mean; a delete's last visible version).
//
// Frame: local ENU metre offsets from the field centre
// (META.anchorLng/Lat), projected in EPSG:6677. SPARK_BIRTH
// is the edit's real timestamp mapped linearly onto the
// piece's loop (the year -> META.loopSec seconds; the recipe
// asserts its shots sum to the same total).

export interface EditSparkMeta {{
  /** Anchor (the field centre = Tokyo Station). */
  anchorLng: number;
  anchorLat: number;
  /** Field radius, metres. */
  radiusM: number;
  /** Spark count (human, in-field, direct node/way edits). */
  count: number;
  /** The piece's loop length, seconds (the year maps onto it). */
  loopSec: number;
  /** The mapped year: [startISO, endISO). */
  startISO: string;
  endISO: string;
  /** All adiff actions in the saved extracts (the gate's total). */
  totalActions: number;
  /** Direct edits (timestamp inside its file's window). */
  directInWindow: number;
  /** Direct node/way edits inside the field, import included. */
  inFieldDirect: number;
  /** The excluded PLATEAU import inside the field. */
  importInField: number;
  /** The import account's direct edits, whole bbox. */
  importTotal: number;
  /** Human relation edits excluded for want of a position. */
  relationsHumanExcluded: number;
  /** Sparks by element type x action. */
  nodeCreate: number;
  nodeModify: number;
  nodeDelete: number;
  wayCreate: number;
  wayModify: number;
  wayDelete: number;
  /** Spatial cross-check vs the gate: non-empty 250 m cells,
   *  the hottest cell's edits, the top-decile share. */
  cells: number;
  hottestCell: number;
  topDecileShare: number;
}}

export const EDIT_SPARK_META: EditSparkMeta = {{
  anchorLng: {CENTRE_LON},
  anchorLat: {CENTRE_LAT},
  radiusM: {RADIUS_M:.0f},
  count: {len(human)},
  loopSec: {LOOP_SEC:.0f},
  startISO: "2025-12-01",
  endISO: "2026-12-01",
  totalActions: {total},
  directInWindow: {len(direct)},
  inFieldDirect: {len(infield)},
  importInField: {len(imp)},
  importTotal: {sum(1 for _, r in direct if r['user'] == IMPORT_USER)},
  relationsHumanExcluded: {relations_human},
  nodeCreate: {by_type[('node', 'create')]},
  nodeModify: {by_type[('node', 'modify')]},
  nodeDelete: {by_type[('node', 'delete')]},
  wayCreate: {by_type[('way', 'create')]},
  wayModify: {by_type[('way', 'modify')]},
  wayDelete: {by_type[('way', 'delete')]},
  cells: {len(counts)},
  hottestCell: {counts[0]},
  topDecileShare: {top_decile:.4f},
}};

/** Spark positions, flat ENU pairs [east, north] x {len(human)},
 *  metres from the field centre, sorted by birth. */
export const SPARK_POSITIONS: number[] = [
{fmt(pos)}
];

/** Spark births, replay seconds in [0, {LOOP_SEC:.0f}), ascending:
 *  the edit's real timestamp mapped linearly (year -> loop). */
export const SPARK_BIRTH: number[] = [
{fmt(birth)}
];
"""
    OUT.write_text(out)
    print(f"wrote {OUT} ({len(out)} bytes)")
    print(f"sparks: {len(human)}  import in-field excluded: {len(imp)}  relations excluded: {relations_human}")
    print(f"by type: node {by_type[('node','create')]}/{by_type[('node','modify')]}/{by_type[('node','delete')]}"
          f"  way {by_type[('way','create')]}/{by_type[('way','modify')]}/{by_type[('way','delete')]}")
    print(f"cells: {len(counts)}  hottest: {counts[0]}  top-decile: {top_decile:.3f}")


if __name__ == "__main__":
    main()
