'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const body = (await response.json().catch(() => null)) as { error?: { message: string } } | null;

      if (!response.ok) {
        setError(body?.error?.message ?? 'Inloggningen misslyckades.');
        setSubmitting(false);
        return;
      }

      router.replace('/admin');
      router.refresh();
    } catch {
      setError('Kunde inte nå servern. Kontrollera uppkopplingen.');
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="mt-7 grid gap-5" noValidate>
      {error && (
        <div role="alert" className="notice notice-error">
          <span>{error}</span>
        </div>
      )}

      <div className="field">
        <label className="field-label" htmlFor="admin-email">
          E-post
        </label>
        <input
          id="admin-email"
          className="field-input"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="admin-password">
          Lösenord
        </label>
        <input
          id="admin-password"
          className="field-input"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </div>

      <button
        type="submit"
        className="btn btn-primary btn-block"
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? (
          <>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="spinner">
              <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.6" opacity="0.25" />
              <path
                d="M8 1.5 A6.5 6.5 0 0 1 14.5 8"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
            Loggar in…
          </>
        ) : (
          'Logga in'
        )}
      </button>
    </form>
  );
}
