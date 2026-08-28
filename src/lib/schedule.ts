import { DEFAULT_SCHEDULE } from '@/config/business';
import { ensureSchema, query, transaction, type Sql } from '@/lib/db';
import { isValidTimeStr, toMinutes } from '@/lib/time';
import type { DayScheduleRow } from '@/lib/types';

type ScheduleDbRow = {
  weekday: number;
  is_open: boolean;
  opens_at: string;
  closes_at: string;
  updated_at: string;
};

function mapSchedule(row: ScheduleDbRow): DayScheduleRow {
  return {
    weekday: row.weekday,
    isOpen: row.is_open,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    updatedAt: row.updated_at,
  };
}

/** The barber's weekly opening hours, editable from the admin dashboard. */
export async function getSchedule(client?: Sql): Promise<DayScheduleRow[]> {
  await ensureSchema();
  const rows = await query<ScheduleDbRow>('SELECT * FROM schedule ORDER BY weekday', [], client);
  return rows.map(mapSchedule);
}

/**
 * The schedule for surfaces that only *describe* the business — the footer, the
 * page metadata, the social card, the 404 page. If the database is unreachable
 * these fall back to the configured hours rather than turning a page into a
 * 500, and it also means the production build never needs a database.
 *
 * Never use this where a booking decision is made: availability and
 * `createBooking` read the live schedule and are supposed to fail loudly.
 */
export async function getScheduleForDisplay(): Promise<DayScheduleRow[]> {
  try {
    return await getSchedule();
  } catch (error) {
    console.error('[schedule] falling back to configured hours:', error);
    const updatedAt = new Date(0).toISOString();
    return DEFAULT_SCHEDULE.map((day) => ({ ...day, updatedAt }));
  }
}

export type ScheduleUpdate = {
  weekday: number;
  isOpen: boolean;
  opensAt: string;
  closesAt: string;
};

export class ScheduleValidationError extends Error {}

/**
 * Replaces the weekly schedule. Validated as a whole and written in one
 * transaction, so a half-applied update can never leave the salon with an
 * inverted day.
 */
export async function updateSchedule(updates: readonly ScheduleUpdate[]): Promise<DayScheduleRow[]> {
  for (const update of updates) {
    if (!Number.isInteger(update.weekday) || update.weekday < 0 || update.weekday > 6) {
      throw new ScheduleValidationError(`Ogiltig veckodag: ${update.weekday}`);
    }
    if (!isValidTimeStr(update.opensAt) || !isValidTimeStr(update.closesAt)) {
      throw new ScheduleValidationError('Tider måste anges som HH:mm.');
    }
    if (update.isOpen && toMinutes(update.closesAt) <= toMinutes(update.opensAt)) {
      throw new ScheduleValidationError('Stängningstiden måste vara efter öppningstiden.');
    }
  }

  await ensureSchema();
  const now = new Date().toISOString();

  return transaction(async (client) => {
    for (const update of updates) {
      await client.query(
        `UPDATE schedule
            SET is_open = $2, opens_at = $3, closes_at = $4, updated_at = $5
          WHERE weekday = $1`,
        [update.weekday, update.isOpen, update.opensAt, update.closesAt, now],
      );
    }

    const rows = await client.query<ScheduleDbRow>('SELECT * FROM schedule ORDER BY weekday');
    return rows.rows.map(mapSchedule);
  });
}
