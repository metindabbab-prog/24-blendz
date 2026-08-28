'use client';

import { useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { MONTH_NAMES_SV, WEEKDAY_NAMES_SV } from '@/config/business';
import { addDays, weekdayOf, type DateStr } from '@/lib/time';
import { DURATION, EASE } from '@/lib/motion';
import type { CalendarDay } from '@/lib/types';

/** Swedish weeks start on Monday. */
const WEEK_HEADS = ['Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'] as const;

function monthKey(date: DateStr): string {
  return date.slice(0, 7);
}

function firstOfMonth(key: string): DateStr {
  return `${key}-01`;
}

function daysInMonth(key: string): number {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number) as [number, number];
  const next = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Monday-first column index, 0–6. */
function columnOf(date: DateStr): number {
  return (weekdayOf(date) + 6) % 7;
}

type DatePickerProps = {
  days: CalendarDay[];
  today: DateStr;
  selected: DateStr | null;
  onSelect: (date: DateStr) => void;
  /** Derived from the live schedule, e.g. "Stängt lördag och söndag". */
  closedLine: string;
};

/**
 * Month calendar built for thumbs.
 *
 * Every cell is driven by `CalendarDay.selectable`, which the server computed
 * with the same engine the booking transaction uses. The picker decides
 * nothing — it draws what came back.
 *
 * The shortcut row above it exists because most bookings are for the next day
 * or two, and hunting through a grid for that is needless work.
 */
export function DatePicker({ days, today, selected, onSelect, closedLine }: DatePickerProps) {
  const byDate = useMemo(() => new Map(days.map((day) => [day.date, day])), [days]);
  const reduced = useReducedMotion() ?? false;

  const firstKey = monthKey(today);
  const lastKey = monthKey(days.at(-1)?.date ?? today);

  const [visibleMonth, setVisibleMonth] = useState(() => monthKey(selected ?? today));
  const [direction, setDirection] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);

  const canGoBack = visibleMonth > firstKey;
  const canGoForward = visibleMonth < lastKey;

  /**
   * Functional update, because taps arrive faster than React re-renders.
   * Reading `visibleMonth` from the render scope made three quick taps on the
   * arrow all compute the same next month, so two of them did nothing.
   */
  const changeMonth = (delta: number) => {
    setDirection(delta);
    setVisibleMonth((current) => {
      const next = shiftMonth(current, delta);
      return next < firstKey || next > lastKey ? current : next;
    });
  };

  /** The next few days that actually have room — the common case, one tap away. */
  const shortcuts = useMemo(() => {
    const tomorrow = addDays(today, 1);
    return days
      .filter((day) => day.selectable)
      .slice(0, 3)
      .map((day) => ({
        date: day.date,
        freeSlots: day.freeSlots,
        label:
          day.date === today
            ? 'Idag'
            : day.date === tomorrow
              ? 'Imorgon'
              : WEEKDAY_NAMES_SV[weekdayOf(day.date)]!.slice(0, 3),
        sub: `${Number(day.date.slice(8))} ${MONTH_NAMES_SV[Number(day.date.slice(5, 7)) - 1]!.toLowerCase().slice(0, 3)}`,
      }));
  }, [days, today]);

  const cells = useMemo(() => {
    const total = daysInMonth(visibleMonth);
    const lead = columnOf(firstOfMonth(visibleMonth));
    const out: Array<{ date: DateStr; day: number } | null> = Array.from({ length: lead }, () => null);

    for (let i = 0; i < total; i += 1) {
      out.push({ date: addDays(firstOfMonth(visibleMonth), i), day: i + 1 });
    }
    return out;
  }, [visibleMonth]);

  /** Arrow keys walk the grid, as a date control should. */
  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, date: DateStr) => {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const delta = moves[event.key];
    if (delta === undefined) return;

    event.preventDefault();
    const target = addDays(date, delta);
    if (monthKey(target) !== visibleMonth) {
      changeMonth(target < firstOfMonth(visibleMonth) ? -1 : 1);
    }
    requestAnimationFrame(() => {
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${target}"]`)?.focus();
    });
  };

  const [year, month] = visibleMonth.split('-').map(Number) as [number, number];
  const monthLabel = `${MONTH_NAMES_SV[month - 1]} ${year}`;

  return (
    <div>
      {shortcuts.length > 0 && (
        <div className="mb-8">
          <p className="eyebrow eyebrow-sm mb-3">Snabbval</p>
          <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
            {shortcuts.map((shortcut) => (
              <button
                key={shortcut.date}
                type="button"
                className="shortcut"
                aria-pressed={selected === shortcut.date}
                aria-label={`${shortcut.label} ${shortcut.sub}, ${shortcut.freeSlots} lediga tider`}
                onClick={() => onSelect(shortcut.date)}
              >
                <span className="font-display text-[1.35rem] leading-none">{shortcut.label}</span>
                <span className="t-caption tnum mt-1.5">{shortcut.sub}</span>
                <span className="t-caption tnum mt-auto pt-2">{shortcut.freeSlots} lediga</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mb-5 flex items-center justify-between gap-4">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ paddingInline: 14 }}
          onClick={() => changeMonth(-1)}
          disabled={!canGoBack}
          aria-label="Föregående månad"
        >
          <Chevron direction="left" />
        </button>

        {/*
          The heading is keyed on the same value as the grid and animates with
          the same direction and duration, so the two move as one object. A
          static heading over an animating grid is how a calendar ends up
          showing "Oktober" above August's dates for the length of a transition.
          The live region wraps the keyed element rather than sitting inside it,
          so a screen reader is told the month once per change.
        */}
        <p aria-live="polite" className="overflow-hidden">
          <motion.span
            key={visibleMonth}
            className="font-display block text-[1.4rem] leading-none text-primary"
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: direction * 22 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: reduced ? 0.12 : DURATION.standard, ease: EASE.reveal }}
          >
            {monthLabel}
          </motion.span>
        </p>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ paddingInline: 14 }}
          onClick={() => changeMonth(1)}
          disabled={!canGoForward}
          aria-label="Nästa månad"
        >
          <Chevron direction="right" />
        </button>
      </div>

      <div className="mb-2 grid grid-cols-7 gap-1 sm:gap-2" aria-hidden="true">
        {WEEK_HEADS.map((head) => (
          <span key={head} className="eyebrow eyebrow-sm py-1 text-center">
            {head}
          </span>
        ))}
      </div>

      {/*
        A keyed element, not AnimatePresence. A presence animation keeps the
        outgoing month mounted until its exit reports completion — and when that
        does not happen the heading advances while the grid does not, so the
        customer reads "Oktober" above October's neighbour's dates and taps the
        wrong day. Keying makes React swap immediately; only the entrance
        animates. The padding gives the focus ring room to draw inside the clip.
      */}
      <div className="month-clip">
        <motion.div
          key={visibleMonth}
          ref={gridRef}
          role="group"
          aria-label={`Kalender, ${monthLabel}`}
          className="grid grid-cols-7 gap-1 sm:gap-2"
          initial={reduced ? { opacity: 0 } : { opacity: 0, x: direction * 22 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: reduced ? 0.12 : DURATION.standard, ease: EASE.reveal }}
        >
            {cells.map((cell, index) => {
              if (!cell) return <span key={`pad-${index}`} role="presentation" />;

              const info = byDate.get(cell.date);
              const selectable = info?.selectable ?? false;
              const isSelected = selected === cell.date;

              return (
                <button
                  key={cell.date}
                  type="button"
                  data-date={cell.date}
                  disabled={!selectable}
                  aria-pressed={isSelected}
                  aria-label={`${cell.day} ${MONTH_NAMES_SV[month - 1]}${
                    selectable ? `, ${info?.freeSlots} lediga tider` : ', inga lediga tider'
                  }`}
                  onClick={() => onSelect(cell.date)}
                  onKeyDown={(event) => onKeyDown(event, cell.date)}
                  className="day-cell"
                  data-today={cell.date === today ? 'true' : undefined}
                >
                  <span className="tnum">{cell.day}</span>
                  {selectable && !isSelected && <span className="day-dot" aria-hidden="true" />}
                </button>
              );
            })}
        </motion.div>
      </div>

      <p className="t-caption mt-6 flex items-center gap-2">
        <span className="day-dot" style={{ position: 'static', transform: 'none' }} aria-hidden="true" />
        Dagar med lediga tider.{closedLine ? ` ${closedLine}.` : ''}
      </p>
    </div>
  );
}

function Chevron({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d={direction === 'left' ? 'M10 3 L5 8 L10 13' : 'M6 3 L11 8 L6 13'}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
    </svg>
  );
}
