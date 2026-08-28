import { describe, expect, it } from 'vitest';
import { DEFAULT_SCHEDULE, describeSchedule, openingHoursLine, type ScheduleLike } from '@/config/business';

/**
 * Every human-readable statement of opening hours on the site is derived here.
 *
 * This used to default to the seeded `DEFAULT_SCHEDULE`, and no caller ever
 * passed anything — so the hero, the footer, the FAQ, the ticker, the meta
 * description and the schema.org `openingHoursSpecification` all kept
 * advertising Mon–Fri 16:00–22:00 after the barber changed his hours in the
 * dashboard. Google was being served hours that were no longer true.
 */

function schedule(days: Array<{ weekday: number; isOpen: boolean; opensAt?: string; closesAt?: string }>): ScheduleLike {
  return days.map((day) => ({
    weekday: day.weekday,
    isOpen: day.isOpen,
    opensAt: day.opensAt ?? '16:00',
    closesAt: day.closesAt ?? '22:00',
  }));
}

const WEEKDAYS_ONLY = schedule([
  { weekday: 0, isOpen: false },
  { weekday: 1, isOpen: true },
  { weekday: 2, isOpen: true },
  { weekday: 3, isOpen: true },
  { weekday: 4, isOpen: true },
  { weekday: 5, isOpen: true },
  { weekday: 6, isOpen: false },
]);

describe('describing the default schedule', () => {
  it('matches the seeded configuration', () => {
    const summary = describeSchedule(DEFAULT_SCHEDULE);
    expect(summary.hours).toBe('Mån–Fre 16:00–22:00');
    expect(summary.days).toBe('Mån–Fre');
    expect(summary.times).toBe('16:00–22:00');
    expect(summary.timesShort).toBe('16–22');
    expect(summary.closed).toBe('Stängt lördag och söndag');
    expect(summary.open).toHaveLength(5);
  });

  it('exposes the open days for structured data', () => {
    expect(describeSchedule(DEFAULT_SCHEDULE).open.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5]);
  });

  it('openingHoursLine agrees with the summary', () => {
    expect(openingHoursLine(DEFAULT_SCHEDULE)).toBe(describeSchedule(DEFAULT_SCHEDULE).hours);
  });
});

describe('reacting to a schedule the barber changed', () => {
  it('follows a newly opened Saturday', () => {
    const withSaturday = schedule([
      { weekday: 0, isOpen: false },
      { weekday: 1, isOpen: true },
      { weekday: 2, isOpen: true },
      { weekday: 3, isOpen: true },
      { weekday: 4, isOpen: true },
      { weekday: 5, isOpen: true },
      { weekday: 6, isOpen: true },
    ]);

    const summary = describeSchedule(withSaturday);
    expect(summary.hours).toBe('Mån–Lör 16:00–22:00');
    expect(summary.timesShort).toBe('16–22');
    expect(summary.closed).toBe('Stängt söndag');
    expect(summary.open.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('follows changed times', () => {
    const earlier = WEEKDAYS_ONLY.map((day) => ({ ...day, opensAt: '09:00', closesAt: '17:30' }));
    const summary = describeSchedule(earlier);
    expect(summary.hours).toBe('Mån–Fre 09:00–17:30');
    expect(summary.times).toBe('09:00–17:30');
    expect(summary.timesShort).toBe('9–17');
  });

  it('spells out non-contiguous open days', () => {
    const monWedFri = schedule([
      { weekday: 0, isOpen: false },
      { weekday: 1, isOpen: true },
      { weekday: 2, isOpen: false },
      { weekday: 3, isOpen: true },
      { weekday: 4, isOpen: false },
      { weekday: 5, isOpen: true },
      { weekday: 6, isOpen: false },
    ]);

    const summary = describeSchedule(monWedFri);
    expect(summary.hours).toBe('Mån, Ons, Fre 16:00–22:00');
    expect(summary.open.map((d) => d.weekday)).toEqual([1, 3, 5]);
  });

  it('spells out days whose hours differ from one another', () => {
    const mixed = schedule([
      { weekday: 0, isOpen: false },
      { weekday: 1, isOpen: true, opensAt: '16:00', closesAt: '22:00' },
      { weekday: 2, isOpen: true, opensAt: '12:00', closesAt: '18:00' },
      { weekday: 3, isOpen: false },
      { weekday: 4, isOpen: false },
      { weekday: 5, isOpen: false },
      { weekday: 6, isOpen: false },
    ]);

    const summary = describeSchedule(mixed);
    expect(summary.hours).toBe('Mån 16:00–22:00, Tis 12:00–18:00');
    expect(summary.open).toHaveLength(2);
  });

  it('groups the weekdays and states a differing Saturday separately', () => {
    // The verbose alternative — spelling out all six days — overruns the ~160
    // characters a search engine will show of the meta description.
    const saturdayDiffers = schedule([
      { weekday: 0, isOpen: false },
      { weekday: 1, isOpen: true },
      { weekday: 2, isOpen: true },
      { weekday: 3, isOpen: true },
      { weekday: 4, isOpen: true },
      { weekday: 5, isOpen: true },
      { weekday: 6, isOpen: true, opensAt: '12:00', closesAt: '18:00' },
    ]);

    const summary = describeSchedule(saturdayDiffers);
    expect(summary.hours).toBe('Mån–Fre 16:00–22:00, Lör 12:00–18:00');
    expect(summary.days).toBe('Mån–Fre, Lör');
    expect(summary.times).toBe('Varierar');
    expect(summary.closed).toBe('Stängt söndag');
  });

  it('lists three or more closed days with Swedish punctuation', () => {
    const monTue = schedule([
      { weekday: 0, isOpen: false },
      { weekday: 1, isOpen: true },
      { weekday: 2, isOpen: true },
      { weekday: 3, isOpen: false },
      { weekday: 4, isOpen: false },
      { weekday: 5, isOpen: false },
      { weekday: 6, isOpen: false },
    ]);

    expect(describeSchedule(monTue).closed).toBe('Stängt onsdag, torsdag, fredag, lördag och söndag');
  });

  it('says nothing about closures when the salon is open every day', () => {
    const everyDay = schedule([0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, isOpen: true })));
    expect(describeSchedule(everyDay).closed).toBe('');
  });

  it('survives a fully closed salon without inventing hours', () => {
    const shut = schedule([0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, isOpen: false })));
    const summary = describeSchedule(shut);
    expect(summary.hours).toBe('Stängt');
    expect(summary.open).toEqual([]);
  });

  it('does not depend on the order rows arrive in', () => {
    const shuffled = [...WEEKDAYS_ONLY].reverse();
    expect(describeSchedule(shuffled).hours).toBe(describeSchedule(WEEKDAYS_ONLY).hours);
  });
});
