'use client';

import { useId, useState } from 'react';
import { motion } from 'motion/react';
import { BUSINESS, SERVICE } from '@/config/business';
import { normalizePhone } from '@/lib/phone';
import { formatDateLongSv } from '@/lib/time';
import type { ClientError } from '@/lib/client-api';
import { useMagnetic } from '@/components/ui/interaction';

export type DetailsValues = { name: string; phone: string; email: string };

type DetailsFormProps = {
  date: string;
  startTime: string;
  endTime: string | null;
  values: DetailsValues;
  onChange: (values: DetailsValues) => void;
  onSubmit: () => void;
  submitting: boolean;
  error: ClientError | null;
};

/** Mirrors the server rules, so the customer hears about a problem sooner. */
function validate(values: DetailsValues): Partial<Record<keyof DetailsValues, string>> {
  const errors: Partial<Record<keyof DetailsValues, string>> = {};

  if (values.name.trim().length < 2) {
    errors.name = 'Ange ditt namn.';
  }
  if (values.phone.trim().length === 0) {
    errors.phone = 'Ange ditt telefonnummer.';
  } else if (!normalizePhone(values.phone)) {
    errors.phone = 'Ange ett svenskt nummer, t.ex. 076 232 7108.';
  }
  if (values.email.trim().length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email.trim())) {
    errors.email = 'Kontrollera e-postadressen.';
  }

  return errors;
}

const FIELD_ORDER: Array<keyof DetailsValues> = ['name', 'phone', 'email'];

export function DetailsForm({
  date,
  startTime,
  endTime,
  values,
  onChange,
  onSubmit,
  submitting,
  error,
}: DetailsFormProps) {
  const [touched, setTouched] = useState<Partial<Record<keyof DetailsValues, boolean>>>({});
  const [showAll, setShowAll] = useState(false);
  const formId = useId();
  const submitRef = useMagnetic<HTMLButtonElement>();

  const localErrors = validate(values);
  // Server field errors win: they are the authoritative answer.
  const fieldErrors = { ...localErrors, ...(error?.fields ?? {}) };

  const errorFor = (field: keyof DetailsValues): string | undefined => {
    if (!showAll && !touched[field]) return undefined;
    return fieldErrors[field];
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    if (Object.keys(localErrors).length > 0) {
      setShowAll(true);
      // Move focus to the first problem rather than only colouring it red.
      const firstBroken = FIELD_ORDER.find((field) => localErrors[field]);
      document.getElementById(`${formId}-${firstBroken}`)?.focus();
      return;
    }

    onSubmit();
  };

  const set = (field: keyof DetailsValues) => (event: React.ChangeEvent<HTMLInputElement>) => {
    onChange({ ...values, [field]: event.target.value });
  };

  const blur = (field: keyof DetailsValues) => () => {
    setTouched((current) => ({ ...current, [field]: true }));
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      {/* What is about to be booked, restated right above the confirm button. */}
      <div className="panel-raised relative mb-9 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-24"
          style={{
            background: 'radial-gradient(70% 100% at 22% 0%, rgb(255 255 255 / 0.05), transparent 72%)',
          }}
        />
        <div className="relative flex flex-col gap-6 p-6 sm:flex-row sm:items-end sm:justify-between sm:gap-x-8 sm:p-7">
          <div>
            <p className="eyebrow eyebrow-sm">Din tid</p>
            <p className="t-metric mt-3 text-[1.02rem] text-primary">{formatDateLongSv(date)}</p>
            <p className="font-display tnum mt-1.5 text-[2.1rem] leading-none text-primary">
              {startTime}
              {endTime ? `–${endTime}` : ''}
            </p>
          </div>
          <div className="rule-top pt-5 sm:border-0 sm:pt-0 sm:text-right">
            <p className="eyebrow eyebrow-sm">{SERVICE.name}</p>
            <p className="font-display mt-3 text-[1.7rem] leading-none text-primary">
              {SERVICE.priceSek} kr
            </p>
            <p className="t-caption mt-2">
              {BUSINESS.venue}, {BUSINESS.city}
            </p>
          </div>
        </div>
      </div>

      {/* A failure that is not about a single field gets stated in full. */}
      {error && !error.fields && (
        <motion.div
          role="alert"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="notice notice-error mb-6 flex-col items-start"
        >
          <p className="font-display text-[1.2rem] leading-none">{error.title}</p>
          <p className="t-small mt-2">{error.message}</p>
        </motion.div>
      )}

      <div className="grid gap-7">
        <Field
          id={`${formId}-name`}
          label="Namn"
          required
          autoComplete="name"
          value={values.name}
          onChange={set('name')}
          onBlur={blur('name')}
          error={errorFor('name')}
          placeholder="Ditt namn"
        />

        <Field
          id={`${formId}-phone`}
          label="Telefon"
          required
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={values.phone}
          onChange={set('phone')}
          onBlur={blur('phone')}
          error={errorFor('phone')}
          placeholder="076 232 7108"
          hint="Vi ringer bara om något ändras med din tid."
        />

        <Field
          id={`${formId}-email`}
          label="E-post"
          optional
          type="email"
          inputMode="email"
          autoComplete="email"
          value={values.email}
          onChange={set('email')}
          onBlur={blur('email')}
          error={errorFor('email')}
          placeholder="namn@exempel.se"
        />
      </div>

      {/*
        The confirm button carries the magnetic pull like every other primary
        action, and its busy state is the real request — there is no artificial
        delay anywhere in this flow.
      */}
      <button
        ref={submitRef}
        type="submit"
        className="btn btn-primary btn-block mt-9"
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? (
          <>
            <Spinner />
            Bekräftar…
          </>
        ) : (
          `Bekräfta bokning · ${SERVICE.priceSek} kr`
        )}
      </button>

      <p className="t-caption mt-5 text-center">
        Vi sparar namn och telefonnummer för att kunna hålla din tid. Inget annat.
      </p>
    </form>
  );
}

/* ------------------------------------------------------------------ */

type FieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
  error?: string;
  hint?: string;
  required?: boolean;
  optional?: boolean;
  type?: string;
  inputMode?: 'tel' | 'email' | 'text';
  autoComplete?: string;
  placeholder?: string;
};

function Field({
  id,
  label,
  value,
  onChange,
  onBlur,
  error,
  hint,
  required,
  optional,
  type = 'text',
  inputMode,
  autoComplete,
  placeholder,
}: FieldProps) {
  const describedBy = [error ? `${id}-error` : null, hint && !error ? `${id}-hint` : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        <span>{label}</span>
        {optional && <span className="text-muted">frivilligt</span>}
      </label>

      <input
        id={id}
        className="field-input"
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        onChange={onChange}
        onBlur={onBlur}
      />

      {hint && !error && (
        <span id={`${id}-hint`} className="field-hint">
          {hint}
        </span>
      )}

      {error && (
        <span id={`${id}-error`} className="field-error" role="alert">
          <ErrorGlyph />
          {error}
        </span>
      )}
    </div>
  );
}

function ErrorGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" className="shrink-0">
      <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.3" />
      <path d="M7 4 V7.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="7" cy="9.8" r="0.75" fill="currentColor" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="spinner">
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.6" opacity="0.25" />
      <path d="M8 1.5 A6.5 6.5 0 0 1 14.5 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
