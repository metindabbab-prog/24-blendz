'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { BUSINESS, SERVICE, type ScheduleSummary } from '@/config/business';
import { useBooking, type Step } from '@/components/booking/BookingProvider';
import { DatePicker } from '@/components/booking/DatePicker';
import { TimeSlots } from '@/components/booking/TimeSlots';
import { DetailsForm, type DetailsValues } from '@/components/booking/DetailsForm';
import { Confirmation } from '@/components/booking/Confirmation';
import { AutoHeight } from '@/components/ui/AutoHeight';
import { Logo } from '@/components/ui/Logo';
import {
  BookingApiError,
  createBookingRequest,
  fetchAvailability,
  fetchCalendar,
  type AvailabilityResponse,
  type CalendarResponse,
  type ClientError,
  type PublicBooking,
} from '@/lib/client-api';
import { DURATION, stepEnter } from '@/lib/motion';
import { formatDateLongSv, formatDateShortSv } from '@/lib/time';

const STEP_LABELS: Record<Step, string> = {
  date: 'Datum',
  time: 'Tid',
  details: 'Uppgifter',
};

const STEPS: Step[] = ['date', 'time', 'details'];

function toClientError(error: unknown): ClientError {
  if (error instanceof BookingApiError) {
    return { code: error.code, title: error.title, message: error.message, fields: error.fields };
  }
  return {
    code: 'SERVER_ERROR',
    title: 'Tjänsten svarar inte',
    message: 'Något oväntat hände. Försök igen om en stund.',
  };
}

/**
 * Fetched data is tagged with what it was fetched for, so "is this loading?" is
 * derived rather than a second piece of state to keep in sync — and a response
 * for one day can never render as another day's availability.
 */
type Fetched<T> = { key: string; data: T | null; error: ClientError | null };

