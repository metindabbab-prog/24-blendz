'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { adminApi, AdminApiError, type Overview, type TimelineEntry } from '@/lib/admin-api';
import { formatPhoneSv, telHref } from '@/lib/phone';
import { addDays, formatDateLongSv, formatDateShortSv } from '@/lib/time';
import type { Booking, BookingStatus } from '@/lib/types';
import { Wordmark, type Brand } from '@/components/ui/Logo';
import { ScheduleEditor } from '@/components/admin/ScheduleEditor';
import { BlockForm } from '@/components/admin/BlockForm';

const VIEWS = [
  { id: 'today', label: 'Idag' },
  { id: 'week', label: 'Vecka' },
  { id: 'upcoming', label: 'Kommande' },
  { id: 'completed', label: 'Klara' },
  { id: 'cancelled', label: 'Avbokade' },
] as const;

type ViewId = (typeof VIEWS)[number]['id'];

export const STATUS_LABEL: Record<BookingStatus, string> = {
  PENDING: 'Väntar',
  CONFIRMED: 'Bekräftad',
  CANCELLED: 'Avbokad',
  COMPLETED: 'Klar',
  NO_SHOW: 'Uteblev',
};

/**
 * Status colour is a second signal, never the only one — every status is also
 * spelled out in words on the same line, and the timeline's marker bar carries
 * the state a third time. `warning` is the one place a chromatic value earns
 * its keep: a booking waiting on the barber is genuinely a warning.
 */
const STATUS_COLOR: Record<BookingStatus, string> = {
  PENDING: 'var(--color-warning)',
  CONFIRMED: 'var(--color-success)',
  CANCELLED: 'var(--color-text-muted)',
  COMPLETED: 'var(--color-text-secondary)',
  NO_SHOW: 'var(--color-error)',
};

/**
 * 24 BLENDZ Control.
 *
 * Same palette, geometry and motion as the customer site — this is the back of
 * the same shop, not a different product. Phone-first: today's timeline is the
 * landing view, actions sit on the row they affect, and targets are thumb-sized.
 */
