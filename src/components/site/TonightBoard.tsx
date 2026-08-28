'use client';

import { motion, useReducedMotion } from 'motion/react';
import { useBooking } from '@/components/booking/BookingProvider';
import { SERVICE } from '@/config/business';
import { useSurfaceLight } from '@/components/ui/interaction';
import type { BoardData } from '@/lib/board';
import { EASE, STAGGER, reveal, staggerParent } from '@/lib/motion';
import { formatDateLongSv } from '@/lib/time';

/**
 * The board of times still open on the next evening with room.
 *
 * These are real slots from the availability engine, rendered on the server, so
 * the first thing a visitor sees is the thing they came for — no spinner, no
 * placeholder times. Tapping one drops them into the flow with that date and
 * time already chosen.
 *
 * Styled as an instrument rather than a card: a live pip, hairline rules,
 * tabular numerals, and a count that is a fact rather than a claim. It is the
 * one surface that carries the pointer light, because it is the one surface a
 * visitor is meant to reach into.
 */
export function TonightBoard({ board }: { board: BoardData }) {
  const { startBooking } = useBooking();
  const reduced = useReducedMotion() ?? false;
  const surface = useSurfaceLight<HTMLDivElement>();

  const empty = board.date === null || board.times.length === 0;
  const total = board.times.length + board.overflow;

  return (
    <div ref={surface} className="panel-raised lit relative">
      {/* --- header ---------------------------------------------------- */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rule-bottom px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          {!empty && <span className="pip pip-live" aria-hidden="true" />}
          <h2 className="eyebrow eyebrow-lit">{board.label}</h2>
        </div>
        {board.date && (
          <p className="t-caption tnum">{formatDateLongSv(board.date)}</p>
        )}
      </div>

      {empty ? (
        <div className="px-5 py-9 sm:px-6">
          <p className="t-small text-secondary">
            Allt är fullbokat den närmaste tiden. Öppna kalendern nedan för att se längre fram, eller
            ring så löser vi det.
          </p>
        </div>
      ) : (
        <>
          <motion.ul
            className="grid grid-cols-3 gap-2 p-5 sm:grid-cols-4 sm:gap-2.5 sm:p-6"
            variants={staggerParent(reduced, STAGGER.tight, 0.55)}
            initial="hidden"
            animate="visible"
          >
            {board.times.map((time) => (
              <motion.li key={time} variants={reveal(reduced, 10)}>
                <button
                  type="button"
                  className="slot"
                  onClick={() => startBooking({ date: board.date!, startTime: time })}
                >
                  <span className="sr-only">Boka </span>
                  <span className="tnum">{time}</span>
                </button>
              </motion.li>
            ))}
          </motion.ul>

          {/* --- footer: facts, not marketing --------------------------- */}
          <motion.div
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rule-top px-5 py-3.5 sm:px-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: reduced ? 0 : 0.9, duration: 0.4, ease: EASE.reveal }}
          >
            <p className="t-caption">
              <span className="tnum text-primary">{total}</span> lediga{' '}
              {total === 1 ? 'tid' : 'tider'}
              {board.overflow > 0 ? ` · ${board.times.length} visas` : ''}
            </p>
            <p className="t-caption tnum">{SERVICE.durationMinutes} min per klippning</p>
          </motion.div>
        </>
      )}
    </div>
  );
}
