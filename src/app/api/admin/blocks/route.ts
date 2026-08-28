import { TIMEZONE } from '@/config/business';
import { handleApiError, jsonOk, readJson, requireAdmin } from '@/lib/api';
import { createBlock, listBlocksInRange } from '@/lib/blocks';
import { addDays, nowInZone } from '@/lib/time';
import { availabilityQuerySchema, createBlockSchema, parseOrThrow } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAdmin();
    const url = new URL(request.url);
    const now = nowInZone(TIMEZONE);
    // Validated like every other date the API accepts; `addDays('garbage', 30)`
    // would otherwise produce "NaN-NaN-NaN" and query on it.
    const { date: from } = parseOrThrow(availabilityQuerySchema, {
      date: url.searchParams.get('from') ?? now.date,
    });
    const { date: to } = parseOrThrow(availabilityQuerySchema, {
      date: url.searchParams.get('to') ?? addDays(from, 30),
    });

    return jsonOk({ blocks: await listBlocksInRange(from, to) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const payload = parseOrThrow(createBlockSchema, await readJson(request));

    const block = await createBlock({
      date: payload.date,
      startTime: payload.startTime,
      endTime: payload.endTime,
      reason: payload.reason ?? null,
    });

    return jsonOk({ block }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
