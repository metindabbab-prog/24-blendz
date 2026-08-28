/**
 * Database-backed availability. Thin on purpose: it loads rows and hands them
 * to the pure engine in `availability.ts`, so the rules live in one place and
 * the API, the admin dashboard and the booking transaction all agree.
 */

import { BOOKING_WINDOW_DAYS, TIMEZONE } from '@/config/business';
import { computeCalendar, computeDayAvailability } from '@/lib/availability';
import { groupBlocksByDate, listBlocksForDate, listBlocksInRange, toMinuteRanges as blockRanges } from '@/lib/blocks';
import {
  groupBookingsByDate,
  listActiveBookingsForDate,
  listActiveBookingsInRange,
  toMinuteRanges as bookingRanges,
} from '@/lib/bookings';
import { getSchedule } from '@/lib/schedule';
import { addDays, nowInZone, type DateStr } from '@/lib/time';
import type { CalendarDay, DayAvailability } from '@/lib/types';

export async function getDayAvailability(
  date: DateStr,
  options: { now?: Date } = {},
): Promise<DayAvailability> {
  const now = nowInZone(TIMEZONE, options.now ?? new Date());

  // Independent reads, so they overlap rather than queue.
  const [schedule, bookings, blocks] = await Promise.all([
    getSchedule(),
    listActiveBookingsForDate(date),
    listBlocksForDate(date),
  ]);

  return computeDayAvailability({
    date,
    schedule,
    bookings: bookingRanges(bookings),
    blocks: blockRanges(blocks),
    now: { date: now.date, minutes: now.minutes },
  });
}

export async function getCalendar(
  options: { from?: DateStr; days?: number; now?: Date } = {},
): Promise<CalendarDay[]> {
  const now = nowInZone(TIMEZONE, options.now ?? new Date());
  const from = options.from ?? now.date;
  const days = options.days ?? BOOKING_WINDOW_DAYS + 1;
  const to = addDays(from, days - 1);

  const [schedule, bookings, blocks] = await Promise.all([
    getSchedule(),
    listActiveBookingsInRange(from, to),
    listBlocksInRange(from, to),
  ]);

  return computeCalendar({
    from,
    days,
    schedule,
    bookingsByDate: groupBookingsByDate(bookings),
    blocksByDate: groupBlocksByDate(blocks),
    now: { date: now.date, minutes: now.minutes },
  });
}

/** The first date that still has a free slot, or null when the window is full. */
export async function firstAvailableDate(options: { now?: Date } = {}): Promise<DateStr | null> {
  const calendar = await getCalendar(options);
  return calendar.find((day) => day.selectable)?.date ?? null;
}
