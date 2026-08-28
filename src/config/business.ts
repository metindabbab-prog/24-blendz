/**
 * 24 BLENDZ — single source of truth for every business rule.
 *
 * Nothing in this file may be duplicated elsewhere in the codebase. Prices,
 * durations, opening hours and contact details are read from here (or, for the
 * schedule, from the admin-editable database rows seeded from here).
 */

export const TIMEZONE = 'Europe/Stockholm' as const;

/** Currency is fixed: this is a single-location Swedish salon. */
export const CURRENCY = 'SEK' as const;

/**
 * The one service 24 BLENDZ sells. The price here is authoritative — the server
 * always re-reads it when creating a booking, so a tampered client payload
 * cannot change what is charged.
 */
export const SERVICE = {
  id: 'klippning',
  name: 'Klippning',
  nameEn: 'Haircut',
  description: 'Klippning med maskin och sax, kantning och styling.',
  /** Minutes. Change this one number to re-shape every slot in the app. */
  durationMinutes: 30,
  /** Whole SEK. */
  priceSek: 100,
} as const;

/**
 * Bookings are confirmed the moment the server accepts them, so the customer's
 * confirmation screen is telling the truth. Set to false to make new bookings
 * land as PENDING and require the barber to confirm each one in the dashboard.
 */
export const AUTO_CONFIRM_BOOKINGS = true;

/** How far ahead a customer must book, in minutes. Blocks "book it 2 min from now". */
export const MINIMUM_LEAD_MINUTES = 30;

/** How many days into the future the date picker offers. */
export const BOOKING_WINDOW_DAYS = 60;

/** 0 = Sunday … 6 = Saturday (matches JS getDay). */
export type WeekdayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type DaySchedule = {
  weekday: WeekdayIndex;
  isOpen: boolean;
  /** Local wall-clock "HH:mm" in TIMEZONE. */
  opensAt: string;
  closesAt: string;
};

/** Default schedule: Mon–Fri 16:00–22:00, weekends closed. Admin-editable at runtime. */
export const DEFAULT_SCHEDULE: readonly DaySchedule[] = [
  { weekday: 0, isOpen: false, opensAt: '16:00', closesAt: '22:00' },
  { weekday: 1, isOpen: true, opensAt: '16:00', closesAt: '22:00' },
  { weekday: 2, isOpen: true, opensAt: '16:00', closesAt: '22:00' },
  { weekday: 3, isOpen: true, opensAt: '16:00', closesAt: '22:00' },
  { weekday: 4, isOpen: true, opensAt: '16:00', closesAt: '22:00' },
  { weekday: 5, isOpen: true, opensAt: '16:00', closesAt: '22:00' },
  { weekday: 6, isOpen: false, opensAt: '16:00', closesAt: '22:00' },
] as const;

export const WEEKDAY_NAMES_SV = [
  'Söndag',
  'Måndag',
  'Tisdag',
  'Onsdag',
  'Torsdag',
  'Fredag',
  'Lördag',
] as const;

export const WEEKDAY_SHORT_SV = ['Sön', 'Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör'] as const;

export const MONTH_NAMES_SV = [
  'Januari',
  'Februari',
  'Mars',
  'April',
  'Maj',
  'Juni',
  'Juli',
  'Augusti',
  'September',
  'Oktober',
  'November',
  'December',
] as const;

/**
 * Verified business facts only. No street address is listed because none has
 * been verified — do not add one here without confirmation from the owner.
 */
export const BUSINESS = {
  name: '24 BLENDZ',
  tagline: 'Barber i Lidköping',
  phone: '076 232 7108',
  phoneE164: '+46762327108',
  email: 'alizakariaa5566@gmail.com',
  venue: 'Hårstudio Salong',
  city: 'Lidköping',
  country: 'Sverige',
  landmark: 'Nära ICA Maggan',
  /** Maps query built only from verified parts. */
  mapsQuery: 'Hårstudio Salong, Lidköping',
} as const;

