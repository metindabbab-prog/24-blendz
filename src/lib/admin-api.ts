'use client';

import type { ApiErrorCode } from '@/lib/errors';
import type { BlockedTime, Booking, BookingStatus, DayScheduleRow } from '@/lib/types';

export type AdminError = { code: ApiErrorCode | 'NETWORK'; title: string; message: string };

export class AdminApiError extends Error implements AdminError {
  readonly code: ApiErrorCode | 'NETWORK';
  readonly title: string;

  constructor(error: AdminError) {
    super(error.message);
    this.name = 'AdminApiError';
    this.code = error.code;
    this.title = error.title;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    throw new AdminApiError({
      code: 'NETWORK',
      title: 'Ingen kontakt',
      message: 'Kunde inte nå servern. Kontrollera uppkopplingen.',
    });
  }

  const body = (await response.json().catch(() => null)) as
    | { error?: { code: ApiErrorCode; title: string; message: string } }
    | null;

  if (!response.ok) {
    if (body?.error) throw new AdminApiError(body.error);
    throw new AdminApiError({
      code: 'SERVER_ERROR',
      title: 'Serverfel',
      message: 'Något gick fel på servern.',
    });
  }

  return body as T;
}

export type TimelineEntry =
  | { kind: 'BOOKING'; startTime: string; endTime: string; past: boolean; booking: Booking }
  | { kind: 'BLOCKED'; startTime: string; endTime: string; past: boolean; block: BlockedTime }
  | { kind: 'FREE'; startTime: string; endTime: string; past: boolean };

export type Overview = {
  date: string;
  today: string;
  nowTime: string;
  timezone: string;
  isOpen: boolean;
  opensAt: string | null;
  closesAt: string | null;
  timeline: TimelineEntry[];
  cancelled: Booking[];
  blocks: BlockedTime[];
  stats: { booked: number; free: number; blocked: number; revenueSek: number };
};

export const adminApi = {
  overview: (date: string) => request<Overview>(`/api/admin/overview?date=${encodeURIComponent(date)}`),

  bookings: (view: string) =>
    request<{ view: string; today: string; bookings: Booking[] }>(
      `/api/admin/bookings?view=${encodeURIComponent(view)}`,
    ),

  setStatus: (id: string, status: BookingStatus) =>
    request<{ booking: Booking }>(`/api/admin/bookings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  createBlock: (payload: { date: string; startTime: string; endTime: string; reason?: string }) =>
    request<{ block: BlockedTime }>('/api/admin/blocks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteBlock: (id: string) => request<{ ok: true }>(`/api/admin/blocks/${id}`, { method: 'DELETE' }),

  schedule: () => request<{ schedule: DayScheduleRow[] }>('/api/admin/schedule'),

  updateSchedule: (days: Array<{ weekday: number; isOpen: boolean; opensAt: string; closesAt: string }>) =>
    request<{ schedule: DayScheduleRow[] }>('/api/admin/schedule', {
      method: 'PUT',
      body: JSON.stringify({ days }),
    }),

  logout: () => request<{ ok: true }>('/api/admin/logout', { method: 'POST' }),
};
