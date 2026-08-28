/**
 * Typed browser-side client for the booking API.
 *
 * Every call funnels failures into one shape, so the UI can always render a
 * specific message instead of a shrug. Network faults get a message that says
 * it was the network, not "something went wrong".
 */

import type { ApiErrorCode } from '@/lib/errors';
import type { CalendarDay, DayAvailability } from '@/lib/types';

export type ClientError = {
  code: ApiErrorCode | 'NETWORK';
  title: string;
  message: string;
  fields?: Record<string, string>;
};

export class BookingApiError extends Error implements ClientError {
  readonly code: ApiErrorCode | 'NETWORK';
  readonly title: string;
  readonly fields: Record<string, string> | undefined;

  constructor(error: ClientError) {
    super(error.message);
    this.name = 'BookingApiError';
    this.code = error.code;
    this.title = error.title;
    this.fields = error.fields;
  }
}

const NETWORK_ERROR: ClientError = {
  code: 'NETWORK',
  title: 'Ingen kontakt med servern',
  message: 'Kontrollera din uppkoppling och försök igen.',
};

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(input, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    throw new BookingApiError(NETWORK_ERROR);
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // A non-JSON body from a failing proxy or a 502 page.
    if (!response.ok) {
      throw new BookingApiError({
        code: 'SERVER_ERROR',
        title: 'Tjänsten svarar inte',
        message: 'Bokningstjänsten är inte tillgänglig just nu. Försök igen om en stund.',
      });
    }
    throw new BookingApiError(NETWORK_ERROR);
  }

  if (!response.ok) {
    const parsed = body as { error?: { code: ApiErrorCode; title: string; message: string; fields?: Record<string, string> } };
    if (parsed?.error) {
      throw new BookingApiError(parsed.error);
    }
    throw new BookingApiError({
      code: 'SERVER_ERROR',
      title: 'Tjänsten svarar inte',
      message: 'Något oväntat hände på servern. Försök igen om en stund.',
    });
  }

  return body as T;
}

export type AvailabilityResponse = DayAvailability & {
  service: { id: string; name: string; durationMinutes: number; priceSek: number };
};

export function fetchAvailability(date: string, signal?: AbortSignal): Promise<AvailabilityResponse> {
  return request<AvailabilityResponse>(`/api/availability?date=${encodeURIComponent(date)}`, {
    signal: signal ?? null,
  });
}

export type CalendarResponse = {
  today: string;
  timezone: string;
  windowDays: number;
  days: CalendarDay[];
};

export function fetchCalendar(signal?: AbortSignal): Promise<CalendarResponse> {
  return request<CalendarResponse>('/api/availability/calendar', { signal: signal ?? null });
}

export type PublicBooking = {
  id: string;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  priceSek: number;
  currency: string;
  date: string;
  startTime: string;
  endTime: string;
  timezone: string;
  status: string;
};

export type CreateBookingResponse = {
  booking: PublicBooking;
  notifications: { email: string; sms: string };
};

export function createBookingRequest(payload: {
  name: string;
  phone: string;
  email: string;
  date: string;
  startTime: string;
}): Promise<CreateBookingResponse> {
  return request<CreateBookingResponse>('/api/bookings', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
