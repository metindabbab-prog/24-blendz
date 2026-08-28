import { BOOKING_WINDOW_DAYS, TIMEZONE } from '@/config/business';
import { handleApiError, jsonOk } from '@/lib/api';
import { getCalendar } from '@/lib/availability-service';
import { ApiError } from '@/lib/errors';
import { clientIdentity, limitFor, rateLimit } from '@/lib/rate-limit';
import { nowInZone } from '@/lib/time';
import { calendarQuerySchema, parseOrThrow } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const identity = clientIdentity(request, 'availability');
    const limit = rateLimit(identity.key, limitFor(identity, 'availability'));
    if (!limit.allowed) {
      throw new ApiError('RATE_LIMITED', { retryAfterSeconds: limit.retryAfterSeconds });
    }

    const url = new URL(request.url);
    const raw: Record<string, string> = {};
    const from = url.searchParams.get('from');
    const days = url.searchParams.get('days');
    if (from) raw.from = from;
    if (days) raw.days = days;

    const query = parseOrThrow(calendarQuerySchema, raw);
    const today = nowInZone(TIMEZONE);

    // Never let a caller page backwards past today.
    const start = query.from && query.from > today.date ? query.from : today.date;

    const calendar = await getCalendar({
      from: start,
      days: query.days ?? BOOKING_WINDOW_DAYS + 1,
    });

    return jsonOk({ today: today.date, timezone: TIMEZONE, windowDays: BOOKING_WINDOW_DAYS, days: calendar });
  } catch (error) {
    return handleApiError(error);
  }
}
