import type { DateStr, TimeStr } from '@/lib/time';

export const BOOKING_STATUSES = ['PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type Booking = {
  id: string;
  customerName: string;
  /** Stored in E.164, e.g. +46762327108. */
  customerPhone: string;
  customerEmail: string | null;
  serviceId: string;
  serviceName: string;
  priceSek: number;
  currency: string;
  date: DateStr;
  startTime: TimeStr;
  endTime: TimeStr;
  startUtc: string;
  endUtc: string;
  timezone: string;
  status: BookingStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BlockedTime = {
  id: string;
  date: DateStr;
  startTime: TimeStr;
  endTime: TimeStr;
  reason: string | null;
  createdAt: string;
};

export type DayScheduleRow = {
  weekday: number;
  isOpen: boolean;
  opensAt: TimeStr;
  closesAt: TimeStr;
  updatedAt: string;
};

export type Slot = {
  startTime: TimeStr;
  endTime: TimeStr;
  available: boolean;
};

export type DayAvailability = {
  date: DateStr;
  isOpen: boolean;
  /** Why the day has no slots, when it has none. */
  closedReason: 'WEEKLY_CLOSED' | 'PAST' | 'OUT_OF_WINDOW' | null;
  opensAt: TimeStr | null;
  closesAt: TimeStr | null;
  slots: Slot[];
  timezone: string;
};

/** What the client needs to render the date picker without guessing anything. */
export type CalendarDay = {
  date: DateStr;
  weekday: number;
  selectable: boolean;
  /** Number of free slots. 0 with selectable=false means closed or fully booked. */
  freeSlots: number;
};
