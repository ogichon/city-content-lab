// GENERATED TABLE — baked by hand from the official sources cited
// below during the EXP-045 implementation session (2026-12-02);
// do not edit a day without re-checking its source. EXP-045
// 『都庁の暦』: one real month of the Tokyo Metropolitan
// Government Building's special light-up calendar drives the
// piece. This module is the calendar itself — the piece's
// factual claim — so its provenance is fixed here, in the module
// header, as EXP-045.md requires.
//
// PROVENANCE
//   Source: 東京都公式サイト とちょうダイアリー
//   「都庁舎ライトアップ新着一覧」
//     https://www.koho.metro.tokyo.lg.jp/diary/oshirase/light-up.html
//   and its archive 「これまでの都庁舎内のお知らせ」
//     https://www.koho.metro.tokyo.lg.jp/diary/oshirase/index.html
//   (monthly pages .../diary/oshirase/YYYY/MM/index.html; entries
//   are filed by ANNOUNCEMENT month, not implementation month).
//   Retrieved: 2026-12-02 (JST)
//   Month baked: 2025年10月 (31 days). Every programme below was
//   verified on its own official entry page (URLs in EXP-045.md):
//   period, colour (as published words) and time slots.
//
// WHAT A DAY'S STATE MEANS (the DATA PARTIAL adaptation,
// EXP-045.md): the diary announces DATED SPECIAL PROGRAMMES for
// the First Building （都庁第一本庁舎）. A day is "special" when
// at least one dated programme covers it; a day is "none" when
// the diary carries no dated programme for it. "none" is a
// statement about the RECORD, never about the real building's
// night: on ordinary nights the building carries the TOKYO
// Night & Light projection mapping, and a standing Ukraine-
// colours light-up has run nightly since 2022-02-28 (a late
// slot, e.g. 21:45-23:00 in December 2026, time-shared with the
// special programmes; official entry
// .../diary/oshirase/2022/02/28/02.html, page updated
// 2026-12-01). The Ukraine light-up is NOT a dated programme —
// it does not vary by day, so it cannot drive a calendar and is
// excluded from the classification; the piece's captions say
// 記録がない (no record) on "none" days, never 消灯.
//
// HOW THE DAYS WERE ESTABLISHED
//   - All monthly archive pages for 2024/12-2026/11 were swept;
//     programme periods were read from the entry titles, and
//     every programme touching October 2025 was then verified
//     on its entry page (period / colour / slots / exclusions).
//   - Overlaps: in October 2025 the multi-programme days are
//     officially TIME-SHARED in complementary slots, verified
//     on the entry pages — Oct 9-13: 世界メンタルヘルスデー
//     (17:30-19:25) and Baby Loss Awareness Week (19:45-21:25)
//     swap the early/late slots day by day; Oct 15: Baby Loss
//     (17:30-19:25) hands over to the Deaflympics programme
//     (19:45-23:00). A day's programmes are therefore ALL named
//     in the caption; none is suppressed.
//   - The piece classifies DAYS, not evening slots: intra-day
//     times (and the projection-mapping exclusions every entry
//     carries) are recorded in EXP-045.md but not modelled.
//   RESIDUAL UNCERTAINTY: the table is the official
//   announcements as published and retrieved on 2026-12-02.
//   Announcements are the citable record of the schedule; a
//   programme's actual appearance on a given evening (weather,
//   short-notice change) is beyond the record, exactly as with
//   EXP-040's Skytree table. If new official information
//   surfaces, correct the table.
//
// MONTH SELECTION (EXP-045.md's pre-registered rule: special
// days >= 10, no-record days >= 7, distinct programmes >= 3 —
// both states must be real presences in the loop):
//   October 2025 — special 16 / none 15 / programmes 6 —
//   COMPLIANT and adopted: all six programmes entry-verified,
//   no spill-over programme from a neighbouring month.
//   Evaluated and non-compliant: 2025-03 (29/2), 2025-09 (30/0),
//   2026-09 (25/5), 2026-11 (25/5). October 2026 (14/17, 4
//   programmes) also passes the thresholds but carries a
//   spill-over run (Oct 1-4 is the tail of a September
//   announcement) and fewer programmes; the full evaluation
//   table is in EXP-045.md.