export function AdminDashboard({ brand, today }: { brand: Brand; today: string }) {
  const router = useRouter();

  const [view, setView] = useState<ViewId>('today');
  const [date, setDate] = useState(today);

  const [fetched, setFetched] = useState<
    { key: string; overview?: Overview; bookings?: Booking[] } | null
  >(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  const [showBlockForm, setShowBlockForm] = useState(false);

  const dataKey = `${view}:${view === 'today' ? date : ''}#${reloadToken}`;
  const current = fetched?.key === dataKey ? fetched : null;
  const overview = current?.overview ?? null;
  const list = current?.bookings ?? null;
  // The error is keyed to the read that produced it, so switching tabs shows a
  // loading state instead of a blank page under a banner from the last view.
  const readError = error?.key === dataKey ? error.message : null;
  const loading = current === null && readError === null;

  /** A 401 means the session lapsed; get back to the login screen. */
  const handleError = useCallback(
    (thrown: unknown, key: string) => {
      if (thrown instanceof AdminApiError && thrown.code === 'UNAUTHORIZED') {
        router.replace('/admin/login');
        return;
      }
      setError({ key, message: thrown instanceof Error ? thrown.message : 'Något gick fel.' });
    },
    [router],
  );

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      try {
        if (view === 'today') {
          const data = await adminApi.overview(date);
          if (!cancelled) setFetched({ key: dataKey, overview: data });
        } else {
          const response = await adminApi.bookings(view);
          if (!cancelled) setFetched({ key: dataKey, bookings: response.bookings });
        }
        if (!cancelled) setError(null);
      } catch (thrown) {
        if (!cancelled) handleError(thrown, dataKey);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [dataKey, view, date, handleError]);

  /**
   * Cancelling and no-show are one-way: `ALLOWED_TRANSITIONS.CANCELLED` is
   * empty, and once a booking leaves the active set the row stops offering any
   * action at all. On a phone, where these sit in a wrapping row of same-sized
   * buttons, a mis-tap silently released a real customer's slot.
   */
  const IRREVERSIBLE: Partial<Record<BookingStatus, string>> = {
    CANCELLED: 'Avboka den här tiden? Kunden förlorar sin plats och det går inte att ångra.',
    NO_SHOW: 'Markera som utebliven? Det går inte att ångra.',
  };

  const changeStatus = async (id: string, status: BookingStatus) => {
    const confirmation = IRREVERSIBLE[status];
    if (confirmation && !window.confirm(confirmation)) return;

    setBusyId(id);
    setError(null);
    try {
      await adminApi.setStatus(id, status);
      reload();
    } catch (thrown) {
      handleError(thrown, dataKey);
    } finally {
      setBusyId(null);
    }
  };

  const blockSlot = async (startTime: string, endTime: string) => {
    setBusyId(startTime);
    setError(null);
    try {
      await adminApi.createBlock({ date, startTime, endTime, reason: 'Blockerad' });
      reload();
    } catch (thrown) {
      handleError(thrown, dataKey);
    } finally {
      setBusyId(null);
    }
  };

  const unblock = async (id: string) => {
    if (!window.confirm('Ta bort blockeringen? Tiden blir bokningsbar igen.')) return;

    setBusyId(id);
    setError(null);
    try {
      await adminApi.deleteBlock(id);
      reload();
    } catch (thrown) {
      handleError(thrown, dataKey);
    } finally {
      setBusyId(null);
    }
  };

  const logout = async () => {
    try {
      await adminApi.logout();
    } catch {
      // Sending the barber to the login screen while the cookie is still live
      // would look signed-out without being signed-out.
      setError({
        key: dataKey,
        message: 'Kunde inte logga ut. Kontrollera uppkopplingen och försök igen.',
      });
      return;
    }
    router.replace('/admin/login');
    router.refresh();
  };

  return (
    <div className="pb-28">
      <header
        className="sticky top-0"
        style={{
          zIndex: 'var(--z-header)',
          background: 'rgb(8 8 10 / 0.94)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderBottom: '1px solid var(--color-border)',
        }}
      >
        <div className="shell flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Wordmark brand={brand} size={28} />
            <span className="eyebrow hidden sm:inline eyebrow-sm">
              Control
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Link href="/" className="btn btn-quiet btn-sm hidden sm:inline-flex">
              Webbplatsen
            </Link>
            <button type="button" className="btn btn-secondary btn-sm" onClick={logout}>
              Logga ut
            </button>
          </div>
        </div>

        {/*
          Plain buttons with aria-current, not role="tab". A tab role needs an
          owning tablist, a tabpanel, and arrow-key roving focus; declaring the
          role without them left screen readers with an invalid widget and no
          set-size or position information.
        */}
        <nav aria-label="Vyer" className="shell tab-strip flex gap-0.5">
          {VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="tab"
              aria-current={view === item.id ? 'true' : undefined}
              onClick={() => setView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="shell pt-8">
        {readError && (
          <motion.div
            role="alert"
            className="notice notice-error mb-6 flex-wrap items-center justify-between gap-3"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <span>{readError}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
              Försök igen
            </button>
          </motion.div>
        )}

        {view === 'today' ? (
          <>
            <div className="mb-7 flex items-center justify-between gap-3">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setDate(addDays(date, -1))}
                aria-label="Föregående dag"
              >
                <Arrow direction="left" />
              </button>

              <div className="min-w-0 text-center">
                {/* The page's h1. Previously its only heading was an h2 about
                    cancellations, so heading navigation landed there first. */}
                <h1 className="font-display t-title truncate text-primary">{formatDateLongSv(date)}</h1>
                {date === today ? (
                  <p className="eyebrow mt-1 eyebrow-sm">
                    Idag
                  </p>
                ) : (
                  <button type="button" className="btn btn-quiet btn-sm mt-0.5" onClick={() => setDate(today)}>
                    Gå till idag
                  </button>
                )}
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setDate(addDays(date, 1))}
                aria-label="Nästa dag"
              >
                <Arrow direction="right" />
              </button>
            </div>

            {loading ? (
              <LoadingRows />
            ) : overview ? (
              <>
                <dl className="grid-hairline mb-8 grid-cols-2 sm:grid-cols-4">
                  <Stat label="Bokade" value={String(overview.stats.booked)} />
                  <Stat label="Lediga kvar" value={String(overview.stats.free)} />
                  <Stat label="Blockerat" value={String(overview.stats.blocked)} />
                  <Stat label="Att tjäna" value={`${overview.stats.revenueSek} kr`} accent />
                </dl>

                {!overview.isOpen ? (
                  <div className="notice notice-neutral flex-col items-start">
                    <p className="font-display text-base text-primary">Stängt den här dagen</p>
                    <p className="mt-1.5">
                      Schemat har den här veckodagen stängd. Öppna den under Öppettider nedan om du vill
                      ta emot bokningar.
                    </p>
                  </div>
                ) : (
                  <ol className="grid-hairline">
                    {overview.timeline.map((entry) => (
                      <li key={`${entry.kind}-${entry.startTime}`}>
                        <TimelineRow
                          entry={entry}
                          busyId={busyId}
                          onStatus={changeStatus}
                          onBlock={blockSlot}
                          onUnblock={unblock}
                        />
                      </li>
                    ))}
                  </ol>
                )}

                {overview.cancelled.length > 0 && (
                  <section className="mt-10">
                    <h2 className="eyebrow">Avbokat den här dagen</h2>
                    <ul className="grid-hairline mt-4">
                      {overview.cancelled.map((booking) => (
                        <li key={booking.id} className="flex items-center gap-4 p-4">
                          <span className="font-display tnum w-14 shrink-0 text-muted">
                            {booking.startTime}
                          </span>
                          <span className="text-sm text-muted line-through">{booking.customerName}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <section className="mt-12">
                  <h2 className="sr-only">Blockera tid</h2>
                  <button
                    type="button"
                    className="btn btn-secondary w-full sm:w-auto"
                    aria-expanded={showBlockForm}
                    onClick={() => setShowBlockForm((open) => !open)}
                  >
                    {showBlockForm ? 'Dölj' : 'Blockera en period'}
                  </button>

                  <div className="collapsible" data-open={showBlockForm ? 'true' : undefined}>
                    <div>
                      <BlockForm date={date} onCreated={reload} onError={(message) => setError({ key: dataKey, message })} />
                    </div>
                  </div>
                </section>

                <section className="mt-4">
                  <h2 className="sr-only">Öppettider</h2>
                  <button
                    type="button"
                    className="btn btn-secondary w-full sm:w-auto"
                    aria-expanded={showSchedule}
                    onClick={() => setShowSchedule((open) => !open)}
                  >
                    {showSchedule ? 'Dölj öppettider' : 'Ändra öppettider'}
                  </button>

                  <div className="collapsible" data-open={showSchedule ? 'true' : undefined}>
                    <div>
                      {/* Mounted only once opened, so its fetch does not run
                          for a barber who never touches the schedule. */}
                      {showSchedule && <ScheduleEditor onSaved={reload} onError={(message) => setError({ key: dataKey, message })} />}
                    </div>
                  </div>
                </section>
              </>
            ) : null}
          </>
        ) : (
          <BookingListView
            bookings={list}
            loading={loading}
            busyId={busyId}
            today={today}
            onStatus={changeStatus}
          />
        )}
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */

/**
 * A figure in the day's header strip.
 *
 * `accent` lights the cell from above rather than tinting the number: the
 * dashboard is read at a glance in a busy shop, and a brighter cell is faster
 * to find than a differently-coloured one.
 */
function Stat({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="relative overflow-hidden p-4">
      {accent && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: 'radial-gradient(90% 100% at 50% 0%, rgb(255 255 255 / 0.06), transparent 74%)',
          }}
        />
      )}
      <dt className="eyebrow eyebrow-sm relative">{label}</dt>
      <dd className="font-display relative mt-2.5 text-[1.75rem] leading-none text-primary">
        {value}
      </dd>
    </div>
  );
}

function TimelineRow({
  entry,
  busyId,
  onStatus,
  onBlock,
  onUnblock,
}: {
  entry: TimelineEntry;
  busyId: string | null;
  onStatus: (id: string, status: BookingStatus) => void;
  onBlock: (startTime: string, endTime: string) => void;
  onUnblock: (id: string) => void;
}) {
  const dimmed = { opacity: entry.past ? 0.5 : 1 };

  if (entry.kind === 'BOOKING') {
    const { booking } = entry;
    const busy = busyId === booking.id;
    const actionable = booking.status === 'CONFIRMED' || booking.status === 'PENDING';

    return (
      <div className="tl-row" data-state="booked" style={dimmed}>
        <span className="tl-time">{entry.startTime}</span>

        <div className="tl-body flex flex-wrap items-start gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1">
            <p className="font-display text-[1.25rem] leading-none text-primary">
              {booking.customerName}
            </p>
            <p className="t-small mt-2 text-muted">
              <a href={telHref(booking.customerPhone)} className="link-underline tap-inline">
                {formatPhoneSv(booking.customerPhone)}
              </a>
              <span className="mx-1.5" aria-hidden="true">
                ·
              </span>
              {booking.priceSek} kr
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-xs">
              <span
                className="pip"
                style={{ background: STATUS_COLOR[booking.status] }}
                aria-hidden="true"
              />
              <span style={{ color: STATUS_COLOR[booking.status] }}>
                {STATUS_LABEL[booking.status]}
              </span>
            </p>
          </div>

          {actionable && (
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {booking.status === 'PENDING' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy}
                onClick={() => onStatus(booking.id, 'CONFIRMED')}
              >
                Bekräfta
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={() => onStatus(booking.id, 'COMPLETED')}
            >
              Klar
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={() => onStatus(booking.id, 'NO_SHOW')}
            >
              Uteblev
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={busy}
              onClick={() => onStatus(booking.id, 'CANCELLED')}
            >
              Avboka
            </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (entry.kind === 'BLOCKED') {
    const busy = busyId === entry.block.id;
    return (
      <div className="tl-row" data-state="blocked" style={dimmed}>
        <span className="tl-time">{entry.startTime}</span>
        <div className="tl-body flex flex-wrap items-start gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1">
            <p className="font-display text-[1.2rem] leading-none text-secondary">Blockerad</p>
            <p className="t-small tnum mt-2 text-muted">
              {entry.block.startTime}–{entry.block.endTime}
              {entry.block.reason ? ` · ${entry.block.reason}` : ''}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy}
            onClick={() => onUnblock(entry.block.id)}
          >
            Ta bort
          </button>
        </div>
      </div>
    );
  }

  const busy = busyId === entry.startTime;
  return (
    <div className="tl-row" data-state="free" style={dimmed}>
      <span className="tl-time">{entry.startTime}</span>
      <div className="tl-body flex items-center gap-4">
      <span className="t-small min-w-0 flex-1 text-muted">Ledigt</span>
      {!entry.past && (
        <button
          type="button"
          className="btn btn-quiet btn-sm"
          disabled={busy}
          onClick={() => onBlock(entry.startTime, entry.endTime)}
        >
          Blockera
        </button>
      )}
      </div>
    </div>
  );
}

function BookingListView({
  bookings,
  loading,
  busyId,
  today,
  onStatus,
}: {
  bookings: Booking[] | null;
  loading: boolean;
  busyId: string | null;
  today: string;
  onStatus: (id: string, status: BookingStatus) => void;
}) {
  if (loading) return <LoadingRows />;
  if (!bookings) return null;

  if (bookings.length === 0) {
    return (
      <div className="notice notice-neutral flex-col items-start">
        <p className="font-display text-[1.25rem] leading-none text-primary">Inget här ännu</p>
        <p className="t-small mt-2">Den här vyn är tom just nu.</p>
      </div>
    );
  }

  return (
    <ul className="grid-hairline">
      {bookings.map((booking) => (
        <li key={booking.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 p-4 sm:p-5">
          <div className="w-20 shrink-0">
            <p className="eyebrow eyebrow-sm">
              {booking.date === today ? 'Idag' : formatDateShortSv(booking.date)}
            </p>
            <p className="t-metric mt-1.5 text-[1.2rem] text-primary">{booking.startTime}</p>
          </div>

          <div className="min-w-0 flex-1">
            <p className="font-display text-[1.25rem] leading-none text-primary">
              {booking.customerName}
            </p>
            <p className="t-small mt-2 text-muted">
              <a href={telHref(booking.customerPhone)} className="link-underline tap-inline">
                {formatPhoneSv(booking.customerPhone)}
              </a>
              <span className="mx-1.5" aria-hidden="true">
                ·
              </span>
              {booking.priceSek} kr
            </p>
            <p className="mt-1.5 flex items-center gap-1.5 text-xs">
              <span className="pip" style={{ background: STATUS_COLOR[booking.status] }} aria-hidden="true" />
              <span style={{ color: STATUS_COLOR[booking.status] }}>{STATUS_LABEL[booking.status]}</span>
            </p>
          </div>

          {(booking.status === 'CONFIRMED' || booking.status === 'PENDING') && (
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busyId === booking.id}
                onClick={() => onStatus(booking.id, 'COMPLETED')}
              >
                Klar
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={busyId === booking.id}
                onClick={() => onStatus(booking.id, 'CANCELLED')}
              >
                Avboka
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function LoadingRows() {
  return (
    <div aria-busy="true" aria-live="polite">
      <p className="text-sm text-muted">Hämtar bokningar…</p>
      <div className="mt-4 grid gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="slot-skeleton" style={{ minHeight: 76 }} />
        ))}
      </div>
    </div>
  );
}

function Arrow({ direction }: { direction: 'left' | 'right' }) {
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