export function BookingSection({ logoSrc, hours }: { logoSrc: string; hours: ScheduleSummary }) {
  const {
    selection,
    step,
    selectDate,
    selectTime,
    clearTime,
    goToStep,
    reset,
    clearFlowParams,
    registerJumpTarget,
  } = useBooking();
  const reduced = useReducedMotion() ?? false;
  const sectionRef = useRef<HTMLElement>(null);

  const [calendarToken, setCalendarToken] = useState(0);
  const [calendarState, setCalendarState] = useState<Fetched<CalendarResponse> | null>(null);

  const [availabilityToken, setAvailabilityToken] = useState(0);
  const [availabilityState, setAvailabilityState] = useState<Fetched<AvailabilityResponse> | null>(null);

  // Kept outside the form so a validation error never wipes what was typed.
  const [details, setDetails] = useState<DetailsValues>({ name: '', phone: '', email: '' });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<ClientError | null>(null);
  const [result, setResult] = useState<{ booking: PublicBooking; emailSent: boolean } | null>(null);
  const [slotLostNotice, setSlotLostNotice] = useState<string | null>(null);

  // A completed booking owns the view regardless of what the URL says.
  const view: Step | 'done' = result ? 'done' : step;

  const selectionRef = useRef(selection);
  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  useEffect(() => {
    registerJumpTarget(sectionRef.current);
  }, [registerJumpTarget]);

  /**
   * A link shared for a particular time renders on the right step, but nothing
   * moved the viewport — the customer landed on the hero with the form two and
   * a half screens below. Jump straight to it, without a scroll animation,
   * because this is a starting position rather than a transition.
   */
  const arrivedDeepLinked = useRef(step !== 'date');
  useEffect(() => {
    if (!arrivedDeepLinked.current) return;
    arrivedDeepLinked.current = false;
    sectionRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
  }, []);

  /* ---------------- calendar ---------------- */

  const calendarKey = `calendar#${calendarToken}`;
  const calendarCurrent = calendarState?.key === calendarKey ? calendarState : null;
  const calendar = calendarCurrent?.data ?? null;
  const calendarError = calendarCurrent?.error ?? null;

  useEffect(() => {
    const controller = new AbortController();

    fetchCalendar(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setCalendarState({ key: calendarKey, data, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setCalendarState({ key: calendarKey, data: null, error: toClientError(error) });
      });

    return () => controller.abort();
  }, [calendarKey]);

  const reloadCalendar = useCallback(() => setCalendarToken((token) => token + 1), []);

  /* ---------------- availability for the chosen day ---------------- */

  const availabilityKey = selection.date ? `${selection.date}#${availabilityToken}` : null;
  const availabilityCurrent =
    availabilityKey && availabilityState?.key === availabilityKey ? availabilityState : null;
  const availability = availabilityCurrent?.data ?? null;
  const availabilityError = availabilityCurrent?.error ?? null;
  const availabilityLoading = selection.date !== null && availabilityCurrent === null;

  useEffect(() => {
    const date = selection.date;
    if (!date || !availabilityKey) return;

    const controller = new AbortController();

    fetchAvailability(date, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setAvailabilityState({ key: availabilityKey, data, error: null });

        // A time chosen from the hero board — or restored from a shared link —
        // can be gone by the time it is used. When fresh availability
        // disagrees, say so and step back rather than letting someone fill in a
        // form for a slot that no longer exists.
        const wanted = selectionRef.current.startTime;
        if (wanted && !data.slots.find((slot) => slot.startTime === wanted)?.available) {
          setSlotLostNotice(`${wanted} är inte längre ledig. Välj en annan tid.`);
          clearTime();
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setAvailabilityState({ key: availabilityKey, data: null, error: toClientError(error) });
      });

    return () => controller.abort();
  }, [availabilityKey, selection.date, clearTime]);

  const reloadAvailability = useCallback(() => setAvailabilityToken((token) => token + 1), []);

  /* ---------------- actions ---------------- */

  const handleSelectDate = (date: string) => {
    setSlotLostNotice(null);
    selectDate(date);
  };

  const handleSelectTime = (time: string) => {
    setSlotLostNotice(null);
    selectTime(time);
  };

  const startOver = useCallback(() => {
    setResult(null);
    setSubmitError(null);
    setSlotLostNotice(null);
    setDetails({ name: '', phone: '', email: '' });
    reset();
    reloadCalendar();
  }, [reset, reloadCalendar]);

  const handleSubmit = async () => {
    if (!selection.date || !selection.startTime || submitting) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const response = await createBookingRequest({
        name: details.name.trim(),
        phone: details.phone.trim(),
        email: details.email.trim(),
        date: selection.date,
        startTime: selection.startTime,
      });

      setResult({ booking: response.booking, emailSent: response.notifications.email === 'SENT' });
      // Drop ?steg=details&tid=… now the booking exists. Left in place, a
      // refresh re-ran the stale-slot check against the slot the customer had
      // just taken and told them it was no longer free.
      clearFlowParams();
      sectionRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      reloadCalendar();
    } catch (error) {
      const clientError = toClientError(error);
      setSubmitError(clientError);

      // The slot went while the form was open: refresh and send them back to
      // the list with the reason spelled out.
      if (
        clientError.code === 'SLOT_TAKEN' ||
        clientError.code === 'SLOT_UNAVAILABLE' ||
        clientError.code === 'TOO_SOON'
      ) {
        setSlotLostNotice(clientError.message);
        clearTime();
        reloadAvailability();
        reloadCalendar();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const selectedSlot = availability?.slots.find((slot) => slot.startTime === selection.startTime);
  const currentIndex = STEPS.indexOf(step);
  const enter = stepEnter(reduced);

  return (
    <section
      id="boka"
      ref={sectionRef}
      className="section relative"
      style={{ scrollMarginTop: 'var(--header-height)' }}
    >
      <div className="shell">
        <div className="booking-grid">
          <BookingSummary
            logoSrc={logoSrc}
            date={selection.date}
            slot={selectedSlot ?? null}
            done={view === 'done'}
          />

          <div>
            {view !== 'done' && (
              <>
                <h2 className="eyebrow">Boka tid</h2>
                <Stepper current={currentIndex} />
              </>
            )}

            {/*
              A keyed element, not AnimatePresence. Presence animations only
              unmount the outgoing step once their exit reports completion — so
              a dropped frame leaves a ghost form sitting under the
              confirmation, still saying "Bekräftar…". Keying makes React swap
              immediately; only the entrance is animated, and AutoHeight keeps
              the layout from jumping during the swap.
            */}
            <AutoHeight className="mt-8">
              <motion.div key={view} initial={enter.initial} animate={enter.animate}>
                  {view === 'date' && (
                    <StepDate
                      calendar={calendar}
                      calendarError={calendarError}
                      selected={selection.date}
                      onSelect={handleSelectDate}
                      onRetry={reloadCalendar}
                      closedLine={hours.closed}
                    />
                  )}

                  {view === 'time' && selection.date && (
                    <div>
                      <StepHeading
                        title={formatDateLongSv(selection.date)}
                        onBack={() => goToStep('date')}
                        backLabel="Byt datum"
                      />
                      {slotLostNotice && (
                        <div role="alert" className="notice notice-error mb-6">
                          <WarningGlyph />
                          <span>{slotLostNotice}</span>
                        </div>
                      )}
                      <TimeSlots
                        availability={availability}
                        loading={availabilityLoading}
                        error={availabilityError}
                        selected={selection.startTime}
                        onSelect={handleSelectTime}
                        onRetry={reloadAvailability}
                      />
                    </div>
                  )}

                  {view === 'details' && selection.date && selection.startTime && (
                    <div>
                      <StepHeading
                        title="Dina uppgifter"
                        onBack={() => goToStep('time')}
                        backLabel="Byt tid"
                      />
                      <DetailsForm
                        date={selection.date}
                        startTime={selection.startTime}
                        endTime={selectedSlot?.endTime ?? null}
                        values={details}
                        onChange={setDetails}
                        onSubmit={handleSubmit}
                        submitting={submitting}
                        error={submitError}
                      />
                    </div>
                  )}

                  {view === 'done' && result && (
                    <Confirmation
                      booking={result.booking}
                      emailSent={result.emailSent}
                      onBookAnother={startOver}
                    />
                  )}
              </motion.div>
            </AutoHeight>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Summary                                                             */
/* ------------------------------------------------------------------ */

/**
 * What is being booked, always on screen. A full card beside the flow on
 * desktop; a single compact strip above it on phones, where vertical space is
 * the scarce resource.
 */
function BookingSummary({
  logoSrc,
  date,
  slot,
  done,
}: {
  logoSrc: string;
  date: string | null;
  slot: { startTime: string; endTime: string } | null;
  done: boolean;
}) {
  const hasSelection = Boolean(date) && !done;

  return (
    <aside className="booking-summary">
      {/*
        Phones: one strip carrying all four facts at once — brand, price, date
        and time. It used to swap the price out for the time as soon as a slot
        was picked, so the price vanished at the exact moment of commitment.
      */}
      <div className="panel flex items-center gap-3 p-3 lg:hidden">
        <Logo src={logoSrc} size={34} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[1.05rem] leading-tight text-primary">
            {SERVICE.name}
            <span className="tnum text-muted">
              {' · '}
              {SERVICE.priceSek} kr
            </span>
          </p>
          <p className="t-caption truncate">
            {hasSelection && date
              ? `${formatDateShortSv(date)}${slot ? ` · ${slot.startTime}–${slot.endTime}` : ''}`
              : `${BUSINESS.venue}, ${BUSINESS.city}`}
          </p>
        </div>
      </div>

      {/* --- desktop: the full card --- */}
      <div className="panel-raised relative hidden overflow-hidden lg:block">
        {/* A single light above the card, falling off before the record. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-32"
          style={{
            background: 'radial-gradient(80% 100% at 30% 0%, rgb(255 255 255 / 0.06), transparent 72%)',
          }}
        />

        <div className="relative p-7">
          <Logo src={logoSrc} size={50} plate />
          <p className="t-caption mt-6">
            {BUSINESS.venue}, {BUSINESS.city}
          </p>
        </div>

        <div className="rule-top relative flex items-baseline justify-between gap-4 px-7 py-5">
          <div>
            <span className="font-display text-[1.3rem] leading-none text-primary">
              {SERVICE.name}
            </span>
            <p className="t-caption tnum mt-2">{SERVICE.durationMinutes} minuter</p>
          </div>
          <span className="font-display text-[1.55rem] leading-none text-primary">
            {SERVICE.priceSek} kr
          </span>
        </div>

        {/*
          The selection appears by expanding the card, not by replacing what is
          in it. Grid 0fr → 1fr, so the height animates without the rest of the
          rail jumping and without anything waiting on an animation to unmount.
        */}
        <div className="collapsible relative" data-open={hasSelection && date ? 'true' : undefined}>
          <div>
            <div className="rule-top px-7 py-5">
              <p className="eyebrow eyebrow-sm">Din tid</p>
              <p className="t-metric mt-3 text-[1.02rem] text-primary">
                {date ? formatDateLongSv(date) : ''}
              </p>
              {slot && (
                <p className="font-display tnum mt-1.5 text-[1.85rem] leading-none text-primary">
                  {slot.startTime}–{slot.endTime}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Steps                                                               */
/* ------------------------------------------------------------------ */

function StepDate({
  calendar,
  calendarError,
  selected,
  onSelect,
  onRetry,
  closedLine,
}: {
  calendar: CalendarResponse | null;
  calendarError: ClientError | null;
  selected: string | null;
  onSelect: (date: string) => void;
  onRetry: () => void;
  closedLine: string;
}) {
  if (calendarError) {
    return (
      <div role="alert" className="notice notice-error flex-col items-start">
        <p className="font-display text-lg text-primary">{calendarError.title}</p>
        <p className="mt-2 text-sm">{calendarError.message}</p>
        <button type="button" className="btn btn-secondary btn-sm mt-5" onClick={onRetry}>
          Försök igen
        </button>
      </div>
    );
  }

  if (!calendar) {
    return (
      <div aria-busy="true" aria-live="polite">
        <p className="text-sm text-muted">Hämtar kalendern…</p>
        <div className="mt-6 grid grid-cols-7 gap-1.5 sm:gap-2">
          {Array.from({ length: 35 }, (_, i) => (
            <div key={i} className="slot-skeleton" style={{ minHeight: 0, aspectRatio: '1 / 1' }} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <DatePicker
      days={calendar.days}
      today={calendar.today}
      selected={selected}
      onSelect={onSelect}
      closedLine={closedLine}
    />
  );
}

function StepHeading({ title, onBack, backLabel }: { title: string; onBack: () => void; backLabel: string }) {
  return (
    <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-display t-title text-primary">{title}</h3>
      <button type="button" className="btn btn-quiet btn-sm" onClick={onBack}>
        <BackGlyph />
        {backLabel}
      </button>
    </div>
  );
}

/** Progress as a filled track, so "where am I" is legible at a glance. */
function Stepper({ current }: { current: number }) {
  return (
    <ol className="mt-6 grid grid-cols-3 gap-2.5" aria-label="Steg i bokningen">
      {STEPS.map((key, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'todo';

        return (
          <li key={key} aria-current={state === 'current' ? 'step' : undefined}>
            <span
              className="block h-0.5 w-full"
              style={{
                background: state === 'todo' ? 'var(--color-border)' : 'var(--color-accent)',
                opacity: state === 'done' ? 0.4 : 1,
                transition: `background-color ${DURATION.emphasis}s var(--ease-nav), opacity ${DURATION.emphasis}s var(--ease-nav)`,
              }}
            />
            <span
              className="eyebrow eyebrow-sm mt-3 flex items-baseline gap-1.5"
              style={{
                color:
                  state === 'current'
                    ? 'var(--color-text-primary)'
                    : state === 'done'
                      ? 'var(--color-text-secondary)'
                      : 'var(--color-text-muted)',
                transition: `color ${DURATION.emphasis}s var(--ease-nav)`,
              }}
            >
              <span className="tnum">{index + 1}</span>
              <span className="truncate">{STEP_LABELS[key]}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function BackGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M8.5 3 L4.5 7 L8.5 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
    </svg>
  );
}

function WarningGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="mt-0.5 shrink-0">
      <path d="M9 1.5 L17 15.5 H1 Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M9 6.5 V10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="9" cy="12.6" r="0.9" fill="currentColor" />
    </svg>
  );
}
