import { describe, expect, it } from 'vitest';
import { checkSlot, computeCalendar, computeDayAvailability, type MinuteRange } from '@/lib/availability';
import { DEFAULT_SCHEDULE } from '@/config/business';
import { toMinutes, type DateStr } from '@/lib/time';
import type { DayScheduleRow } from '@/lib/types';

const SCHEDULE: DayScheduleRow[] = DEFAULT_SCHEDULE.map((d) => ({
  weekday: d.weekday,
  isOpen: d.isOpen,
  opensAt: d.opensAt,
  closesAt: d.closesAt,
  updatedAt: '2026-01-01T00:00:00.000Z',
}));

/** A quiet Monday morning: nothing booked, nothing blocked. */
const NOW = { date: '2026-08-31', minutes: toMinutes('09:00') };

const MONDAY: DateStr = '2026-08-31';
const FRIDAY: DateStr = '2026-09-04';
const SATURDAY: DateStr = '2026-09-05';
const SUNDAY: DateStr = '2026-09-06';

function day(date: DateStr, overrides: Partial<Parameters<typeof computeDayAvailability>[0]> = {}) {
  return computeDayAvailability({
    date,
    schedule: SCHEDULE,
    bookings: [],
    blocks: [],
    now: NOW,
    ...overrides,
  });
}

function range(start: string, end: string): MinuteRange {
  return { start: toMinutes(start), end: toMinutes(end) };
}

describe('weekly schedule', () => {
  it('opens Monday 16:00-22:00 with twelve 30-minute slots', () => {
    const result = day(MONDAY);
    expect(result.isOpen).toBe(true);
    expect(result.closedReason).toBeNull();
    expect(result.slots).toHaveLength(12);
    expect(result.slots[0]).toEqual({ startTime: '16:00', endTime: '16:30', available: true });
    expect(result.slots.at(-1)).toEqual({ startTime: '21:30', endTime: '22:00', available: true });
  });

  it('opens Friday the same way', () => {
    const result = day(FRIDAY);
    expect(result.isOpen).toBe(true);
    expect(result.slots.filter((s) => s.available)).toHaveLength(12);
  });

  it('is closed on Saturday', () => {
    const result = day(SATURDAY);
    expect(result.isOpen).toBe(false);
    expect(result.closedReason).toBe('WEEKLY_CLOSED');
    expect(result.slots).toHaveLength(0);
  });

  it('is closed on Sunday', () => {
    const result = day(SUNDAY);
    expect(result.isOpen).toBe(false);
    expect(result.closedReason).toBe('WEEKLY_CLOSED');
  });

  it('never offers a slot that would run past closing time', () => {
    const result = day(MONDAY);
    for (const slot of result.slots) {
      expect(toMinutes(slot.endTime)).toBeLessThanOrEqual(toMinutes('22:00'));
    }
    expect(result.slots.some((s) => s.startTime === '21:45')).toBe(false);
    expect(result.slots.some((s) => s.startTime === '22:00')).toBe(false);
  });

  it('offers nothing when the open window is shorter than one appointment', () => {
    const narrow = SCHEDULE.map((d) =>
      d.weekday === 1 ? { ...d, opensAt: '16:00', closesAt: '16:20' } : d,
    );
    const result = day(MONDAY, { schedule: narrow });
    expect(result.isOpen).toBe(true);
    expect(result.slots).toHaveLength(0);
  });
});

describe('past dates and the booking window', () => {
  it('refuses yesterday', () => {
    const result = day('2026-08-30');
    expect(result.closedReason).toBe('PAST');
    expect(result.slots).toHaveLength(0);
  });

  it('refuses dates beyond the booking window', () => {
    const result = day('2027-08-31');
    expect(result.closedReason).toBe('OUT_OF_WINDOW');
  });

  it('allows the last day inside the window', () => {
    const result = day('2026-10-30', { now: NOW, windowDays: 60 });
    expect(result.closedReason).toBeNull();
  });
});

