"""Tests for scripts/manifest_check.py and scripts/film_check.py.

    python3 scripts/test_film_manifest_check.py

Pure-python tests for the manifest grader, plus end-to-end film_check runs on
synthetic mp4s generated with ffmpeg (skipped when ffmpeg is unavailable).
"""
import importlib.util
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def load_module(name):
    spec = importlib.util.spec_from_file_location(name, HERE / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


MC = load_module("manifest_check")

GOOD = dict(
    name="EXP-TEST", title="a descent that lands",
    film=dict(fps=24, frames=576, seconds=24.0),
    sections=[
        dict(key="overview", t0=0.0, t1=6.0, what="the whole district from above"),
        dict(key="descent", t0=6.0, t1=18.0, what="the camera descends"),
        dict(key="landing", t0=18.0, t1=21.0, what="the hero tower fills the frame"),
        dict(key="hold", t0=21.0, t1=24.0, what="the lit windows settle"),
    ],
    events=[dict(t=t, what=f"change {t}") for t in
            (1.0, 3.5, 6.0, 8.0, 10.5, 13.0, 15.5, 18.0, 19.5, 21.0, 23.0)],
    progress=[0.5 + 0.8 * i for i in range(22)],
    peak=dict(t=18.0, section="landing", what="the landing completes",
              established_before=0.95),
    facts=dict(buildings=4127, hero_height_m=206.6),
    display_numbers=[4127, 206.6],
)


def fails_of(m):
    return [r for s, r, _ in MC.check(m) if s == "FAIL"]


def test_good_manifest_passes():
    rows = MC.check(GOOD)
    assert all(s != "FAIL" for s, _, _ in rows), rows


def test_quiet_stretch_fails():
    m = {**GOOD, "events": [dict(t=1.0, what="a"), dict(t=9.0, what="b"),
                            dict(t=18.0, what="c"), dict(t=23.0, what="d")]}
    assert "something changes all the way through" in fails_of(m)


def test_unestablished_peak_fails():
    m = {**GOOD, "peak": {**GOOD["peak"], "established_before": 0.5}}
    assert "the subject is established before the peak" in fails_of(m)


def test_invented_number_fails():
    m = {**GOOD, "display_numbers": [4127, 999]}
    assert "every number on screen is a measured fact" in fails_of(m)


def test_progress_stall_fails():
    m = {**GOOD, "progress": [0.5, 0.9, 5.0, 5.4]}
    assert "the counted quantity never stalls" in fails_of(m)


def test_no_progress_is_skip_not_fail():
    m = {k: v for k, v in GOOD.items() if k != "progress"}
    rows = MC.check(m)
    assert any(s == "skip" and "counted quantity" in r for s, r, _ in rows)
    assert all(s != "FAIL" for s, _, _ in rows)


def test_empty_events_still_grades_numbers():
    m = {**GOOD, "events": [], "display_numbers": [999]}
    failed = fails_of(m)
    assert "change events are declared" in failed
    assert "every number on screen is a measured fact" in failed


def test_out_of_range_event_excluded_and_fails():
    m = {**GOOD, "events": GOOD["events"] + [dict(t=30.0, what="typo")]}
    rows = MC.check(m)
    assert "change events lie inside the film" in fails_of(m)
    quiet = [d for s, r, d in rows if r == "something changes all the way through"]
    assert quiet and "2.50 s" in quiet[0], quiet  # measured without the typo event


def test_single_progress_event_fails():
    m = {**GOOD, "progress": [3.0]}
    assert "the counted quantity never stalls" in fails_of(m)


def test_malformed_manifest_is_a_fail_row_not_a_crash():
    import json as _json
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "bad.json"
        p.write_text(_json.dumps({"name": "X"}), encoding="utf-8")
        r = subprocess.run([sys.executable, str(HERE / "manifest_check.py"), str(p)],
                           capture_output=True, text=True)
        assert r.returncode == 1, r.stdout + r.stderr
        assert "can be graded" in r.stdout, r.stdout
        assert "Traceback" not in r.stderr, r.stderr


def _ffmpeg():
    return shutil.which("ffmpeg")


def _make_mp4(path, src, seconds=1, fps=10):
    subprocess.run([_ffmpeg(), "-v", "error", "-f", "lavfi", "-i", src,
                    "-t", str(seconds), "-r", str(fps),
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(path)],
                   check=True)


def test_film_check_black_is_dark_and_duplicated():
    if not _ffmpeg() or not shutil.which("ffprobe"):
        print("skip film tests: ffmpeg/ffprobe unavailable")
        return
    FC = load_module("film_check")
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "black.mp4"
        _make_mp4(p, "color=c=black:s=160x90")
        lines, fails, warns = FC.grade(str(p), expect_frames=10)
        text = "\n".join(lines)
        assert fails >= 1 and "duplicate frames" in text, text
        assert "100.0%" in text, text  # dark share of a black film


def test_film_check_moving_gradient_passes():
    if not _ffmpeg() or not shutil.which("ffprobe"):
        return
    FC = load_module("film_check")
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "grad.mp4"
        _make_mp4(p, "gradients=s=160x90:speed=0.2", seconds=2)
        lines, fails, warns = FC.grade(str(p), expect_frames=20)
        assert fails == 0, "\n".join(lines)


def test_jump_detector_catches_one_frame_flash():
    FC = load_module("film_check")
    import numpy as np
    diff = np.array([0.1, 0.1, 8.0, 8.0, 0.1, 0.1, 0.1])
    inner, _ = FC.jumps(diff)
    flagged = [(r, f) for r, f in inner if r >= FC.JUMP_RATIO and diff[f - 1] >= FC.JUMP_ABS]
    assert flagged, inner


def test_decaying_burst_is_not_a_jump():
    # Mirrors a real measurement: an opening burst settling down (22.5 -> 11.7 -> 2.3)
    # must not flag the middle transition even though it dwarfs its smaller neighbour.
    FC = load_module("film_check")
    import numpy as np
    diff = np.array([22.5, 11.7, 2.3, 2.5, 2.6, 2.4])
    inner, _ = FC.jumps(diff)
    flagged = [(r, f) for r, f in inner
               if r >= FC.JUMP_RATIO and diff[f - 1] >= FC.JUMP_ABS
               and diff[f - 1] >= diff[f - 2]]
    assert not flagged, flagged


def test_jump_seam_classification_uses_transition_index():
    FC = load_module("film_check")
    import numpy as np
    # A discontinuity at the transition into frame 4 (diff index 3).
    diff = np.array([0.1, 0.1, 0.1, 9.0, 0.1, 0.1, 0.1, 0.1])
    inner, seam = FC.jumps(diff, seam_diffs={3})
    assert seam and seam[0][1] == 4, (inner, seam)
    assert all(f != 4 for _, f in inner), (inner, seam)


def test_film_check_cli_option_values_are_not_paths():
    if not _ffmpeg() or not shutil.which("ffprobe"):
        return
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "grad.mp4"
        _make_mp4(p, "gradients=s=160x90:speed=0.2", seconds=2)
        r = subprocess.run([sys.executable, str(HERE / "film_check.py"),
                            str(p), "--expect-frames", "20"],
                           capture_output=True, text=True)
        assert r.returncode == 0, r.stdout + r.stderr
        assert "verdict: PASS" in r.stdout, r.stdout


def main():
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
        print(f"ok {t.__name__}")
    print(f"{len(tests)} tests pass")


if __name__ == "__main__":
    main()
