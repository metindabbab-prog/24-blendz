'use client';

import { useEffect, useState } from 'react';
import { WEEKDAY_NAMES_SV } from '@/config/business';
import { adminApi, AdminApiError } from '@/lib/admin-api';
import type { DayScheduleRow } from '@/lib/types';

/** Monday first, matching how the barber thinks about the week. */
const ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function ScheduleEditor({
  onSaved,
  onError,
}: {
  onSaved: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const [rows, setRows] = useState<DayScheduleRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  /**
   * Cancellable, because the parent unmounts this the moment the panel is
   * closed: an in-flight response would otherwise land afterwards and paint an
   * error banner for a panel the barber had already dismissed.
   */
  useEffect(() => {
    let cancelled = false;

    adminApi
      .schedule()
      .then((response) => {
        if (cancelled) return;
        setRows(response.schedule);
        setLoadFailed(false);
      })
      .catch((thrown: unknown) => {
        if (cancelled) return;
        // A failure used to leave "Hämtar schemat…" on screen forever.
        setLoadFailed(true);
        onError(thrown instanceof AdminApiError ? thrown.message : 'Kunde inte hämta schemat.');
      });

    return () => {
      cancelled = true;
    };
  }, [onError, attempt]);

  const update = (weekday: number, patch: Partial<DayScheduleRow>) => {
    setSaved(false);
    setRows((current) =>
      current ? current.map((row) => (row.weekday === weekday ? { ...row, ...patch } : row)) : current,
    );
  };

  const save = async () => {
    if (!rows || saving) return;

    const invalid = rows.find((row) => row.isOpen && row.closesAt <= row.opensAt);
    if (invalid) {
      onError(`${WEEKDAY_NAMES_SV[invalid.weekday]}: stängningstiden måste vara efter öppningstiden.`);
      return;
    }

    setSaving(true);
    try {
      const response = await adminApi.updateSchedule(
        rows.map((row) => ({
          weekday: row.weekday,
          isOpen: row.isOpen,
          opensAt: row.opensAt,
          closesAt: row.closesAt,
        })),
      );
      setRows(response.schedule);
      setSaved(true);
      await onSaved();
    } catch (thrown) {
      onError(thrown instanceof AdminApiError ? thrown.message : 'Kunde inte spara schemat.');
    } finally {
      setSaving(false);
    }
  };

  if (loadFailed) {
    return (
      <div className="notice notice-error mt-4 flex-col items-start" role="alert">
        <p>Kunde inte hämta schemat.</p>
        <button
          type="button"
          className="btn btn-secondary btn-sm mt-4"
          onClick={() => setAttempt((value) => value + 1)}
        >
          Försök igen
        </button>
      </div>
    );
  }

  if (!rows) {
    return (
      <p className="mt-4 text-sm text-muted" aria-live="polite">
        Hämtar schemat…
      </p>
    );
  }

  const ordered = ORDER.map((weekday) => rows.find((row) => row.weekday === weekday)).filter(
    (row): row is DayScheduleRow => row !== undefined,
  );

  return (
    <div className="panel mt-4 p-5">
      <p className="text-sm text-muted">
        Ändringar gäller direkt för nya bokningar. Redan bokade tider påverkas inte.
      </p>

      <ul className="mt-5 grid gap-3">
        {ordered.map((row) => (
          <li
            key={row.weekday}
            className="grid grid-cols-[1fr_auto] items-center gap-3 border-b pb-3 sm:grid-cols-[140px_auto_1fr_1fr]"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <span className="font-display text-base text-primary">{WEEKDAY_NAMES_SV[row.weekday]}</span>

            <label className="flex items-center gap-2 text-sm text-secondary">
              <input
                type="checkbox"
                checked={row.isOpen}
                onChange={(event) => update(row.weekday, { isOpen: event.target.checked })}
                style={{ width: 20, height: 20, accentColor: 'var(--color-accent)' }}
              />
              <span>{row.isOpen ? 'Öppet' : 'Stängt'}</span>
            </label>

            <label className="contents">
              <span className="sr-only">{WEEKDAY_NAMES_SV[row.weekday]} öppnar</span>
              <input
                className="field-input tnum"
                style={{ minHeight: 44 }}
                type="time"
                step={900}
                value={row.opensAt}
                disabled={!row.isOpen}
                onChange={(event) => update(row.weekday, { opensAt: event.target.value })}
              />
            </label>

            <label className="contents">
              <span className="sr-only">{WEEKDAY_NAMES_SV[row.weekday]} stänger</span>
              <input
                className="field-input tnum"
                style={{ minHeight: 44 }}
                type="time"
                step={900}
                value={row.closesAt}
                disabled={!row.isOpen}
                onChange={(event) => update(row.weekday, { closesAt: event.target.value })}
              />
            </label>
          </li>
        ))}
      </ul>

      <div className="mt-5 flex items-center gap-4">
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving} aria-busy={saving}>
          {saving ? 'Sparar…' : 'Spara schema'}
        </button>
        {saved && (
          <span
            role="status"
            className="flex items-center gap-2 text-sm"
            style={{ color: 'var(--color-success)' }}
          >
            <span className="pip" style={{ background: 'var(--color-success)' }} aria-hidden="true" />
            Schemat är sparat.
          </span>
        )}
      </div>
    </div>
  );
}