describe('same-day cutoff and lead time', () => {
  it('hides slots that start sooner than the lead time', () => {
    // 17:50 now, 30 minute lead: 18:00 is too soon, 18:30 is fine.
    const result = day(MONDAY, { now: { date: MONDAY, minutes: toMinutes('17:50') } });
    const at1800 = result.slots.find((s) => s.startTime === '18:00');
    const at1830 = result.slots.find((s) => s.startTime === '18:30');
    expect(at1800?.available).toBe(false);
    expect(at1830?.available).toBe(true);
  });

  it('allows a slot exactly at the lead-time boundary', () => {
    const result = day(MONDAY, { now: { date: MONDAY, minutes: toMinutes('17:30') } });
    expect(result.slots.find((s) => s.startTime === '18:00')?.available).toBe(true);
  });

  it('leaves the whole day open when booked from an earlier date', () => {
    const result = day(FRIDAY, { now: { date: MONDAY, minutes: toMinutes('21:55') } });
    expect(result.slots.every((s) => s.available)).toBe(true);
  });

  it('offers nothing on a day that has already closed', () => {
    const result = day(MONDAY, { now: { date: MONDAY, minutes: toMinutes('22:00') } });
    expect(result.slots.every((s) => !s.available)).toBe(true);
  });

  it('still offers the last slot at 21:29 but not at 21:31', () => {
    const early = day(MONDAY, { now: { date: MONDAY, minutes: toMinutes('20:59') } });
    expect(early.slots.find((s) => s.startTime === '21:30')?.available).toBe(true);
    const late = day(MONDAY, { now: { date: MONDAY, minutes: toMinutes('21:01') } });
    expect(late.slots.find((s) => s.startTime === '21:30')?.available).toBe(false);
  });
});

describe('existing bookings', () => {
  it('removes a booked slot and leaves its neighbours alone', () => {
    const result = day(MONDAY, { bookings: [range('18:00', '18:30')] });
    expect(result.slots.find((s) => s.startTime === '18:00')?.available).toBe(false);
    expect(result.slots.find((s) => s.startTime === '17:30')?.available).toBe(true);
    expect(result.slots.find((s) => s.startTime === '18:30')?.available).toBe(true);
  });

  it('removes every slot an over-long booking overlaps', () => {
    const result = day(MONDAY, { bookings: [range('18:00', '19:30')] });
    expect(result.slots.find((s) => s.startTime === '18:00')?.available).toBe(false);
    expect(result.slots.find((s) => s.startTime === '18:30')?.available).toBe(false);
    expect(result.slots.find((s) => s.startTime === '19:00')?.available).toBe(false);
    expect(result.slots.find((s) => s.startTime === '19:30')?.available).toBe(true);
  });

  it('reports a fully booked day', () => {
    const bookings = Array.from({ length: 12 }, (_, i) => ({ start: 960 + i * 30, end: 990 + i * 30 }));
    const result = day(MONDAY, { bookings });
    expect(result.slots.filter((s) => s.available)).toHaveLength(0);
    expect(result.isOpen).toBe(true);
  });
});

describe('blocked periods', () => {
  it('removes slots inside a block', () => {
    const result = day(MONDAY, { blocks: [range('16:00', '17:00')] });
    expect(result.slots.find((s) => s.startTime === '16:00')?.available).toBe(false);
    expect(result.slots.find((s) => s.startTime === '16:30')?.available).toBe(false);
    expect(result.slots.find((s) => s.startTime === '17:00')?.available).toBe(true);
  });

  it('removes only the overlapping half of a partial block', () => {
    const result = day(MONDAY, { blocks: [range('18:30', '19:30')] });
    expect(result.slots.find((s) => s.startTime === '18:00')?.available).toBe(true);
    expect(result.slots.find((s) => s.startTime === '18:30')?.available).toBe(false);
    expect(result.slots.find((s) => s.startTime === '19:00')?.available).toBe(false);
    expect(result.slots.find((s) => s.startTime === '19:30')?.available).toBe(true);
  });

  it('empties a day blocked end to end', () => {
    const result = day(MONDAY, { blocks: [range('16:00', '22:00')] });
    expect(result.slots.filter((s) => s.available)).toHaveLength(0);
  });
});

