"""Grade a finished CCL film from the mp4 itself: frame count, duplicate frames, jumps
(a part appearing at full size, or a light flashing, inside a continuous shot), the dark
share, the blown share and the loudness. Prints every measured number and a verdict.

    python3 scripts/film_check.py <file.mp4> [--expect-frames 576] [--chunk 288]

Verdicts: FAIL on duplicate frames, on a flagged jump, on a frame-count mismatch
against --expect-frames, or when the decoded frame count disagrees with the container
(a truncated file). WARN on dark share over 25%, blown share over 2%, loudness outside
-16..-14 LUFS when the film has audio, a silent audio track, or a jump at a chunk seam.
Exit code is 1 on FAIL, else 0.

Method adapted from Kaiven's MANIFEST skill (tools/film_check.py), re-implemented for
CCL with the system ffmpeg/ffprobe and numpy only (no Blender). Two deliberate changes
from the original's neighbour-mean ratio: a jump's ratio is taken against the SMALLER
of its two neighbour diffs (with the mean, a light that flashes for exactly one frame
produces two adjacent spikes that mask each other and the flash escapes), and a jump
must RISE from the previous transition (a decaying burst at a shot's start — large
diffs settling down — is not a pop-in). Threshold provenance:
docs/film-manifest-check.md. The reference failure: MANIFEST's RIG first render
measured 30.4% dark with 3 jumps and all 720 frames were discarded; after fixes it
was 12.0%.
"""
import argparse
import json
import math
import re
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

DARK_MAX = 0.25        # WARN above this dark share (luma < 16)
BLOWN_MAX = 0.02       # WARN above this blown share (every channel > 250)
DUP_EPS = 0.02         # mean abs luma diff below this counts as the same frame (original value)
JUMP_RATIO = 4.0       # a frame-to-frame diff this many times its smaller neighbour is a jump
JUMP_ABS = 1.0         # ...and at least this large in absolute luma, so static films stay quiet
LUFS_RANGE = (-16.0, -14.0)
SW, SH = 320, 180      # measurement resolution (original value)


def probe(path):
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        raise SystemExit("ffprobe not found on PATH")
    out = subprocess.run([ffprobe, "-v", "error", "-print_format", "json",
                          "-show_streams", "-show_format", str(path)],
                         capture_output=True)
    if out.returncode != 0 or not out.stdout:
        raise SystemExit(f"ffprobe could not read {path}")
    info = json.loads(out.stdout)
    video = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), None)
    if video is None:
        raise SystemExit(f"no video stream in {path}")
    audio = [s for s in info["streams"] if s.get("codec_type") == "audio"]
    fps = 0.0
    for key in ("avg_frame_rate", "r_frame_rate"):
        num, _, den = str(video.get(key, "0/0")).partition("/")
        if float(den or 0) > 0:
            fps = float(num) / float(den)
            break
    duration = float(info["format"]["duration"])
    if fps <= 0:
        fps = 0.0
    frames = int(video["nb_frames"]) if str(video.get("nb_frames", "")).isdigit() else \
        int(round(duration * fps)) if fps > 0 else 0
    return dict(w=int(video["width"]), h=int(video["height"]), fps=fps,
                frames=frames, duration=duration,
                size=int(info["format"]["size"]), has_audio=bool(audio))


