/**
 * The availability engine.
 *
 * `computeDayAvailability` is deliberately pure: it takes the schedule, the
 * existing bookings, the blocked periods and the current time as arguments and
 * returns slots. No database, no `new Date()`. That is what makes every rule in
 * here — closing time, lead time, DST, fully booked days — directly testable.
 *
 * The client never runs this logic to decide what is bookable. It renders what
 * the server returned, and the server re-runs the same checks inside the
 * booking transaction.
 */

import { BOOKING_WINDOW_DAYS, MINIMUM_LEAD_MINUTES, SERVICE, TIMEZONE } from '@/config/business';
import { addDays, daysBetween, fromMinutes, rangesOverlap, toMinutes, weekdayOf, type DateStr } from '@/lib/time';
import type { CalendarDay, DayAvailability, DayScheduleRow, Slot } from '@/lib/types';

/** A closed time range within a single day, in minutes since midnight. */
export type MinuteRange = { start: number; end: number };

export type AvailabilityInput = {
  date: DateStr;
  /** All seven weekday rows; only the matching one is used. */
  schedule: readonly DayScheduleRow[];
  /** Slot-holding bookings on `date`. */
  bookings: readonly MinuteRange[];
  /** Blocked periods on `date`. */
  blocks: readonly MinuteRange[];
  /** Current wall-clock in the salon timezone. */
  now: { date: DateStr; minutes: number };
  durationMinutes?: number;
  leadMinutes?: number;
  windowDays?: number;
  timezone?: string;
};

export function computeDayAvailability(input: AvailabilityInput): DayAvailability {
  const {
    date,
    schedule,
    bookings,
    blocks,
    now,
    durationMinutes = SERVICE.durationMinutes,
    leadMinutes = MINIMUM_LEAD_MINUTES,
    windowDays = BOOKING_WINDOW_DAYS,
    timezone = TIMEZONE,
  } = input;

  const day = schedule.find((row) => row.weekday === weekdayOf(date));
  const base = {
    date,
    timezone,
    slots: [] as Slot[],
    opensAt: day?.opensAt ?? null,
    closesAt: day?.closesAt ?? null,
  };

  const offset = daysBetween(now.date, date);
  if (offset < 0) {
    return { ...base, isOpen: false, closedReason: 'PAST', opensAt: null, closesAt: null };
  }
  if (offset > windowDays) {
    return { ...base, isOpen: false, closedReason: 'OUT_OF_WINDOW', opensAt: null, closesAt: null };
  }
  if (!day || !day.isOpen) {
    return { ...base, isOpen: false, closedReason: 'WEEKLY_CLOSED', opensAt: null, closesAt: null };
  }

  const opens = toMinutes(day.opensAt);
  const closes = toMinutes(day.closesAt);
  // An inverted or empty window means the day cannot hold a single appointment.
  if (closes - opens < durationMinutes) {
    return { ...base, isOpen: true, closedReason: null };
  }

  /** The earliest start a customer may still take today. */
  const earliestStart = offset === 0 ? now.minutes + leadMinutes : Number.NEGATIVE_INFINITY;

  const slots: Slot[] = [];
  // A slot must finish by closing time — an appointment never runs past close.
  for (let start = opens; start + durationMinutes <= closes; start += durationMinutes) {
    const end = start + durationMinutes;
    const taken = bookings.some((b) => rangesOverlap(start, end, b.start, b.end));
    const blocked = blocks.some((b) => rangesOverlap(start, end, b.start, b.end));
    const tooSoon = start < earliestStart;

    slots.push({
      startTime: fromMinutes(start),
      endTime: fromMinutes(end),
      available: !taken && !blocked && !tooSoon,
    });
  }

  return { ...base, isOpen: true, closedReason: null, slots };
}

/** Why a specific requested slot cannot be booked, or null when it can. */
export type SlotRejection = 'PAST_DATE' | 'OUT_OF_WINDOW' | 'DAY_CLOSED' | 'TOO_SOON' | 'SLOT_UNAVAILABLE' | 'SLOT_TAKEN';

/**
 * Authoritative single-slot check. Used by the booking transaction, so the
 * answer it gives is the answer that decides whether a booking is created.
 */
export function checkSlot(
  input: AvailabilityInput & { startTime: string },
): { ok: true } | { ok: false; reason: SlotRejection } {
  const { startTime } = input;
  const durationMinutes = input.durationMinutes ?? SERVICE.durationMinutes;
  const day = computeDayAvailability(input);

  if (day.closedReason === 'PAST') return { ok: false, reason: 'PAST_DATE' };
  if (day.closedReason === 'OUT_OF_WINDOW') return { ok: false, reason: 'OUT_OF_WINDOW' };
  if (day.closedReason === 'WEEKLY_CLOSED') return { ok: false, reason: 'DAY_CLOSED' };

  const slot = day.slots.find((s) => s.startTime === startTime);
  // Not a valid slot start at all: outside hours, or off the duration grid.
  if (!slot) return { ok: false, reason: 'SLOT_UNAVAILABLE' };
  if (slot.available) return { ok: true };

  // Distinguish the three ways an existing slot can be unavailable, so the
  // customer gets a message that actually explains what happened.
  const start = toMinutes(startTime);
  const end = start + durationMinutes;
  if (input.bookings.some((b) => rangesOverlap(start, end, b.start, b.end))) {
    return { ok: false, reason: 'SLOT_TAKEN' };
  }
  if (input.blocks.some((b) => rangesOverlap(start, end, b.start, b.end))) {
    return { ok: false, reason: 'SLOT_UNAVAILABLE' };
  }
  return { ok: false, reason: 'TOO_SOON' };
}

export type CalendarInput = {
  from: DateStr;
  days: number;
  schedule: readonly DayScheduleRow[];
  /** Keyed by DateStr. Missing entries mean "nothing booked that day". */
  bookingsByDate: ReadonlyMap<DateStr, readonly MinuteRange[]>;
  blocksByDate: ReadonlyMap<DateStr, readonly MinuteRange[]>;
  now: { date: DateStr; minutes: number };
  durationMinutes?: number;
  leadMinutes?: number;
  windowDays?: number;
};

/** Per-day selectability for the date picker, computed with the same engine. */
export function computeCalendar(input: CalendarInput): CalendarDay[] {
  const out: CalendarDay[] = [];
  const empty: readonly MinuteRange[] = [];

  for (let i = 0; i < input.days; i += 1) {
    const date = addDays(input.from, i);
    const day = computeDayAvailability({
      date,
      schedule: input.schedule,
      bookings: input.bookingsByDate.get(date) ?? empty,
      blocks: input.blocksByDate.get(date) ?? empty,
      now: input.now,
      ...(input.durationMinutes !== undefined ? { durationMinutes: input.durationMinutes } : {}),
      ...(input.leadMinutes !== undefined ? { leadMinutes: input.leadMinutes } : {}),
      ...(input.windowDays !== undefined ? { windowDays: input.windowDays } : {}),
    });

    const freeSlots = day.slots.filter((s) => s.available).length;
    out.push({ date, weekday: weekdayOf(date), selectable: freeSlots > 0, freeSlots });
  }

  return out;
}