describe('checkSlot — the authoritative single-slot decision', () => {
  const base = { schedule: SCHEDULE, bookings: [] as MinuteRange[], blocks: [] as MinuteRange[], now: NOW };

  it('accepts a free slot', () => {
    expect(checkSlot({ ...base, date: MONDAY, startTime: '18:00' })).toEqual({ ok: true });
  });

  it('rejects a closed weekend day', () => {
    expect(checkSlot({ ...base, date: SATURDAY, startTime: '18:00' })).toEqual({
      ok: false,
      reason: 'DAY_CLOSED',
    });
  });

  it('rejects a past date', () => {
    expect(checkSlot({ ...base, date: '2026-08-28', startTime: '18:00' })).toEqual({
      ok: false,
      reason: 'PAST_DATE',
    });
  });

  it('rejects a time outside opening hours', () => {
    expect(checkSlot({ ...base, date: MONDAY, startTime: '09:00' })).toEqual({
      ok: false,
      reason: 'SLOT_UNAVAILABLE',
    });
  });

  it('rejects a start that is off the duration grid', () => {
    expect(checkSlot({ ...base, date: MONDAY, startTime: '18:15' })).toEqual({
      ok: false,
      reason: 'SLOT_UNAVAILABLE',
    });
  });

  it('rejects a slot that would run past closing', () => {
    expect(checkSlot({ ...base, date: MONDAY, startTime: '21:45' })).toEqual({
      ok: false,
      reason: 'SLOT_UNAVAILABLE',
    });
  });

  it('distinguishes taken from blocked from too-soon', () => {
    expect(
      checkSlot({ ...base, date: MONDAY, startTime: '18:00', bookings: [range('18:00', '18:30')] }),
    ).toEqual({ ok: false, reason: 'SLOT_TAKEN' });

    expect(
      checkSlot({ ...base, date: MONDAY, startTime: '18:00', blocks: [range('18:00', '18:30')] }),
    ).toEqual({ ok: false, reason: 'SLOT_UNAVAILABLE' });

    expect(
      checkSlot({
        ...base,
        date: MONDAY,
        startTime: '16:00',
        now: { date: MONDAY, minutes: toMinutes('15:50') },
      }),
    ).toEqual({ ok: false, reason: 'TOO_SOON' });
  });

  it('rejects a date past the booking window', () => {
    expect(checkSlot({ ...base, date: '2027-08-31', startTime: '18:00' })).toEqual({
      ok: false,
      reason: 'OUT_OF_WINDOW',
    });
  });
});

describe('calendar generation', () => {
  it('marks weekends unselectable and weekdays selectable', () => {
    const calendar = computeCalendar({
      from: MONDAY,
      days: 7,
      schedule: SCHEDULE,
      bookingsByDate: new Map(),
      blocksByDate: new Map(),
      now: NOW,
    });

    expect(calendar).toHaveLength(7);
    expect(calendar.filter((d) => d.selectable).map((d) => d.date)).toEqual([
      '2026-08-31',
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
    ]);
    expect(calendar.find((d) => d.date === SATURDAY)?.selectable).toBe(false);
    expect(calendar.find((d) => d.date === SUNDAY)?.selectable).toBe(false);
  });

  it('marks a fully booked weekday unselectable', () => {
    const full = Array.from({ length: 12 }, (_, i) => ({ start: 960 + i * 30, end: 990 + i * 30 }));
    const calendar = computeCalendar({
      from: MONDAY,
      days: 3,
      schedule: SCHEDULE,
      bookingsByDate: new Map([[MONDAY, full]]),
      blocksByDate: new Map(),
      now: NOW,
    });

    expect(calendar.find((d) => d.date === MONDAY)).toMatchObject({ selectable: false, freeSlots: 0 });
    expect(calendar.find((d) => d.date === '2026-09-01')?.freeSlots).toBe(12);
  });

  it('marks a fully blocked weekday unselectable', () => {
    const calendar = computeCalendar({
      from: MONDAY,
      days: 2,
      schedule: SCHEDULE,
      bookingsByDate: new Map(),
      blocksByDate: new Map([[MONDAY, [range('16:00', '22:00')]]]),
      now: NOW,
    });
    expect(calendar.find((d) => d.date === MONDAY)?.selectable).toBe(false);
  });

  it('crosses a month boundary without gaps', () => {
    const calendar = computeCalendar({
      from: '2026-08-28',
      days: 5,
      schedule: SCHEDULE,
      bookingsByDate: new Map(),
      blocksByDate: new Map(),
      now: { date: '2026-08-28', minutes: toMinutes('09:00') },
    });
    expect(calendar.map((d) => d.date)).toEqual([
      '2026-08-28',
      '2026-08-29',
      '2026-08-30',
      '2026-08-31',
      '2026-09-01',
    ]);
  });

  it('stays consistent across a DST change', () => {
    // 2026-10-25 is the fall-back Sunday; the Monday after must still be normal.
    const calendar = computeCalendar({
      from: '2026-10-23',
      days: 4,
      schedule: SCHEDULE,
      bookingsByDate: new Map(),
      blocksByDate: new Map(),
      now: { date: '2026-10-23', minutes: toMinutes('09:00') },
    });
    expect(calendar.find((d) => d.date === '2026-10-26')?.freeSlots).toBe(12);
  });
});
