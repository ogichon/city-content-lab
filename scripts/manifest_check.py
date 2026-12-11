"""Grade a CCL film manifest before rendering. Costs nothing, run it before the first frame.

    python3 scripts/manifest_check.py <manifest.json>

The manifest is one JSON file per film work, written before the render starts. It declares
the section structure (seconds), the timeline of noticeable change events, the peak
(climax) and how much of the subject is established before it, and every number that will
appear on screen. This checker grades that declaration against RULES below, prints the
measured values and one line per rule, and exits 1 on any FAIL.

Method adapted from Kaiven's MANIFEST skill (kit/manifest.py RULES), re-read for CCL's
film grammar; thresholds and their provenance are documented in
docs/film-manifest-check.md. This file is an independent implementation.

Manifest format (see docs/film-manifest-check.md for the full spec):

    {
      "name": "EXP-0XX", "title": "...",
      "film": {"fps": 24, "frames": 576, "seconds": 24.0},
      "sections": [{"key": "descent", "t0": 0.0, "t1": 9.0, "what": "..."}, ...],
      "events": [{"t": 1.5, "what": "..."}, ...],
      "progress": [0.5, 0.9, ...],            // optional: times of the counted quantity
      "peak": {"t": 18.0, "section": "landing", "what": "...", "established_before": 0.95},
      "facts": {"buildings": 4127, "hero_height_m": 206.6},
      "display_numbers": [4127, 206.6]
    }
"""
import json
import sys
from pathlib import Path

RULES = dict(
    section_gap=0.6,        # sections follow each other with at most this hole (MANIFEST act_gap)
    quiet_film=3.0,         # longest stretch of the whole film with no change event (MANIFEST quiet_film)
    progress_stall=1.0,     # longest pause between progress events (MANIFEST quiet_build, the counter stall)
    established_before_peak=0.90,  # share of the subject established before the peak (MANIFEST landed_before_switch)
)


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def check(m):
    """Return rows of (status, rule, detail); status is 'ok', 'FAIL' or 'skip'."""
    R = RULES
    rows = []

    def row(status, rule, detail):
        rows.append((status, rule, detail))

    film = m["film"]
    dur = float(film["seconds"])
    if abs(film["frames"] / film["fps"] - dur) > 0.05:
        row("FAIL", "film length is consistent",
            f"frames/fps = {film['frames'] / film['fps']:.2f} s but seconds says {dur:g} s")
    else:
        row("ok", "film length is consistent", f"{film['frames']} frames at {film['fps']} fps = {dur:g} s")

    sections = sorted(m["sections"], key=lambda s: s["t0"])
    start = min(s["t0"] for s in sections)
    end = max(s["t1"] for s in sections)
    row("ok" if start <= R["section_gap"] and end >= dur - R["section_gap"] else "FAIL",
        "the sections cover the film", f"sections span {start:g} to {end:g} s of {dur:g} s")
    worst = max((sections[i + 1]["t0"] - sections[i]["t1"] for i in range(len(sections) - 1)), default=0.0)
    row("ok" if worst <= R["section_gap"] else "FAIL", "no hole between sections",
        f"largest gap {worst:.2f} s, limit {R['section_gap']} s")

    raw_events = [float(e["t"]) for e in m.get("events", [])]
    outside = [t for t in raw_events if t < 0.0 or t > dur]
    if outside:
        row("FAIL", "change events lie inside the film",
            f"out-of-range times excluded from measurement: {outside}")
    events = sorted(t for t in raw_events if 0.0 <= t <= dur)
    if not events:
        row("FAIL", "change events are declared", "no events: the film's change timeline is empty")
        row("skip", "something changes all the way through", "no in-range events to measure")
    else:
        marks = [0.0] + events + [dur]
        gaps = [(marks[i + 1] - marks[i], marks[i]) for i in range(len(marks) - 1)]
        longest, at = max(gaps)
        row("ok" if longest <= R["quiet_film"] else "FAIL", "something changes all the way through",
            f"longest stretch with no change {longest:.2f} s from {at:.2f} s, limit {R['quiet_film']} s")

    progress = m.get("progress")
    if progress:
        p = sorted(float(t) for t in progress)
        if len(p) < 2:
            row("FAIL", "the counted quantity never stalls",
                "fewer than 2 progress events: no interval exists to grade")
        else:
            stall = max(p[i + 1] - p[i] for i in range(len(p) - 1))
            row("ok" if stall <= R["progress_stall"] else "FAIL", "the counted quantity never stalls",
                f"longest pause {stall:.2f} s between progress events "
                f"({p[0]:g} to {p[-1]:g} s), limit {R['progress_stall']} s")
    else:
        row("skip", "the counted quantity never stalls", "no progress events declared (work has no counted quantity)")

    peak = m["peak"]
    pt = float(peak["t"])
    sec = next((s for s in sections if s["key"] == peak.get("section")), None)
    if sec is None:
        row("FAIL", "the peak sits inside its section", f"section {peak.get('section')!r} not found")
    else:
        row("ok" if sec["t0"] - 0.05 <= pt <= sec["t1"] + 0.05 else "FAIL", "the peak sits inside its section",
            f"peak at {pt:g} s, section {sec['key']} runs {sec['t0']:g} to {sec['t1']:g} s")
    est = float(peak["established_before"])
    if not 0.0 <= est <= 1.0:
        row("FAIL", "the subject is established before the peak",
            f"established_before is {est:g}, outside the share range 0..1")
    else:
        row("ok" if est >= R["established_before_peak"] else "FAIL", "the subject is established before the peak",
            f"{est * 100:.1f}% established at the peak, at least {R['established_before_peak'] * 100:.0f}%")
    after = [t for t in events if t > pt + 1e-9]
    row("ok" if after else "FAIL", "something changes after the peak",
        f"{len(after)} change events after {pt:g} s" if after else f"no change event after the peak at {pt:g} s")

    facts = m.get("facts", {})
    known = {float(v) for v in facts.values() if isinstance(v, (int, float)) and not isinstance(v, bool)}
    known |= {float(film["frames"]), float(film["fps"]), dur}
    bad = [x for x in m.get("display_numbers", []) if not any(abs(float(x) - k) < 1e-6 for k in known)]
    row("ok" if not bad else "FAIL", "every number on screen is a measured fact",
        "all display numbers found in facts" if not bad else f"not in facts: {bad}")
    return rows


def report(rows, name=""):
    oks = sum(1 for s, _, _ in rows if s == "ok")
    fails = sum(1 for s, _, _ in rows if s == "FAIL")
    skips = sum(1 for s, _, _ in rows if s == "skip")
    if name:
        print(name)
    for status, rule, detail in rows:
        print(f"  {status:4}  {rule}: {detail}")
    print(f"  {oks} ok, {fails} failed, {skips} skipped of {len(rows)} checks")
    return fails


def main(argv):
    paths = [a for a in argv[1:] if not a.startswith("--")]
    if not paths:
        raise SystemExit(__doc__)
    fails = 0
    for p in paths:
        try:
            m = load(p)
            head = f"{m.get('name', Path(p).stem)}: {m.get('title', '')}"
            rows = check(m)
        except Exception as e:  # a malformed manifest is a grading result, not a crash
            head = f"{Path(p).stem}:"
            rows = [("FAIL", "the manifest can be graded", f"{type(e).__name__}: {e}")]
        fails += report(rows, head)
    raise SystemExit(1 if fails else 0)


if __name__ == "__main__":
    main(sys.argv)