export const MAPS_URL = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
  BUSINESS.mapsQuery,
)}`;

export const TEL_URL = `tel:${BUSINESS.phoneE164}`;
export const MAILTO_URL = `mailto:${BUSINESS.email}`;

/**
 * Anything with the shape of a schedule row — the seeded default or a live row
 * read from the database.
 */
export type ScheduleLike = readonly {
  weekday: number;
  isOpen: boolean;
  opensAt: string;
  closesAt: string;
}[];

export type ScheduleSummary = {
  /** "Mån–Fre 16:00–22:00" */
  hours: string;
  /** "Mån–fre" */
  days: string;
  /** "16:00–22:00" */
  times: string;
  /** "16–22", for tight stat blocks */
  timesShort: string;
  /** "Stängt lördag och söndag". Empty when the salon is open every day. */
  closed: string;
  /** The open days, for structured data. */
  open: Array<{ weekday: number; opensAt: string; closesAt: string }>;
};

/** Swedish list: "lördag", "lördag och söndag", "fredag, lördag och söndag". */
function joinSv(parts: string[]): string {
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0]!;
  return `${parts.slice(0, -1).join(', ')} och ${parts[parts.length - 1]}`;
}

/** Drops a leading zero so "16:00" reads as "16" in compact contexts. */
function hourOnly(time: string): string {
  const hour = Number(time.slice(0, 2));
  return String(hour);
}

/**
 * Every human-readable statement of opening hours, derived from one schedule.
 *
 * The schedule is a required argument on purpose. It used to default to
 * `DEFAULT_SCHEDULE`, and because no caller ever passed anything the entire
 * public site — including the meta description and the schema.org opening
 * hours — kept advertising the seeded constant after the barber edited his
 * hours in the dashboard.
 */
export function describeSchedule(schedule: ScheduleLike): ScheduleSummary {
  /** Monday-first index, so runs group the way the week is actually read. */
  const order = (weekday: number) => (weekday + 6) % 7;

  const ordered = [...schedule].sort((a, b) => order(a.weekday) - order(b.weekday));
  const open = ordered.filter((day) => day.isOpen);
  const closedDays = ordered.filter((day) => !day.isOpen);
  const closed = closedDays.length
    ? `Stängt ${joinSv(closedDays.map((day) => WEEKDAY_NAMES_SV[day.weekday]!.toLowerCase()))}`
    : '';

  if (open.length === 0) {
    return { hours: 'Stängt', days: '—', times: '—', timesShort: '—', closed: 'Stängt tills vidare', open: [] };
  }

  /**
   * Consecutive days that share hours collapse into one run, so five identical
   * weekdays read "Mån–Fre 16:00–22:00" rather than being spelled out five
   * times — which matters most in the meta description, where search engines
   * cut off at around 160 characters.
   */
  type Run = { days: typeof open; opensAt: string; closesAt: string };
  const runs: Run[] = [];

  for (const day of open) {
    const last = runs[runs.length - 1];
    const previous = last?.days[last.days.length - 1];
    const isNext = previous !== undefined && order(day.weekday) === order(previous.weekday) + 1;

    if (last && isNext && last.opensAt === day.opensAt && last.closesAt === day.closesAt) {
      last.days.push(day);
    } else {
      runs.push({ days: [day], opensAt: day.opensAt, closesAt: day.closesAt });
    }
  }

  const runLabel = (run: Run): string => {
    const first = run.days[0]!;
    const last = run.days[run.days.length - 1]!;
    return run.days.length > 1
      ? `${WEEKDAY_SHORT_SV[first.weekday]}–${WEEKDAY_SHORT_SV[last.weekday]}`
      : `${WEEKDAY_SHORT_SV[first.weekday]}`;
  };

  const first = open[0]!;
  const uniformHours = open.every((d) => d.opensAt === first.opensAt && d.closesAt === first.closesAt);
  const days = runs.map(runLabel).join(', ');
  const openList = open.map((d) => ({ weekday: d.weekday, opensAt: d.opensAt, closesAt: d.closesAt }));

  if (uniformHours) {
    const times = `${first.opensAt}–${first.closesAt}`;
    return {
      hours: `${days} ${times}`,
      days,
      times,
      timesShort: `${hourOnly(first.opensAt)}–${hourOnly(first.closesAt)}`,
      closed,
      open: openList,
    };
  }

  return {
    hours: runs.map((run) => `${runLabel(run)} ${run.opensAt}–${run.closesAt}`).join(', '),
    days,
    times: 'Varierar',
    timesShort: 'Varierar',
    closed,
    open: openList,
  };
}

/** Convenience for the one-line form. */
export function openingHoursLine(schedule: ScheduleLike): string {
  return describeSchedule(schedule).hours;
}

export function formatPrice(sek: number = SERVICE.priceSek): string {
  return `${sek} kr`;
}