export type TochoDayKind = "special" | "none";

export interface TochoProgramme {
  /** The programme's real name as published. */
  name: string;
  /** The light-up colour as published words — captions and
   *  this table only; never drawn as a pixel colour. */
  colour: string;
}

export interface TochoDay {
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** special = at least one dated special light-up programme
   *  covers the day (the tower stratum lights); none = the
   *  diary carries no dated programme for the day (nothing
   *  lights; the caption says so honestly). */
  kind: TochoDayKind;
  /** The day's real programmes — present on every "special"
   *  day; more than one when the evening is officially
   *  time-shared. */
  programmes?: TochoProgramme[];
}

export const TOCHO_CALENDAR_META = {
  source: "東京都公式サイト とちょうダイアリー「都庁舎ライトアップ新着一覧」",
  sourceUrl: "https://www.koho.metro.tokyo.lg.jp/diary/oshirase/light-up.html",
  retrieved: "2026-12-02",
  year: 2025,
  month: 10,
  daysInMonth: 31,
  counts: { special: 16, none: 15 },
};

const CP = { name: "世界脳性まひの日", colour: "グリーン" };
const MH = { name: "世界メンタルヘルスデー", colour: "シルバーとグリーン" };
const BL = { name: "Baby Loss Awareness Week", colour: "ピンク＆ブルー" };
const DF = { name: "東京2025デフリンピック開催1カ月前記念", colour: "さくら色" };
const GR = { name: "グリーンリボンデー", colour: "緑色" };
const ST = { name: "脳卒中月間", colour: "青色" };

export const TOCHO_CALENDAR_2025_10: TochoDay[] = [
  { date: "2025-10-01", kind: "none" },
  { date: "2025-10-02", kind: "none" },
  { date: "2025-10-03", kind: "none" },
  { date: "2025-10-04", kind: "none" },
  { date: "2025-10-05", kind: "none" },
  { date: "2025-10-06", kind: "special", programmes: [CP] },
  { date: "2025-10-07", kind: "special", programmes: [MH] },
  { date: "2025-10-08", kind: "special", programmes: [MH] },
  { date: "2025-10-09", kind: "special", programmes: [MH, BL] },
  { date: "2025-10-10", kind: "special", programmes: [MH, BL] },
  { date: "2025-10-11", kind: "special", programmes: [MH, BL] },
  { date: "2025-10-12", kind: "special", programmes: [MH, BL] },
  { date: "2025-10-13", kind: "special", programmes: [MH, BL] },
  { date: "2025-10-14", kind: "special", programmes: [BL] },
  { date: "2025-10-15", kind: "special", programmes: [BL, DF] },
  { date: "2025-10-16", kind: "special", programmes: [GR] },
  { date: "2025-10-17", kind: "none" },
  { date: "2025-10-18", kind: "none" },
  { date: "2025-10-19", kind: "none" },
  { date: "2025-10-20", kind: "special", programmes: [ST] },
  { date: "2025-10-21", kind: "special", programmes: [ST] },
  { date: "2025-10-22", kind: "special", programmes: [ST] },
  { date: "2025-10-23", kind: "special", programmes: [ST] },
  { date: "2025-10-24", kind: "special", programmes: [ST] },
  { date: "2025-10-25", kind: "none" },
  { date: "2025-10-26", kind: "none" },
  { date: "2025-10-27", kind: "none" },
  { date: "2025-10-28", kind: "none" },
  { date: "2025-10-29", kind: "none" },
  { date: "2025-10-30", kind: "none" },
  { date: "2025-10-31", kind: "none" },
];
