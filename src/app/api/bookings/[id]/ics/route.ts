import { handleApiError } from '@/lib/api';
import { getBookingById } from '@/lib/bookings';
import { ApiError } from '@/lib/errors';
import { buildIcs, icsFilename } from '@/lib/ics';

export const dynamic = 'force-dynamic';

/**
 * The booking id is a random UUID and acts as the capability to download that
 * booking's calendar file. Nothing here is enumerable, and the file contains
 * only the appointment itself — no customer contact details.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const booking = await getBookingById(id);
    if (!booking) throw new ApiError('NOT_FOUND');
    if (booking.status === 'CANCELLED') throw new ApiError('NOT_FOUND');

    return new Response(buildIcs(booking), {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${icsFilename(booking)}"`,
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
