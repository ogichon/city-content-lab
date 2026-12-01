// GENERATED TABLE — baked by hand from the official sources cited
// below during the EXP-040 implementation session (2026-12-02);
// do not edit a day without re-checking its source. EXP-040
// 『二色だけ』: one real month of Tokyo Skytree's lighting calendar
// drives the piece. This module is the calendar itself — the
// piece's factual claim — so its provenance is fixed here, in the
// module header, as EXP-040.md requires.
//
// PROVENANCE
//   Source: 東京スカイツリー公式サイト ライティング情報
//     https://www.tokyo-skytree.jp/enjoy/lighting/
//     (the official schedule page; URL string verified verbatim
//     against the official announcement text and the page itself)
//   Retrieved: 2026-12-02 (JST)
//   Month baked: 2026年10月 (31 days)
//   The official schedule is subject to change without notice
//   (the page's own caveat); this table is the official schedule
//   for October 2026 as established at the retrieval date.
//
// HOW THE DAYS WERE ESTABLISHED (the page is a day-carousel whose
// text carries no per-day date labels for past months, so the
// month was reconstructed from primary announcements plus the
// official rotation, and cross-checked — full record in
// EXP-040.md):
//   RESIDUAL UNCERTAINTY: two weak counter-indications stand
//   against the reconstruction — a photo report suggesting
//   2026-10-05 looked blue-white (Iki) where this table says
//   Nobori, and a ward photo suggesting 2026-10-15 looked purple
//   (Miyabi) where this table says Iki. Neither could be excluded
//   (the first may be the post-sunset white "shiro-muku" phase;
//   the second's photo date is unverified); the anchor supported
//   by the official page and three dated records was preferred.
//   If new official information surfaces, correct the table.
//   - Regular days: the three regular lightings 粋 (Iki) / 雅
//     (Miyabi) / 幟 (Nobori) rotate daily in that order (official
//     structure page: the three are "illuminated alternately each
//     day"). The rotation is a pure function of the calendar date
//     and advances through special days. Anchor: the official
//     schedule page's 2026-12-02 (retrieval day) regular lighting
//     is 粋. Cross-checks that agree with this anchor: a dated
//     2026-11-24 recording of the post-special slot names 雅; a
//     2026-11-27 22:00 post names 雅; a dated 2026-10-23 photo
//     record shows the amber/orange of 幟. Counting back from the
//     anchor gives 2026-10-01 = 雅 (overridden that day, below).
//   - Special days (kind "other", real name as published):
//       2026-10-01 ピンクリボン特別ライティング — Estée Lauder
//         Companies' Breast Cancer Campaign; Skytree lit pink
//         18:00-24:00 (organiser's official campaign release;
//         official Skytree announcement).
//       2026-10-28 ソラカラちゃん特別ライティング — the official
//         character's birthday special lighting (official
//         announcement graphic, dated 2026.10.28).
//       2026-10-29 / 2026-10-31 ハロウィン特別ライティング —
//         『ムーンライト・ハロウィン』 and 『スマイルパンプキン』
//         alternating ~every 2.5 min, 17:45-24:00 (official
//         DISCOVER AUTUMN release + official Skytree posts).
//     Swept and found NOT to touch Skytree in October 2026:
//     World Mental Health Day (Oct 10 — Tokyo Tower / TMGB /
//     bridges only), GREEN×EXPO 2027 (Sep 15 / Dec 9 / Mar 19
//     only), the DISCOVER AUTUMN moon-viewing (an observation
//     event, no lighting change announced).
//   - 幟 days are kind "other" with name "幟" (EXP-040.md): the
//     piece draws them dark like the specials, and the caption
//     names the real lighting.
//
// MONTH SELECTION (EXP-040.md's pre-registered rule: 粋 >= 8,
// 雅 >= 8, 幟+special >= 2, specials <= 25% of the month):
//   October 2026 — 粋 10 / 雅 8 / other 13 （幟 9 + special 4 =
//   12.9% special) — COMPLIANT. December 2026, November 2026 and
//   September 2026 were evaluated and are non-compliant (the
//   evaluation table is in EXP-040.md).

export type LightingDayKind = "iki" | "miyabi" | "other";

export interface LightingDay {
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** iki = 粋 day (full portrait), miyabi = 雅 day (tower stratum
   *  only), other = 幟 or a special lighting (drawn dark). */
  kind: LightingDayKind;
  /** The day's real lighting name as published — present on
   *  every "other" day （幟 days carry "幟"). */
  name?: string;
}

export const LIGHTING_CALENDAR_META = {
  source: "東京スカイツリー公式サイト ライティング情報",
  sourceUrl: "https://www.tokyo-skytree.jp/enjoy/lighting/",
  retrieved: "2026-12-02",
  year: 2026,
  month: 10,
  daysInMonth: 31,
  counts: { iki: 10, miyabi: 8, other: 13 },
};

export const LIGHTING_CALENDAR_2026_10: LightingDay[] = [
  { date: "2026-10-01", kind: "other", name: "ピンクリボン特別ライティング" },
  { date: "2026-10-02", kind: "other", name: "幟" },
  { date: "2026-10-03", kind: "iki" },
  { date: "2026-10-04", kind: "miyabi" },
  { date: "2026-10-05", kind: "other", name: "幟" },
  { date: "2026-10-06", kind: "iki" },
  { date: "2026-10-07", kind: "miyabi" },
  { date: "2026-10-08", kind: "other", name: "幟" },
  { date: "2026-10-09", kind: "iki" },
  { date: "2026-10-10", kind: "miyabi" },
  { date: "2026-10-11", kind: "other", name: "幟" },
  { date: "2026-10-12", kind: "iki" },
  { date: "2026-10-13", kind: "miyabi" },
  { date: "2026-10-14", kind: "other", name: "幟" },
  { date: "2026-10-15", kind: "iki" },
  { date: "2026-10-16", kind: "miyabi" },
  { date: "2026-10-17", kind: "other", name: "幟" },
  { date: "2026-10-18", kind: "iki" },
  { date: "2026-10-19", kind: "miyabi" },
  { date: "2026-10-20", kind: "other", name: "幟" },
  { date: "2026-10-21", kind: "iki" },
  { date: "2026-10-22", kind: "miyabi" },
  { date: "2026-10-23", kind: "other", name: "幟" },
  { date: "2026-10-24", kind: "iki" },
  { date: "2026-10-25", kind: "miyabi" },
  { date: "2026-10-26", kind: "other", name: "幟" },
  { date: "2026-10-27", kind: "iki" },
  { date: "2026-10-28", kind: "other", name: "ソラカラちゃん特別ライティング" },
  { date: "2026-10-29", kind: "other", name: "ハロウィン特別ライティング『ムーンライト・ハロウィン』『スマイルパンプキン』" },
  { date: "2026-10-30", kind: "iki" },
  { date: "2026-10-31", kind: "other", name: "ハロウィン特別ライティング『ムーンライト・ハロウィン』『スマイルパンプキン』" },
];
