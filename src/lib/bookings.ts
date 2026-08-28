import { randomUUID } from 'node:crypto';
import { AUTO_CONFIRM_BOOKINGS, CURRENCY, SERVICE, TIMEZONE } from '@/config/business';
import { checkSlot, type MinuteRange } from '@/lib/availability';
import {
  ensureSchema,
  isUniqueViolation,
  lockSlot,
  query,
  SLOT_HOLDING_STATUSES,
  transaction,
  type Sql,
} from '@/lib/db';
import { ApiError, type ApiErrorCode } from '@/lib/errors';
import { getSchedule } from '@/lib/schedule';
import { fromMinutes, nowInZone, toMinutes, zonedToUtc, type DateStr } from '@/lib/time';
import type { Booking, BookingStatus } from '@/lib/types';

type BookingDbRow = {
  id: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  service_id: string;
  service_name: string;
  price_sek: number;
  currency: string;
  date: string;
  start_time: string;
  end_time: string;
  start_utc: string;
  end_utc: string;
  timezone: string;
  status: BookingStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

function mapBooking(row: BookingDbRow): Booking {
  return {
    id: row.id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    serviceId: row.service_id,
    serviceName: row.service_name,
    // INTEGER columns come back as numbers; guard anyway so a driver change
    // can never turn the enforced price into a string.
    priceSek: Number(row.price_sek),
    currency: row.currency,
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    startUtc: row.start_utc,
    endUtc: row.end_utc,
    timezone: row.timezone,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const HOLDING = [...SLOT_HOLDING_STATUSES];

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

export async function getBookingById(id: string, client?: Sql): Promise<Booking | null> {
  await ensureSchema();
  const rows = await query<BookingDbRow>('SELECT * FROM bookings WHERE id = $1', [id], client);
  return rows[0] ? mapBooking(rows[0]) : null;
}

/** Bookings that hold a slot on a date — the set availability must respect. */
export async function listActiveBookingsForDate(date: DateStr, client?: Sql): Promise<Booking[]> {
  await ensureSchema();
  const rows = await query<BookingDbRow>(
    `SELECT * FROM bookings
      WHERE date = $1 AND status = ANY($2::text[])
      ORDER BY start_time`,
    [date, HOLDING],
    client,
  );
  return rows.map(mapBooking);
}

export async function listActiveBookingsInRange(
  from: DateStr,
  to: DateStr,
  client?: Sql,
): Promise<Booking[]> {
  await ensureSchema();
  const rows = await query<BookingDbRow>(
    `SELECT * FROM bookings
      WHERE date >= $1 AND date <= $2 AND status = ANY($3::text[])
      ORDER BY date, start_time`,
    [from, to, HOLDING],
    client,
  );
  return rows.map(mapBooking);
}

/** Every booking on a date, cancelled ones included — the admin day view. */
export async function listAllBookingsForDate(date: DateStr, client?: Sql): Promise<Booking[]> {
  await ensureSchema();
  const rows = await query<BookingDbRow>(
    'SELECT * FROM bookings WHERE date = $1 ORDER BY start_time',
    [date],
    client,
  );
  return rows.map(mapBooking);
}

export async function listBookingsInRangeAllStatuses(
  from: DateStr,
  to: DateStr,
  client?: Sql,
): Promise<Booking[]> {
  await ensureSchema();
  const rows = await query<BookingDbRow>(
    'SELECT * FROM bookings WHERE date >= $1 AND date <= $2 ORDER BY date, start_time',
    [from, to],
    client,
  );
  return rows.map(mapBooking);
}

export async function listUpcomingBookings(
  fromDate: DateStr,
  limit = 200,
  client?: Sql,
): Promise<Booking[]> {
  await ensureSchema();
  const rows = await query<BookingDbRow>(
    `SELECT * FROM bookings
      WHERE date >= $1 AND status IN ('PENDING','CONFIRMED')
      ORDER BY date, start_time
      LIMIT $2`,
    [fromDate, limit],
    client,
  );
  return rows.map(mapBooking);
}

export async function listBookingsByStatus(
  status: BookingStatus,
  limit = 200,
  client?: Sql,
): Promise<Booking[]> {
  await ensureSchema();
  const rows = await query<BookingDbRow>(
    'SELECT * FROM bookings WHERE status = $1 ORDER BY date DESC, start_time DESC LIMIT $2',
    [status, limit],
    client,
  );
  return rows.map(mapBooking);
}

export function toMinuteRanges(bookings: readonly Booking[]): MinuteRange[] {
  return bookings.map((b) => ({ start: toMinutes(b.startTime), end: toMinutes(b.endTime) }));
}

export function groupBookingsByDate(bookings: readonly Booking[]): Map<DateStr, MinuteRange[]> {
  const map = new Map<DateStr, MinuteRange[]>();
  for (const booking of bookings) {
    const list = map.get(booking.date) ?? [];
    list.push({ start: toMinutes(booking.startTime), end: toMinutes(booking.endTime) });
    map.set(booking.date, list);
  }
  return map;
}

/* ------------------------------------------------------------------ */
/* Create                                                              */
/* ------------------------------------------------------------------ */

export type CreateBookingInput = {
  customerName: string;
  /** Already normalized to E.164 by the request validator. */
  customerPhone: string;
  customerEmail: string | null;
  date: DateStr;
  startTime: string;
  notes?: string | null;
};

const REJECTION_TO_ERROR: Record<string, ApiErrorCode> = {
  PAST_DATE: 'PAST_DATE',
  OUT_OF_WINDOW: 'OUT_OF_WINDOW',
  DAY_CLOSED: 'DAY_CLOSED',
  TOO_SOON: 'TOO_SOON',
  SLOT_UNAVAILABLE: 'SLOT_UNAVAILABLE',
  SLOT_TAKEN: 'SLOT_TAKEN',
};

/**
 * Creates exactly one booking, or throws.
 *
 * Three independent layers stop a double booking:
 *   1. A per-slot advisory lock, taken before availability is read, so two
 *      concurrent requests for the same time are serialized rather than
 *      interleaved. Requests for different times are unaffected.
 *   2. The availability re-check inside the transaction — the frontend's view
 *      of what was free is never trusted.
 *   3. The partial UNIQUE index on (date, start_time) — the database itself
 *      refuses a second active booking on the same slot, even if the first two
 *      layers were somehow bypassed.
 *
 * The price is read from the server config here. Whatever the client sent is
 * discarded, so a tampered payload cannot change what is charged.
 */
export async function createBooking(
  input: CreateBookingInput,
  options: { now?: Date } = {},
): Promise<Booking> {
  await ensureSchema();

  const now = nowInZone(TIMEZONE, options.now ?? new Date());
  const durationMinutes = SERVICE.durationMinutes;
  const endTime = fromMinutes(toMinutes(input.startTime) + durationMinutes);

  try {
    return await transaction(async (client) => {
      await lockSlot(client, input.date, input.startTime);

      const schedule = await getSchedule(client);

      const bookingRows = await client.query<{ start_time: string; end_time: string }>(
        `SELECT start_time, end_time FROM bookings
          WHERE date = $1 AND status = ANY($2::text[])`,
        [input.date, HOLDING],
      );

      const blockRows = await client.query<{ start_time: string; end_time: string }>(
        'SELECT start_time, end_time FROM blocked_times WHERE date = $1',
        [input.date],
      );

      const toRanges = (rows: Array<{ start_time: string; end_time: string }>): MinuteRange[] =>
        rows.map((r) => ({ start: toMinutes(r.start_time), end: toMinutes(r.end_time) }));

      const verdict = checkSlot({
        date: input.date,
        startTime: input.startTime,
        schedule,
        bookings: toRanges(bookingRows.rows),
        blocks: toRanges(blockRows.rows),
        now: { date: now.date, minutes: now.minutes },
      });

      if (!verdict.ok) {
        throw new ApiError(REJECTION_TO_ERROR[verdict.reason] ?? 'SLOT_UNAVAILABLE');
      }

      const startUtc = zonedToUtc(input.date, input.startTime, TIMEZONE);
      const endUtc = zonedToUtc(input.date, endTime, TIMEZONE);
      const timestamp = new Date().toISOString();

      const booking: Booking = {
        id: randomUUID(),
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        customerEmail: input.customerEmail,
        serviceId: SERVICE.id,
        serviceName: SERVICE.name,
        priceSek: SERVICE.priceSek, // server-owned, never from the request
        currency: CURRENCY,
        date: input.date,
        startTime: input.startTime,
        endTime,
        startUtc: startUtc.toISOString(),
        endUtc: endUtc.toISOString(),
        timezone: TIMEZONE,
        status: AUTO_CONFIRM_BOOKINGS ? 'CONFIRMED' : 'PENDING',
        notes: input.notes?.trim() || null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      await client.query(
        `INSERT INTO bookings (
           id, customer_name, customer_phone, customer_email,
           service_id, service_name, price_sek, currency,
           date, start_time, end_time, start_utc, end_utc, timezone,
           status, notes, created_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          booking.id,
          booking.customerName,
          booking.customerPhone,
          booking.customerEmail,
          booking.serviceId,
          booking.serviceName,
          booking.priceSek,
          booking.currency,
          booking.date,
          booking.startTime,
          booking.endTime,
          booking.startUtc,
          booking.endUtc,
          booking.timezone,
          booking.status,
          booking.notes,
          booking.createdAt,
          booking.updatedAt,
        ],
      );

      return booking;
    });
  } catch (error) {
    // The unique index fired: another request won the same slot.
    if (isUniqueViolation(error)) throw new ApiError('SLOT_TAKEN');
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/* Status transitions                                                  */
/* ------------------------------------------------------------------ */

const ALLOWED_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'],
  CONFIRMED: ['CANCELLED', 'COMPLETED', 'NO_SHOW'],
  CANCELLED: [],
  COMPLETED: [],
  NO_SHOW: ['CANCELLED'],
};

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/**
 * Moves a booking to a new status.
 *
 * Wrapped in a transaction so the read of the current status and the write of
 * the new one cannot interleave. The unique-violation guard is belt and braces:
 * no allowed transition currently re-enters a slot-holding status.
 */
export async function updateBookingStatus(id: string, status: BookingStatus): Promise<Booking> {
  await ensureSchema();

  try {
    return await transaction(async (client) => {
      const existing = await client.query<BookingDbRow>(
        'SELECT * FROM bookings WHERE id = $1 FOR UPDATE',
        [id],
      );
      const current = existing.rows[0];
      if (!current) throw new ApiError('NOT_FOUND');
      if (current.status === status) return mapBooking(current);
      if (!canTransition(current.status, status)) throw new ApiError('INVALID_TRANSITION');

      const updated = await client.query<BookingDbRow>(
        'UPDATE bookings SET status = $2, updated_at = $3 WHERE id = $1 RETURNING *',
        [id, status, new Date().toISOString()],
      );
      const row = updated.rows[0];
      if (!row) throw new ApiError('NOT_FOUND');
      return mapBooking(row);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ApiError('SLOT_TAKEN');
    throw error;
  }
}
