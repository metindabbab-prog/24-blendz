'use client';

import { motion, useReducedMotion } from 'motion/react';
import { BUSINESS, MAPS_URL, TEL_URL } from '@/config/business';
import { formatPhoneSv } from '@/lib/phone';
import { formatDateLongSv } from '@/lib/time';
import { DURATION, EASE } from '@/lib/motion';
import type { PublicBooking } from '@/lib/client-api';

/**
 * Confirmation.
 *
 * Everything shown is read from the booking the server actually created —
 * including the reference, which is the real record id. The mark draws itself
 * once: a single deliberate moment, not a shower of confetti.
 */
export function Confirmation({
  booking,
  emailSent,
  onBookAnother,
}: {
  booking: PublicBooking;
  emailSent: boolean;
  onBookAnother: () => void;
}) {
  const reduced = useReducedMotion() ?? false;
  const firstName = booking.customerName.trim().split(/\s+/)[0] ?? booking.customerName;

  return (
    <motion.div
      initial={{ opacity: 0, y: reduced ? 0 : 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0.2 : DURATION.emphasis, ease: EASE.reveal }}
    >
      {/* Announced once, as a whole, rather than field by field. */}
      <p role="status" aria-live="polite" className="sr-only">
        Bokning bekräftad. {booking.serviceName} {formatDateLongSv(booking.date)} klockan{' '}
        {booking.startTime}. {booking.priceSek} kronor.
      </p>

      <div className="panel-raised relative overflow-hidden">
        {/* A soft light above the seal, falling off before it reaches the
            record below. The success moment is the one place on the page that
            gets its own light source. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-56"
          style={{
            background: 'radial-gradient(70% 100% at 50% 0%, rgb(255 255 255 / 0.075), transparent 70%)',
          }}
        />

        <div className="relative px-6 pb-10 pt-12 text-center sm:px-10 sm:pt-14">
          <SealMark reduced={reduced} />

          <h3 className="font-display t-display mt-8 text-primary">Bokad</h3>

          <p className="t-small mt-4 text-muted">
            Tack {firstName}, tiden är låst till dig.
          </p>
        </div>

        {/* The booking itself, as a record. */}
        <dl className="relative">
          <Row label="Tjänst" value={booking.serviceName} />
          <Row label="Datum" value={formatDateLongSv(booking.date)} />
          <Row label="Tid" value={`${booking.startTime}–${booking.endTime}`} big />
          <Row label="Pris" value={`${booking.priceSek} kr`} big />
          <Row label="Plats" value={`${BUSINESS.venue}, ${BUSINESS.city}`} />
          <Row label="Referens" value={booking.id.slice(0, 8).toUpperCase()} mono />
        </dl>
      </div>

      {/* Ranked: save the appointment, then the two ways to reach us, then
          the one action that throws this flow away. */}
      <div className="mt-6 grid gap-2.5">
        <a className="btn btn-primary" href={`/api/bookings/${booking.id}/ics`}>
          <CalendarGlyph />
          Lägg till i kalender
        </a>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <a className="btn btn-secondary" href={MAPS_URL} target="_blank" rel="noopener noreferrer">
            Hitta hit
          </a>
          <a className="btn btn-secondary" href={TEL_URL}>
            Ring {formatPhoneSv(BUSINESS.phone)}
          </a>
        </div>
        <button type="button" className="btn btn-quiet mt-1" onClick={onBookAnother}>
          Boka en till tid
        </button>
      </div>

      <p className="t-caption mt-7 text-center">
        {emailSent
          ? 'En bekräftelse är skickad till din e-post.'
          : `Behöver du ändra eller avboka? Ring eller sms:a ${formatPhoneSv(BUSINESS.phone)}.`}
      </p>
    </motion.div>
  );
}

/**
 * The seal: a ring that draws itself, then a check. Two strokes, one moment.
 * Under reduced motion it simply appears, already complete.
 */
function SealMark({ reduced }: { reduced: boolean }) {
  return (
    <motion.div
      className="mx-auto"
      style={{ width: 76, height: 76 }}
      initial={{ scale: reduced ? 1 : 0.85, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: reduced ? 0.2 : 0.5, ease: EASE.reveal }}
    >
      <svg viewBox="0 0 76 76" fill="none" aria-hidden="true">
        <motion.circle
          cx="38"
          cy="38"
          r="35"
          stroke="var(--color-accent)"
          strokeWidth="1.25"
          opacity="0.5"
          initial={{ pathLength: reduced ? 1 : 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: reduced ? 0 : 0.6, ease: EASE.reveal }}
          style={{ rotate: -90, transformOrigin: 'center' }}
        />
        <motion.path
          d="M24 39.5 L33.5 49 L52 30"
          stroke="var(--color-accent)"
          strokeWidth="3"
          strokeLinecap="square"
          initial={{ pathLength: reduced ? 1 : 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: reduced ? 0 : 0.4, delay: reduced ? 0 : 0.35, ease: EASE.reveal }}
        />
      </svg>
    </motion.div>
  );
}

/**
 * One row of the record.
 *
 * `big` is the only emphasis available — the time and the price. There is no
 * accent colour here because there is no accent colour anywhere: what makes a
 * value read as important is that it is larger and brighter, which survives
 * being printed, screenshotted or read by someone who cannot see hue.
 */
function Row({
  label,
  value,
  big = false,
  mono = false,
}: {
  label: string;
  value: string;
  big?: boolean;
  mono?: boolean;
}) {
  return (
    <div className="rule-top flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-6 py-5 sm:px-8">
      <dt className="eyebrow eyebrow-sm">{label}</dt>
      <dd
        className={`${big ? 'font-display text-[1.7rem] leading-none' : 't-metric text-[1.02rem]'} ${
          mono ? 'tnum' : ''
        } text-primary`}
        style={{ letterSpacing: mono ? '0.14em' : undefined }}
      >
        {value}
      </dd>
    </div>
  );
}

function CalendarGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="1.75" y="3.25" width="12.5" height="11" stroke="currentColor" strokeWidth="1.4" />
      <path d="M1.75 6.75 H14.25" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5 1.75 V4.25 M11 1.75 V4.25" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
    </svg>
  );
}
