import { randomUUID } from 'node:crypto';
import { ensureSchema, getPool, query, SLOT_HOLDING_STATUSES, transaction, type Sql } from '@/lib/db';
import { ApiError } from '@/lib/errors';
import { isValidDateStr, isValidTimeStr, rangesOverlap, toMinutes, type DateStr } from '@/lib/time';
import type { BlockedTime } from '@/lib/types';
import type { MinuteRange } from '@/lib/availability';

type BlockDbRow = {
  id: string;
  date: string;
  start_time: string;
  end_time: string;
  reason: string | null;
  created_at: string;
};

function mapBlock(row: BlockDbRow): BlockedTime {
  return {
    id: row.id,
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

export async function listBlocksForDate(date: DateStr, client?: Sql): Promise<BlockedTime[]> {
  await ensureSchema();
  const rows = await query<BlockDbRow>(
    'SELECT * FROM blocked_times WHERE date = $1 ORDER BY start_time',
    [date],
    client,
  );
  return rows.map(mapBlock);
}

export async function listBlocksInRange(from: DateStr, to: DateStr, client?: Sql): Promise<BlockedTime[]> {
  await ensureSchema();
  const rows = await query<BlockDbRow>(
    'SELECT * FROM blocked_times WHERE date >= $1 AND date <= $2 ORDER BY date, start_time',
    [from, to],
    client,
  );
  return rows.map(mapBlock);
}

export function toMinuteRanges(blocks: readonly BlockedTime[]): MinuteRange[] {
  return blocks.map((b) => ({ start: toMinutes(b.startTime), end: toMinutes(b.endTime) }));
}

export function groupBlocksByDate(blocks: readonly BlockedTime[]): Map<DateStr, MinuteRange[]> {
  const map = new Map<DateStr, MinuteRange[]>();
  for (const block of blocks) {
    const list = map.get(block.date) ?? [];
    list.push({ start: toMinutes(block.startTime), end: toMinutes(block.endTime) });
    map.set(block.date, list);
  }
  return map;
}

export type CreateBlockInput = {
  date: DateStr;
  startTime: string;
  endTime: string;
  reason?: string | null;
};

/**
 * Blocks a period. Refuses if an active booking already sits inside it — the
 * barber must cancel that booking deliberately rather than have it silently
 * hidden from the schedule.
 */
export async function createBlock(input: CreateBlockInput): Promise<BlockedTime> {
  if (!isValidDateStr(input.date)) throw new ApiError('INVALID_DATE');
  if (!isValidTimeStr(input.startTime) || !isValidTimeStr(input.endTime)) throw new ApiError('INVALID_TIME');

  const start = toMinutes(input.startTime);
  const end = toMinutes(input.endTime);
  if (end <= start) {
    throw new ApiError('VALIDATION_FAILED', {
      message: 'Sluttiden måste vara efter starttiden.',
      fields: { endTime: 'Måste vara efter starttiden.' },
    });
  }

  await ensureSchema();

  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const reason = input.reason?.trim() || null;

  return transaction(async (client) => {
    const conflicting = await client.query<{ start_time: string; end_time: string }>(
      `SELECT start_time, end_time FROM bookings
        WHERE date = $1 AND status = ANY($2::text[])`,
      [input.date, [...SLOT_HOLDING_STATUSES]],
    );

    const clash = conflicting.rows.some((b) =>
      rangesOverlap(start, end, toMinutes(b.start_time), toMinutes(b.end_time)),
    );
    if (clash) throw new ApiError('BLOCK_CONFLICT');

    await client.query(
      `INSERT INTO blocked_times (id, date, start_time, end_time, reason, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, input.date, input.startTime, input.endTime, reason, createdAt],
    );

    return {
      id,
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime,
      reason,
      createdAt,
    };
  });
}

export async function deleteBlock(id: string): Promise<void> {
  await ensureSchema();
  const result = await getPool().query('DELETE FROM blocked_times WHERE id = $1', [id]);
  if ((result.rowCount ?? 0) === 0) throw new ApiError('NOT_FOUND');
}