def decode_stats(path):
    """Stream the film once at measurement resolution; keep only per-frame scalars.

    Returns dict with n (decoded frames), diff (mean abs luma diff per transition),
    frame_mean / frame_dark (per-frame arrays for the 2 s table) and the global dark
    and blown shares. Only the previous luma frame is held, so long films do not
    materialise in RAM.
    """
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise SystemExit("ffmpeg not found on PATH")
    p = subprocess.Popen([ffmpeg, "-v", "error", "-i", str(path),
                          "-vf", f"scale={SW}:{SH}:flags=area",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         stdout=subprocess.PIPE)
    prev = None
    diffs, means, darks = [], [], []
    dark_px = blown_px = total_px = 0
    while True:
        buf = p.stdout.read(SW * SH * 3)
        if len(buf) < SW * SH * 3:
            break
        frame = np.frombuffer(buf, np.uint8).reshape(SH, SW, 3).astype(np.float32)
        luma = frame.mean(2)
        means.append(float(luma.mean()))
        darks.append(float((luma < 16).mean()))
        dark_px += int((luma < 16).sum())
        blown_px += int((frame.min(2) > 250).sum())
        total_px += luma.size
        if prev is not None:
            diffs.append(float(np.abs(luma - prev).mean()))
        prev = luma
    p.wait()
    if p.returncode != 0:
        raise SystemExit(f"ffmpeg failed decoding {path} (exit {p.returncode}); "
                         "the file may be truncated or corrupt")
    if not means:
        raise SystemExit(f"no frames decoded from {path}")
    return dict(n=len(means), diff=np.array(diffs), frame_mean=np.array(means),
                frame_dark=np.array(darks),
                dark=dark_px / total_px, blown=blown_px / total_px)


def jumps(diff, seam_diffs=()):
    """Rank transitions by diff over the smaller neighbour diff.

    diff[i] is the transition into frame i+1. seam_diffs holds diff indices that are
    chunk seams (the transition into a seam frame). Returns (inner, seam): lists of
    (ratio, frame_index) sorted by ratio, descending. A flagged inner jump inside a
    continuous shot is almost always a part that appeared at full size or a light
    that flashed. The first and last transitions have no both neighbours and are
    never ratio-graded — see docs/film-manifest-check.md.
    """
    n = len(diff) + 1
    seam_set = {s for s in seam_diffs if 1 <= s <= n - 3}
    inner, seam = [], []
    for i in range(1, n - 2):
        nb = min(diff[i - 1], diff[i + 1]) + 1e-3
        entry = (float(diff[i] / nb), i + 1)
        (seam if i in seam_set else inner).append(entry)
    inner.sort(reverse=True)
    seam.sort(reverse=True)
    return inner, seam


def loudness(path):
    """Return (integrated LUFS or -inf for a silent track or None, peak dBFS or None)."""
    ffmpeg = shutil.which("ffmpeg")
    out = subprocess.run([ffmpeg, "-hide_banner", "-i", str(path),
                          "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True)
    text = out.stderr.decode("utf-8", "replace")
    il = re.findall(r"I:\s+(-inf|-?[\d.]+) LUFS", text)
    pk = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", text)
    il_v = None
    if il:
        il_v = -math.inf if il[-1] == "-inf" else float(il[-1])
    return il_v, (float(pk[-1]) if pk else None)


def grade(path, expect_frames=None, chunk=None):
    """Return (lines, fails, warns): printable report lines and verdict counts."""
    meta = probe(path)
    st = decode_stats(path)
    n, diff = st["n"], st["diff"]
    lines = [f"{Path(path).name}: {meta['w']}x{meta['h']} {meta['fps']:g} fps "
             f"{meta['duration']:.2f} s {meta['size'] / 1e6:.1f} MB"]
    fails = warns = 0

    def verdict(status, label, detail):
        nonlocal fails, warns
        if status == "FAIL":
            fails += 1
        elif status == "WARN":
            warns += 1
        lines.append(f"  {status:4}  {label}: {detail}")

    if expect_frames is not None:
        verdict("ok" if n == expect_frames else "FAIL", "frame count",
                f"{n} frames decoded, expected {expect_frames}")
    elif meta["frames"] and abs(n - meta["frames"]) > max(2, 0.01 * meta["frames"]):
        verdict("FAIL", "frame count",
                f"{n} frames decoded but the container declares {meta['frames']} "
                "(truncated file?)")
    else:
        lines.append(f"  info  frame count: {n} frames decoded (container says {meta['frames']})")

    dup = [int(i + 1) for i in np.nonzero(diff < DUP_EPS)[0]] if n > 1 else []
    verdict("ok" if not dup else "FAIL", "duplicate frames",
            "none" if not dup else f"{len(dup)} duplicates, first at frames {dup[:10]}")

    # A chunk seam at frame c is the transition diff[c-1] (the frame that completes
    # the previous chunk -> the first frame of the next one).
    seam_diffs = {c - 1 for c in range(chunk, n, chunk)} if chunk else set()
    inner, seam = jumps(diff, seam_diffs) if n > 3 else ([], [])

    def bad(entries):
        # f is the destination frame; its transition is diff[f-1], the previous
        # transition is diff[f-2]. A jump must rise from that previous transition:
        # a large diff that is smaller than its predecessor is a burst decaying,
        # not something popping in.
        return [(r, f) for r, f in entries
                if r >= JUMP_RATIO and diff[f - 1] >= JUMP_ABS
                and (f < 2 or diff[f - 1] >= diff[f - 2])]

    bad_inner = bad(inner)
    verdict("ok" if not bad_inner else "FAIL", "jumps inside the shot",
            "none flagged" if not bad_inner else
            ", ".join(f"frame {f} at {r:.1f}x its smaller neighbour" for r, f in bad_inner[:5]))
    if chunk:
        bad_seam = bad(seam)
        verdict("ok" if not bad_seam else "WARN", "jumps at chunk seams",
                "none flagged" if not bad_seam else
                ", ".join(f"frame {f} at {r:.1f}x" for r, f in bad_seam[:5]))
    if inner:
        top = ", ".join(f"{r:.1f}x at frame {f}" for r, f in inner[:3])
        lines.append(f"  info  largest inner diffs: {top}")

    dark, blown = st["dark"], st["blown"]
    verdict("ok" if dark <= DARK_MAX else "WARN", "dark share (luma < 16)",
            f"{dark * 100:.1f}%, warn over {DARK_MAX * 100:.0f}%")
    verdict("ok" if blown <= BLOWN_MAX else "WARN", "blown share (all channels > 250)",
            f"{blown * 100:.2f}%, warn over {BLOWN_MAX * 100:.0f}%")
    lines.append(f"  info  mean luma {st['frame_mean'].mean():.1f}")
    step = max(int(meta["fps"] * 2), 1)
    per = [f"{i / meta['fps']:.0f}s:{st['frame_mean'][i]:.0f}/{st['frame_dark'][i] * 100:.0f}%"
           for i in range(0, n, step)]
    lines.append("  info  luma / dark share every 2 s: " + " ".join(per))

    if meta["has_audio"]:
        il, pk = loudness(path)
        if il is None:
            lines.append("  info  audio present but loudness unreadable")
        elif il == -math.inf:
            verdict("WARN", "loudness", "the audio track is silent (-inf LUFS)")
        else:
            lo, hi = LUFS_RANGE
            verdict("ok" if lo <= il <= hi else "WARN", "loudness",
                    f"{il:.1f} LUFS integrated, peak "
                    f"{pk if pk is not None else '—'} dBFS, target {lo:g}..{hi:g} LUFS")
    else:
        lines.append("  info  no audio stream (loudness not graded)")

    lines.append(f"  verdict: {'FAIL' if fails else 'PASS'} ({fails} failed, {warns} warnings)")
    return lines, fails, warns


def main(argv=None):
    ap = argparse.ArgumentParser(description="Grade a finished CCL film from its mp4.")
    ap.add_argument("files", nargs="+")
    ap.add_argument("--expect-frames", type=int, default=None)
    ap.add_argument("--chunk", type=int, default=None,
                    help="render chunk length in frames; seam jumps are graded WARN")
    args = ap.parse_args(argv)
    fails = 0
    for p in args.files:
        lines, f, _ = grade(p, args.expect_frames, args.chunk)
        print("\n".join(lines))
        fails += f
    raise SystemExit(1 if fails else 0)


if __name__ == "__main__":
    main()
