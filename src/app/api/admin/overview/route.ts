import { SERVICE, TIMEZONE } from '@/config/business';
import { handleApiError, jsonOk, requireAdmin } from '@/lib/api';
import { listBlocksForDate } from '@/lib/blocks';
import { listAllBookingsForDate } from '@/lib/bookings';
import { getSchedule } from '@/lib/schedule';
import { fromMinutes, nowInZone, rangesOverlap, toMinutes, weekdayOf } from '@/lib/time';
import { availabilityQuerySchema, parseOrThrow } from '@/lib/validation';
import { SLOT_HOLDING_STATUSES } from '@/lib/db';
import type { BlockedTime, Booking } from '@/lib/types';

export const dynamic = 'force-dynamic';

type TimelineEntry =
  | { kind: 'BOOKING'; startTime: string; endTime: string; past: boolean; booking: Booking }
  | { kind: 'BLOCKED'; startTime: string; endTime: string; past: boolean; block: BlockedTime }
  | { kind: 'FREE'; startTime: string; endTime: string; past: boolean };

/**
 * The barber's day at a glance: one row per slot, already resolved to booking,
 * block or free. Doing this server-side keeps the mobile dashboard trivial.
 */
export async function GET(request: Request) {
  try {
    await requireAdmin();

    const url = new URL(request.url);
    const now = nowInZone(TIMEZONE);
    const requested = url.searchParams.get('date');
    const { date } = parseOrThrow(availabilityQuerySchema, { date: requested ?? now.date });

    const [schedule, bookings, blocks] = await Promise.all([
      getSchedule(),
      listAllBookingsForDate(date),
      listBlocksForDate(date),
    ]);
    const day = schedule.find((row) => row.weekday === weekdayOf(date));

    const active = bookings.filter((b) =>
      (SLOT_HOLDING_STATUSES as readonly string[]).includes(b.status),
    );
    const cancelled = bookings.filter((b) => b.status === 'CANCELLED');

    const timeline: TimelineEntry[] = [];
    const seenBlocks = new Set<string>();
    if (day?.isOpen) {
      const opens = toMinutes(day.opensAt);
      const closes = toMinutes(day.closesAt);

      for (let start = opens; start + SERVICE.durationMinutes <= closes; start += SERVICE.durationMinutes) {
        const end = start + SERVICE.durationMinutes;
        const startTime = fromMinutes(start);
        const endTime = fromMinutes(end);
        const past = date < now.date || (date === now.date && end <= now.minutes);

        const booking = active.find((b) =>
          rangesOverlap(start, end, toMinutes(b.startTime), toMinutes(b.endTime)),
        );
        if (booking) {
          timeline.push({ kind: 'BOOKING', startTime, endTime, past, booking });
          continue;
        }

        const block = blocks.find((b) =>
          rangesOverlap(start, end, toMinutes(b.startTime), toMinutes(b.endTime)),
        );
        if (block) {
          // One entry per block, not per slot it covers. Emitting a row for
          // every overlapped slot showed a 16:00–17:00 block twice, each with
          // its own delete button — and the second one returned NOT_FOUND.
          if (!seenBlocks.has(block.id)) {
            seenBlocks.add(block.id);
            timeline.push({ kind: 'BLOCKED', startTime: block.startTime, endTime: block.endTime, past, block });
          }
          continue;
        }

        timeline.push({ kind: 'FREE', startTime, endTime, past });
      }
    }

    const revenueSek = active
      .filter((b) => b.status !== 'NO_SHOW')
      .reduce((sum, b) => sum + b.priceSek, 0);

    return jsonOk({
      date,
      today: now.date,
      nowTime: now.time,
      timezone: TIMEZONE,
      isOpen: day?.isOpen ?? false,
      opensAt: day?.opensAt ?? null,
      closesAt: day?.closesAt ?? null,
      timeline,
      cancelled,
      blocks,
      stats: {
        booked: active.length,
        free: timeline.filter((entry) => entry.kind === 'FREE' && !entry.past).length,
        blocked: timeline.filter((entry) => entry.kind === 'BLOCKED').length,
        revenueSek,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
