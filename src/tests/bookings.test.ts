import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { canTransition, createBooking, listActiveBookingsForDate, updateBookingStatus } from '@/lib/bookings';
import { createBlock, deleteBlock, listBlocksForDate } from '@/lib/blocks';
import { getSchedule, updateSchedule } from '@/lib/schedule';
import { computeDayAvailability } from '@/lib/availability';
import { toMinutes } from '@/lib/time';
import { ApiError } from '@/lib/errors';
import { SERVICE } from '@/config/business';
import { connectTestDatabase, disconnectTestDatabase, resetTestData } from '@/tests/support/database';

/** A Monday. "Now" is fixed at 09:00 Stockholm, well before opening. */
const MONDAY = '2026-08-31';
const SATURDAY = '2026-09-05';
const NOW = new Date('2026-08-31T07:00:00.000Z'); // 09:00 CEST

let pool: Pool;

beforeAll(async () => {
  pool = await connectTestDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

beforeEach(async () => {
  await resetTestData(pool);
});

function book(startTime: string, name = 'Test Kund', date = MONDAY) {
  return createBooking(
    {
      customerName: name,
      customerPhone: '+46762327108',
      customerEmail: null,
      date,
      startTime,
    },
    { now: NOW },
  );
}

async function availability(date = MONDAY) {
  const [schedule, bookings, blocks] = await Promise.all([
    getSchedule(),
    listActiveBookingsForDate(date),
    listBlocksForDate(date),
  ]);

  return computeDayAvailability({
    date,
    schedule,
    bookings: bookings.map((b) => ({ start: toMinutes(b.startTime), end: toMinutes(b.endTime) })),
    blocks: blocks.map((b) => ({ start: toMinutes(b.startTime), end: toMinutes(b.endTime) })),
    now: { date: MONDAY, minutes: 9 * 60 },
  });
}

/** Asserts that `run` throws an ApiError carrying `code`. */
async function expectApiError(run: () => Promise<unknown>, code: string) {
  await expect(run()).rejects.toBeInstanceOf(ApiError);
  await run().catch((error: unknown) => {
    expect((error as ApiError).code).toBe(code);
  });
}

describe('creating a booking', () => {
  it('stores the appointment with server-owned service data', async () => {
    const booking = await book('18:00', 'Ali');

    expect(booking.customerName).toBe('Ali');
    expect(booking.date).toBe(MONDAY);
    expect(booking.startTime).toBe('18:00');
    expect(booking.endTime).toBe('18:30');
    expect(booking.priceSek).toBe(100);
    expect(booking.currency).toBe('SEK');
    expect(booking.serviceName).toBe(SERVICE.name);
    expect(booking.status).toBe('CONFIRMED');
    expect(booking.timezone).toBe('Europe/Stockholm');
  });

  it('derives the end time from the configured duration', async () => {
    expect((await book('16:00')).endTime).toBe('16:30');
  });

  it('records UTC instants that match Stockholm wall-clock', async () => {
    const booking = await book('18:00');
    // 18:00 CEST is 16:00 UTC.
    expect(booking.startUtc).toBe('2026-08-31T16:00:00.000Z');
    expect(booking.endUtc).toBe('2026-08-31T16:30:00.000Z');
  });

  it('immediately removes the slot from availability', async () => {
    expect((await availability()).slots.find((s) => s.startTime === '18:00')?.available).toBe(true);
    await book('18:00');
    expect((await availability()).slots.find((s) => s.startTime === '18:00')?.available).toBe(false);
  });
});

describe('double-booking protection', () => {
  it('lets exactly one of two bookings for the same slot succeed', async () => {
    const first = await book('18:00', 'Kund A');
    expect(first.id).toBeTruthy();

    await expectApiError(() => book('18:00', 'Kund B'), 'SLOT_TAKEN');
    expect(await listActiveBookingsForDate(MONDAY)).toHaveLength(1);
  });

  it('lets exactly one of many simultaneous bookings win the same slot', async () => {
    // The real race: twelve requests entering createBooking at once, each with
    // its own connection. Only the advisory lock and the unique index decide.
    const attempts = await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) => book('19:00', `Race ${i}`)),
    );

    const won = attempts.filter((a) => a.status === 'fulfilled');
    const lost = attempts.filter(
      (a) => a.status === 'rejected' && (a.reason as ApiError).code === 'SLOT_TAKEN',
    );

    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(11);
    expect(await listActiveBookingsForDate(MONDAY)).toHaveLength(1);
  });

  it('is enforced by the database even when application checks are bypassed', async () => {
    await book('18:00', 'Kund A');

    // Write straight past createBooking: the partial unique index must refuse.
    const insert = pool.query(
      `INSERT INTO bookings (
         id, customer_name, customer_phone, customer_email, service_id, service_name,
         price_sek, currency, date, start_time, end_time, start_utc, end_utc, timezone,
         status, notes, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      [
        randomUUID(),
        'Smygare',
        '+46762327108',
        null,
        'klippning',
        'Klippning',
        100,
        'SEK',
        MONDAY,
        '18:00',
        '18:30',
        '2026-08-31T16:00:00.000Z',
        '2026-08-31T16:30:00.000Z',
        'Europe/Stockholm',
        'CONFIRMED',
        null,
        new Date().toISOString(),
        new Date().toISOString(),
      ],
    );

    await expect(insert).rejects.toMatchObject({ code: '23505' });
    expect(await listActiveBookingsForDate(MONDAY)).toHaveLength(1);
  });

  it('frees the slot again once a booking is cancelled', async () => {
    const booking = await book('18:00', 'Kund A');
    expect((await availability()).slots.find((s) => s.startTime === '18:00')?.available).toBe(false);

    await updateBookingStatus(booking.id, 'CANCELLED');

    expect((await availability()).slots.find((s) => s.startTime === '18:00')?.available).toBe(true);
    const rebooked = await book('18:00', 'Kund B');
    expect(rebooked.customerName).toBe('Kund B');
    expect(await listActiveBookingsForDate(MONDAY)).toHaveLength(1);
  });

  it('keeps holding the slot for a completed or no-show booking', async () => {
    const booking = await book('18:00');
    await updateBookingStatus(booking.id, 'COMPLETED');
    await expect(book('18:00', 'Annan')).rejects.toBeInstanceOf(ApiError);
  });

  it('allows adjacent slots without interfering', async () => {
    await book('18:00');
    const next = await book('18:30');
    expect(next.startTime).toBe('18:30');
    expect(await listActiveBookingsForDate(MONDAY)).toHaveLength(2);
  });
});

describe('server-side rules on create', () => {
  it('refuses a closed Saturday', async () => {
    await expectApiError(() => book('18:00', 'Kund', SATURDAY), 'DAY_CLOSED');
  });

  it('refuses a past date', async () => {
    await expectApiError(() => book('18:00', 'Kund', '2026-08-28'), 'PAST_DATE');
  });

  it('refuses a time outside opening hours', async () => {
    await expectApiError(() => book('09:00'), 'SLOT_UNAVAILABLE');
  });

  it('refuses a booking that would run past closing time', async () => {
    await expectApiError(() => book('21:45'), 'SLOT_UNAVAILABLE');
  });

  it('accepts the very first and very last slot of the day', async () => {
    expect((await book('16:00')).startTime).toBe('16:00');
    expect((await book('21:30')).endTime).toBe('22:00');
  });

  it('refuses a slot that is too soon on the current day', async () => {
    // 17:50 Stockholm = 15:50 UTC. The 18:00 slot is inside the 30 min lead time.
    await expectApiError(
      () =>
        createBooking(
          {
            customerName: 'Sen Kund',
            customerPhone: '+46762327108',
            customerEmail: null,
            date: MONDAY,
            startTime: '18:00',
          },
          { now: new Date('2026-08-31T15:50:00.000Z') },
        ),
      'TOO_SOON',
    );
  });

  it('ignores any price the caller tries to supply', async () => {
    // The create input type has no price field; this proves an extra property
    // on the runtime object cannot reach the stored row either.
    const tampered = {
      customerName: 'Snål Kund',
      customerPhone: '+46762327108',
      customerEmail: null,
      date: MONDAY,
      startTime: '19:00',
      priceSek: 1,
      price: 1,
      status: 'COMPLETED',
      serviceName: 'Gratis',
    } as unknown as Parameters<typeof createBooking>[0];

    const booking = await createBooking(tampered, { now: NOW });

    expect(booking.priceSek).toBe(SERVICE.priceSek);
    expect(booking.serviceName).toBe(SERVICE.name);
    expect(booking.status).toBe('CONFIRMED');

    const stored = await pool.query<{ price_sek: number; service_name: string; status: string }>(
      'SELECT price_sek, service_name, status FROM bookings WHERE id = $1',
      [booking.id],
    );
    expect(Number(stored.rows[0]!.price_sek)).toBe(100);
    expect(stored.rows[0]!.service_name).toBe('Klippning');
    expect(stored.rows[0]!.status).toBe('CONFIRMED');
  });
});

describe('blocked time', () => {
  it('disappears from customer availability as soon as it is created', async () => {
    expect((await availability()).slots.find((s) => s.startTime === '16:00')?.available).toBe(true);

    await createBlock({ date: MONDAY, startTime: '16:00', endTime: '17:00', reason: 'Personligt' });

    const slots = (await availability()).slots;
    expect(slots.find((s) => s.startTime === '16:00')?.available).toBe(false);
    expect(slots.find((s) => s.startTime === '16:30')?.available).toBe(false);
    expect(slots.find((s) => s.startTime === '17:00')?.available).toBe(true);
  });

  it('prevents a customer from booking into it', async () => {
    await createBlock({ date: MONDAY, startTime: '18:00', endTime: '19:00' });
    await expectApiError(() => book('18:30'), 'SLOT_UNAVAILABLE');
  });

  it('refuses to block a period that already holds a booking', async () => {
    await book('18:00');
    await expectApiError(
      () => createBlock({ date: MONDAY, startTime: '17:30', endTime: '19:00' }),
      'BLOCK_CONFLICT',
    );
  });

  it('restores availability when unblocked', async () => {
    const block = await createBlock({ date: MONDAY, startTime: '16:00', endTime: '17:00' });
    expect((await availability()).slots.find((s) => s.startTime === '16:00')?.available).toBe(false);

    await deleteBlock(block.id);
    expect((await availability()).slots.find((s) => s.startTime === '16:00')?.available).toBe(true);
  });

  it('rejects an inverted period', async () => {
    await expect(
      createBlock({ date: MONDAY, startTime: '19:00', endTime: '18:00' }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('reports NOT_FOUND when unblocking something that is gone', async () => {
    await expectApiError(() => deleteBlock(randomUUID()), 'NOT_FOUND');
  });
});

describe('status transitions', () => {
  it('allows the transitions the dashboard offers', () => {
    expect(canTransition('CONFIRMED', 'COMPLETED')).toBe(true);
    expect(canTransition('CONFIRMED', 'CANCELLED')).toBe(true);
    expect(canTransition('CONFIRMED', 'NO_SHOW')).toBe(true);
    expect(canTransition('PENDING', 'CONFIRMED')).toBe(true);
  });

  it('refuses to reopen a finished booking', async () => {
    expect(canTransition('CANCELLED', 'CONFIRMED')).toBe(false);
    expect(canTransition('COMPLETED', 'CONFIRMED')).toBe(false);

    const booking = await book('18:00');
    await updateBookingStatus(booking.id, 'CANCELLED');
    await expectApiError(() => updateBookingStatus(booking.id, 'CONFIRMED'), 'INVALID_TRANSITION');
  });

  it('is idempotent when setting the status it already has', async () => {
    const booking = await book('18:00');
    const same = await updateBookingStatus(booking.id, 'CONFIRMED');
    expect(same.status).toBe('CONFIRMED');
  });

  it('reports NOT_FOUND for an unknown booking', async () => {
    await expectApiError(() => updateBookingStatus(randomUUID(), 'CANCELLED'), 'NOT_FOUND');
  });
});

describe('schedule changes', () => {
  it('opens a Saturday once the barber enables it', async () => {
    expect((await availability(SATURDAY)).closedReason).toBe('WEEKLY_CLOSED');

    await updateSchedule([{ weekday: 6, isOpen: true, opensAt: '12:00', closesAt: '15:00' }]);

    const saturday = computeDayAvailability({
      date: SATURDAY,
      schedule: await getSchedule(),
      bookings: [],
      blocks: [],
      now: { date: MONDAY, minutes: 9 * 60 },
    });
    expect(saturday.isOpen).toBe(true);
    expect(saturday.slots).toHaveLength(6);
    expect(saturday.slots[0]?.startTime).toBe('12:00');
    expect(saturday.slots.at(-1)?.endTime).toBe('15:00');
  });

  it('shortens Monday when closing time moves earlier', async () => {
    await updateSchedule([{ weekday: 1, isOpen: true, opensAt: '16:00', closesAt: '18:00' }]);
    expect((await availability()).slots).toHaveLength(4);
  });

  it('refuses an inverted day', async () => {
    await expect(
      updateSchedule([{ weekday: 1, isOpen: true, opensAt: '22:00', closesAt: '16:00' }]),
    ).rejects.toBeTruthy();
  });
});
