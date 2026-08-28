import { handleApiError, jsonOk, readJson } from '@/lib/api';
import { createBooking } from '@/lib/bookings';
import { ApiError } from '@/lib/errors';
import { notifyBookingCreated } from '@/lib/notifications';
import { clientIdentity, consume, limitFor, peekLimit, rateLimit } from '@/lib/rate-limit';
import { createBookingSchema, parseOrThrow } from '@/lib/validation';
import type { Booking } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** The shape the confirmation screen receives. Nothing internal leaks out. */
function toPublicBooking(booking: Booking) {
  return {
    id: booking.id,
    customerName: booking.customerName,
    customerPhone: booking.customerPhone,
    serviceName: booking.serviceName,
    priceSek: booking.priceSek,
    currency: booking.currency,
    date: booking.date,
    startTime: booking.startTime,
    endTime: booking.endTime,
    timezone: booking.timezone,
    status: booking.status,
  };
}

export async function POST(request: Request) {
  try {
    const identity = clientIdentity(request, 'booking');

    /*
     * Two budgets, because they answer different questions.
     *
     * Attempts are wide: a customer who loses a slot race, mistypes a phone
     * number and tries a closed Saturday has made three attempts and zero
     * bookings. Charging those to the booking budget locked real people out.
     *
     * Creations are tight, and only spent once a booking actually exists — so
     * failures never cost the customer anything.
     */
    const attempt = rateLimit(`${identity.key}:attempt`, limitFor(identity, 'bookingAttempt'));
    if (!attempt.allowed) {
      throw new ApiError('RATE_LIMITED', { retryAfterSeconds: attempt.retryAfterSeconds });
    }

    const createBudget = limitFor(identity, 'bookingCreate');
    const room = peekLimit(`${identity.key}:create`, createBudget);
    if (!room.allowed) {
      throw new ApiError('RATE_LIMITED', { retryAfterSeconds: room.retryAfterSeconds });
    }

    const payload = parseOrThrow(createBookingSchema, await readJson(request));

    // Note what is *not* passed through: no price, no status, no duration.
    // Those are decided by the server in createBooking.
    const booking = await createBooking({
      customerName: payload.name,
      customerPhone: payload.phone,
      customerEmail: payload.email ? payload.email : null,
      date: payload.date,
      startTime: payload.startTime,
      notes: payload.notes ?? null,
    });

    consume(`${identity.key}:create`, createBudget);

    const notifications = await notifyBookingCreated(booking);

    return jsonOk({ booking: toPublicBooking(booking), notifications }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
