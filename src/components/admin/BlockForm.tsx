'use client';

import { useState } from 'react';
import { adminApi, AdminApiError } from '@/lib/admin-api';

/**
 * Blocks an arbitrary period on the day being viewed. Per-slot blocking lives
 * on each free row in the timeline; this is for the longer stretches — an hour
 * out, a whole evening.
 */
export function BlockForm({
  date,
  onCreated,
  onError,
}: {
  date: string;
  onCreated: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const [startTime, setStartTime] = useState('16:00');
  const [endTime, setEndTime] = useState('17:00');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    if (endTime <= startTime) {
      onError('Sluttiden måste vara efter starttiden.');
      return;
    }

    setSubmitting(true);
    try {
      await adminApi.createBlock({ date, startTime, endTime, reason: reason.trim() || undefined });
      setReason('');
      await onCreated();
    } catch (thrown) {
      onError(thrown instanceof AdminApiError ? thrown.message : 'Kunde inte blockera perioden.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="panel mt-4 grid gap-4 p-5 sm:grid-cols-[auto_auto_1fr_auto] sm:items-end">
      <div className="field">
        <label className="field-label" htmlFor="block-start">
          Från
        </label>
        <input
          id="block-start"
          className="field-input tnum"
          type="time"
          step={900}
          value={startTime}
          onChange={(event) => setStartTime(event.target.value)}
          required
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="block-end">
          Till
        </label>
        <input
          id="block-end"
          className="field-input tnum"
          type="time"
          step={900}
          value={endTime}
          onChange={(event) => setEndTime(event.target.value)}
          required
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="block-reason">
          Anledning (frivilligt)
        </label>
        <input
          id="block-reason"
          className="field-input"
          type="text"
          maxLength={120}
          placeholder="Personligt"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </div>

      <button type="submit" className="btn btn-primary" disabled={submitting} aria-busy={submitting}>
        {submitting ? 'Blockerar…' : 'Blockera'}
      </button>
    </form>
  );
}
