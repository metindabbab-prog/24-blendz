import { getDayAvailability } from '@/lib/availability-service';
import { handleApiError, jsonOk } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import { clientIdentity, limitFor, rateLimit } from '@/lib/rate-limit';
import { availabilityQuerySchema, parseOrThrow } from '@/lib/validation';
import { SERVICE } from '@/config/business';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const identity = clientIdentity(request, 'availability');
    const limit = rateLimit(identity.key, limitFor(identity, 'availability'));
    if (!limit.allowed) {
      throw new ApiError('RATE_LIMITED', { retryAfterSeconds: limit.retryAfterSeconds });
    }

    const url = new URL(request.url);
    const { date } = parseOrThrow(availabilityQuerySchema, { date: url.searchParams.get('date') ?? '' });

    const availability = await getDayAvailability(date);
    return jsonOk({
      ...availability,
      service: {
        id: SERVICE.id,
        name: SERVICE.name,
        durationMinutes: SERVICE.durationMinutes,
        priceSek: SERVICE.priceSek,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
