/**
 * Timezone-correct date/time primitives, built on Intl only (no date library).
 *
 * Vocabulary used across the codebase:
 *   DateStr  — a calendar date in the salon timezone,   "YYYY-MM-DD"
 *   TimeStr  — a wall-clock time in the salon timezone, "HH:mm"
 *
 * Every conversion between wall-clock and absolute instants goes through here,
 * so DST transitions are handled in exactly one place.
 */

import { MONTH_NAMES_SV, TIMEZONE, WEEKDAY_NAMES_SV, type WeekdayIndex } from '@/config/business';

export type DateStr = string;
export type TimeStr = string;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidDateStr(value: unknown): value is DateStr {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  // Reject impossible dates such as 2026-02-30 by round-tripping through UTC.
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d;
}

export function isValidTimeStr(value: unknown): value is TimeStr {
  return typeof value === 'string' && TIME_RE.test(value);
}

/** "HH:mm" -> minutes since midnight. */
export function toMinutes(time: TimeStr): number {
  const [h, m] = time.split(':').map(Number) as [number, number];
  return h * 60 + m;
}

/** Minutes since midnight -> "HH:mm". Values past 24h wrap, for display safety. */
export function fromMinutes(minutes: number): TimeStr {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Weekday of a calendar date. Anchored at UTC so it never shifts with the host timezone. */
export function weekdayOf(date: DateStr): WeekdayIndex {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() as WeekdayIndex;
}

function formatUtcAsDateStr(instant: Date): DateStr {
  return `${instant.getUTCFullYear()}-${String(instant.getUTCMonth() + 1).padStart(2, '0')}-${String(
    instant.getUTCDate(),
  ).padStart(2, '0')}`;
}

/** Calendar arithmetic on DateStr. Handles month and year rollover. */
export function addDays(date: DateStr, days: number): DateStr {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return formatUtcAsDateStr(new Date(Date.UTC(y, m - 1, d + days)));
}

/** Whole days from `a` to `b` (b - a). Both are calendar dates, so DST never matters. */
export function daysBetween(a: DateStr, b: DateStr): number {
  const [ay, am, ad] = a.split('-').map(Number) as [number, number, number];
  const [by, bm, bd] = b.split('-').map(Number) as [number, number, number];
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const parts = partsFormatter(timeZone).formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((p) => p.type === type);
    return found ? Number(found.value) : 0;
  };
  // Some engines render midnight as hour "24"; normalize it.
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour') % 24,
    minute: read('minute'),
    second: read('second'),
  };
}

/** Milliseconds that `timeZone` is ahead of UTC at the given instant. */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const p = zonedParts(instant, timeZone);
  const asIfUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  // Compare against a whole-second instant so sub-second noise cannot leak in.
  return asIfUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * Wall-clock in `timeZone` -> absolute instant.
 *
 * Resolved iteratively: the first guess uses the offset at the naive instant,
 * the second uses the offset at that corrected instant. Two passes settle every
 * real-world zone, including both DST transition days.
 */
export function zonedToUtc(date: DateStr, time: TimeStr, timeZone: string = TIMEZONE): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, min] = time.split(':').map(Number) as [number, number];
  const naive = Date.UTC(y, m - 1, d, h, min, 0);

  let instant = naive - zoneOffsetMs(new Date(naive), timeZone);
  instant = naive - zoneOffsetMs(new Date(instant), timeZone);
  return new Date(instant);
}

/** Absolute instant -> wall-clock in `timeZone`. */
export function utcToZoned(
  instant: Date,
  timeZone: string = TIMEZONE,
): { date: DateStr; time: TimeStr; weekday: WeekdayIndex; minutes: number } {
  const p = zonedParts(instant, timeZone);
  const date = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  const time = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  return { date, time, weekday: weekdayOf(date), minutes: p.hour * 60 + p.minute };
}

/** "Right now", as the salon experiences it. */
export function nowInZone(timeZone: string = TIMEZONE, now: Date = new Date()) {
  return utcToZoned(now, timeZone);
}

/** Chronological comparison of one (date, time) pair against another. */
export function compareDateTime(aDate: DateStr, aTime: TimeStr, bDate: DateStr, bTime: TimeStr): number {
  if (aDate !== bDate) return aDate < bDate ? -1 : 1;
  if (aTime === bTime) return 0;
  return toMinutes(aTime) < toMinutes(bTime) ? -1 : 1;
}

/** Do [aStart, aEnd) and [bStart, bEnd) overlap? Minute values within one calendar day. */
export function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/* ------------------------------------------------------------------ */
/* Swedish formatting                                                  */
/* ------------------------------------------------------------------ */

/** "Fredag 29 augusti" */
export function formatDateLongSv(date: DateStr): string {
  const [, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${WEEKDAY_NAMES_SV[weekdayOf(date)]} ${d} ${MONTH_NAMES_SV[m - 1]!.toLowerCase()}`;
}

/** "29 augusti 2026" */
export function formatDateWithYearSv(date: DateStr): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${d} ${MONTH_NAMES_SV[m - 1]!.toLowerCase()} ${y}`;
}

/** "Fre 29 aug" — compact, for dense admin lists. */
export function formatDateShortSv(date: DateStr): string {
  const [, m, d] = date.split('-').map(Number) as [number, number, number];
  const weekday = WEEKDAY_NAMES_SV[weekdayOf(date)]!.slice(0, 3);
  return `${weekday} ${d} ${MONTH_NAMES_SV[m - 1]!.toLowerCase().slice(0, 3)}`;
}

/** ICS-style UTC stamp: 20260829T160000Z */
export function toIcsUtcStamp(instant: Date): string {
  return `${instant.getUTCFullYear()}${String(instant.getUTCMonth() + 1).padStart(2, '0')}${String(
    instant.getUTCDate(),
  ).padStart(2, '0')}T${String(instant.getUTCHours()).padStart(2, '0')}${String(
    instant.getUTCMinutes(),
  ).padStart(2, '0')}${String(instant.getUTCSeconds()).padStart(2, '0')}Z`;
}
