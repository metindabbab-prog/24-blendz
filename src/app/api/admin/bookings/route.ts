import { TIMEZONE } from '@/config/business';
import { handleApiError, jsonOk, requireAdmin } from '@/lib/api';
import {
  listBookingsByStatus,
  listBookingsInRangeAllStatuses,
  listUpcomingBookings,
} from '@/lib/bookings';
import { ApiError } from '@/lib/errors';
import { addDays, nowInZone } from '@/lib/time';
import type { Booking } from '@/lib/types';

export const dynamic = 'force-dynamic';

const VIEWS = ['week', 'upcoming', 'completed', 'cancelled', 'no_show'] as const;
type View = (typeof VIEWS)[number];

function isView(value: string | null): value is View {
  return value !== null && (VIEWS as readonly string[]).includes(value);
}

export async function GET(request: Request) {
  try {
    await requireAdmin();

    const url = new URL(request.url);
    const view = url.searchParams.get('view') ?? 'upcoming';
    if (!isView(view)) throw new ApiError('VALIDATION_FAILED', { message: 'Okänd vy.' });

    const now = nowInZone(TIMEZONE);
    let bookings: Booking[];

    switch (view) {
      case 'week': {
        // Rolling seven days from today — what the barber actually plans around.
        bookings = await listBookingsInRangeAllStatuses(now.date, addDays(now.date, 6));
        break;
      }
      case 'upcoming':
        bookings = await listUpcomingBookings(now.date);
        break;
      case 'completed':
        bookings = await listBookingsByStatus('COMPLETED');
        break;
      case 'cancelled':
        bookings = await listBookingsByStatus('CANCELLED');
        break;
      case 'no_show':
        bookings = await listBookingsByStatus('NO_SHOW');
        break;
    }

    return jsonOk({ view, today: now.date, timezone: TIMEZONE, bookings });
  } catch (error) {
    return handleApiError(error);
  }
}
