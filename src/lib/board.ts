import { TIMEZONE } from '@/config/business';
import { firstAvailableDate, getDayAvailability } from '@/lib/availability-service';
import { addDays, formatDateLongSv, nowInZone, toMinutes, type DateStr } from '@/lib/time';

export type BoardData = {
  /** null when nothing is bookable anywhere in the window. */
  date: DateStr | null;
  /** "Ledigt ikväll", "Ledigt imorgon", "Ledigt fredag 4 september". */
  label: string;
  times: string[];
  /** How many more free times exist beyond the ones listed. */
  overflow: number;
  today: DateStr;
};

const MAX_TIMES = 12;

/**
 * Data for the hero board: the next evening that still has room, and the
 * actual times left on it. Computed on the server so it is correct and
 * on screen at first paint, with no loading state and no guessing.
 */
export async function getBoardData(now: Date = new Date()): Promise<BoardData> {
  const today = nowInZone(TIMEZONE, now).date;

  const todayAvailability = await getDayAvailability(today, { now });
  const freeToday = todayAvailability.slots.filter((slot) => slot.available);

  if (freeToday.length > 0) {
    const opensLate = todayAvailability.opensAt !== null && toMinutes(todayAvailability.opensAt) >= 16 * 60;
    return {
      date: today,
      label: opensLate ? 'Ledigt ikväll' : 'Ledigt idag',
      times: freeToday.slice(0, MAX_TIMES).map((slot) => slot.startTime),
      overflow: Math.max(0, freeToday.length - MAX_TIMES),
      today,
    };
  }

  const next = await firstAvailableDate({ now });
  if (!next) {
    return { date: null, label: 'Inga lediga tider just nu', times: [], overflow: 0, today };
  }

  const availability = await getDayAvailability(next, { now });
  const free = availability.slots.filter((slot) => slot.available);
  const label = next === addDays(today, 1) ? 'Ledigt imorgon' : `Ledigt ${formatDateLongSv(next).toLowerCase()}`;

  return {
    date: next,
    label,
    times: free.slice(0, MAX_TIMES).map((slot) => slot.startTime),
    overflow: Math.max(0, free.length - MAX_TIMES),
    today,
  };
}
