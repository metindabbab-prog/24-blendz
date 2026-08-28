import { describe, expect, it } from 'vitest';
import {
  addDays,
  compareDateTime,
  daysBetween,
  formatDateLongSv,
  fromMinutes,
  isValidDateStr,
  isValidTimeStr,
  nowInZone,
  rangesOverlap,
  toIcsUtcStamp,
  toMinutes,
  utcToZoned,
  weekdayOf,
  zonedToUtc,
} from '@/lib/time';

const TZ = 'Europe/Stockholm';

describe('date and time parsing', () => {
  it('accepts real dates and rejects impossible ones', () => {
    expect(isValidDateStr('2026-08-29')).toBe(true);
    expect(isValidDateStr('2028-02-29')).toBe(true); // leap year
    expect(isValidDateStr('2026-02-29')).toBe(false); // not a leap year
    expect(isValidDateStr('2026-02-30')).toBe(false);
    expect(isValidDateStr('2026-13-01')).toBe(false);
    expect(isValidDateStr('2026-8-29')).toBe(false);
    expect(isValidDateStr('')).toBe(false);
    expect(isValidDateStr(null)).toBe(false);
  });

  it('accepts 24h times and rejects malformed ones', () => {
    expect(isValidTimeStr('16:00')).toBe(true);
    expect(isValidTimeStr('00:00')).toBe(true);
    expect(isValidTimeStr('23:59')).toBe(true);
    expect(isValidTimeStr('24:00')).toBe(false);
    expect(isValidTimeStr('16:60')).toBe(false);
    expect(isValidTimeStr('6:00')).toBe(false);
  });

  it('round-trips minutes', () => {
    expect(toMinutes('16:00')).toBe(960);
    expect(toMinutes('22:00')).toBe(1320);
    expect(fromMinutes(960)).toBe('16:00');
    expect(fromMinutes(1345)).toBe('22:25');
  });
});

describe('calendar arithmetic', () => {
  it('rolls over months', () => {
    expect(addDays('2026-08-31', 1)).toBe('2026-09-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('rolls over years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('handles leap days', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
  });

  it('counts days across a DST boundary as whole days', () => {
    // Sweden springs forward on 2026-03-29 and falls back on 2026-10-25.
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
    expect(daysBetween('2026-08-29', '2026-08-29')).toBe(0);
    expect(daysBetween('2026-08-29', '2026-08-28')).toBe(-1);
  });

  it('reports the right weekday regardless of host timezone', () => {
    expect(weekdayOf('2026-08-29')).toBe(6); // Saturday
    expect(weekdayOf('2026-08-30')).toBe(0); // Sunday
    expect(weekdayOf('2026-08-31')).toBe(1); // Monday
    expect(weekdayOf('2026-09-04')).toBe(5); // Friday
  });
});

describe('timezone conversion', () => {
  it('uses CEST (+02:00) in summer', () => {
    expect(zonedToUtc('2026-08-29', '18:00', TZ).toISOString()).toBe('2026-08-29T16:00:00.000Z');
  });

  it('uses CET (+01:00) in winter', () => {
    expect(zonedToUtc('2026-01-16', '18:00', TZ).toISOString()).toBe('2026-01-16T17:00:00.000Z');
  });

  it('resolves the spring-forward day correctly', () => {
    // 2026-03-29: clocks jump 02:00 -> 03:00. An evening booking is CEST.
    expect(zonedToUtc('2026-03-29', '18:00', TZ).toISOString()).toBe('2026-03-29T16:00:00.000Z');
    // The day before is still CET.
    expect(zonedToUtc('2026-03-28', '18:00', TZ).toISOString()).toBe('2026-03-28T17:00:00.000Z');
  });

  it('resolves the fall-back day correctly', () => {
    // 2026-10-25: clocks go 03:00 -> 02:00. Evening is CET.
    expect(zonedToUtc('2026-10-25', '18:00', TZ).toISOString()).toBe('2026-10-25T17:00:00.000Z');
    expect(zonedToUtc('2026-10-24', '18:00', TZ).toISOString()).toBe('2026-10-24T16:00:00.000Z');
  });

  it('round-trips wall-clock through UTC and back', () => {
    for (const date of ['2026-01-16', '2026-03-29', '2026-06-15', '2026-10-25', '2026-12-31']) {
      for (const time of ['16:00', '18:30', '21:30']) {
        const zoned = utcToZoned(zonedToUtc(date, time, TZ), TZ);
        expect(`${zoned.date} ${zoned.time}`).toBe(`${date} ${time}`);
      }
    }
  });

  it('reads the current wall-clock in the salon timezone, not the host one', () => {
    // 2026-08-29T14:05Z is 16:05 in Stockholm (CEST).
    const now = nowInZone(TZ, new Date('2026-08-29T14:05:00.000Z'));
    expect(now.date).toBe('2026-08-29');
    expect(now.time).toBe('16:05');
    expect(now.minutes).toBe(965);
  });

  it('handles a UTC instant that falls on the previous Stockholm day', () => {
    // 23:30Z on the 28th is 01:30 on the 29th in Stockholm.
    const now = nowInZone(TZ, new Date('2026-08-28T23:30:00.000Z'));
    expect(now.date).toBe('2026-08-29');
    expect(now.time).toBe('01:30');
  });

  it('formats an ICS stamp in UTC', () => {
    expect(toIcsUtcStamp(new Date('2026-08-29T16:00:00.000Z'))).toBe('20260829T160000Z');
  });
});

describe('comparison helpers', () => {
  it('orders date-time pairs', () => {
    expect(compareDateTime('2026-08-29', '18:00', '2026-08-30', '09:00')).toBe(-1);
    expect(compareDateTime('2026-08-29', '18:00', '2026-08-29', '17:00')).toBe(1);
    expect(compareDateTime('2026-08-29', '18:00', '2026-08-29', '18:00')).toBe(0);
  });

  it('detects half-open range overlap', () => {
    expect(rangesOverlap(960, 990, 990, 1020)).toBe(false); // touching, not overlapping
    expect(rangesOverlap(960, 990, 980, 1010)).toBe(true);
    expect(rangesOverlap(960, 1020, 980, 1000)).toBe(true); // fully contained
  });
});

describe('Swedish formatting', () => {
  it('writes long dates', () => {
    expect(formatDateLongSv('2026-08-29')).toBe('Lördag 29 augusti');
    expect(formatDateLongSv('2026-01-05')).toBe('Måndag 5 januari');
  });
});
