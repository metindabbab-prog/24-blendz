'use client';

import { motion, useReducedMotion } from 'motion/react';
import type { AvailabilityResponse, ClientError } from '@/lib/client-api';
import { reveal, staggerParent, STAGGER } from '@/lib/motion';

type TimeSlotsProps = {
  availability: AvailabilityResponse | null;
  loading: boolean;
  error: ClientError | null;
  selected: string | null;
  onSelect: (time: string) => void;
  onRetry: () => void;
};

export function TimeSlots({ availability, loading, error, selected, onSelect, onRetry }: TimeSlotsProps) {
  const reduced = useReducedMotion() ?? false;

  if (loading) {
    return (
      <div aria-live="polite" aria-busy="true">
        <p className="t-small text-muted">Kontrollerar lediga tider…</p>
        <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-2.5">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="slot-skeleton" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="notice notice-error flex-col items-start">
        <p className="font-display t-subheading text-primary">{error.title}</p>
        <p className="t-small mt-2">{error.message}</p>
        <button type="button" className="btn btn-secondary btn-sm mt-5" onClick={onRetry}>
          Försök igen
        </button>
      </div>
    );
  }

  if (!availability) return null;

  if (!availability.isOpen) {
    return (
      <div role="status" className="notice notice-neutral">
        <span>
          {availability.closedReason === 'PAST'
            ? 'Det datumet har passerat. Välj ett kommande datum.'
            : 'Salongen håller stängt det datumet. Välj en vardag.'}
        </span>
      </div>
    );
  }

  const free = availability.slots.filter((slot) => slot.available);

  if (free.length === 0) {
    return (
      <div role="status" className="notice notice-neutral flex-col items-start">
        <p className="font-display text-[1.25rem] leading-none text-primary">Fullbokat den dagen</p>
        <p className="t-small mt-2">Alla tider är tagna. Välj ett annat datum i kalendern.</p>
      </div>
    );
  }

  return (
    <div>
      <p className="t-small text-muted" aria-live="polite">
        <span className="tnum text-primary">{free.length}</span> lediga {free.length === 1 ? 'tid' : 'tider'}
        <span className="mx-2" aria-hidden="true">
          ·
        </span>
        <span className="tnum">{availability.service.durationMinutes} min</span> per klippning
      </p>

      <motion.div
        role="group"
        aria-label="Lediga tider"
        className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-2.5"
        variants={staggerParent(reduced, STAGGER.tight)}
        initial="hidden"
        animate="visible"
      >
        {availability.slots.map((slot) => (
          <motion.div key={slot.startTime} variants={reveal(reduced, 8)}>
            <button
              type="button"
              className="slot"
              disabled={!slot.available}
              aria-pressed={selected === slot.startTime}
              aria-label={
                slot.available
                  ? `${slot.startTime} till ${slot.endTime}`
                  : `${slot.startTime}, inte tillgänglig`
              }
              onClick={() => onSelect(slot.startTime)}
            >
              <span className="tnum">{slot.startTime}</span>
            </button>
          </motion.div>
        ))}
      </motion.div>

      <p className="t-caption mt-6">
        Överstrukna tider är redan bokade eller ligger för nära i tid.
      </p>
    </div>
  );
}
