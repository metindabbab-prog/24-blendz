import Link from 'next/link';
import { BUSINESS, MAILTO_URL, MAPS_URL, SERVICE, TEL_URL, type ScheduleSummary } from '@/config/business';
import { formatPhoneSv } from '@/lib/phone';
import { Wordmark, type Brand } from '@/components/ui/Logo';

export function Footer({ brand, hours }: { brand: Brand; hours: ScheduleSummary }) {
  const year = new Date().getFullYear();

  return (
    <footer className="rule-top" style={{ background: 'var(--color-background-soft)' }}>
      <div className="shell py-20">
        <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-1">
            <Wordmark brand={brand} size={40} />
            <p className="t-small mt-7 max-w-xs text-muted">
              {SERVICE.name} {SERVICE.priceSek} kr. {hours.hours}. Boka på under en minut.
            </p>
          </div>

          <div>
            <h2 className="eyebrow eyebrow-sm">
              Kontakt
            </h2>
            <ul className="mt-4 space-y-1">
              <li>
                <a className="tap text-sm text-primary link-underline" href={TEL_URL}>
                  {formatPhoneSv(BUSINESS.phone)}
                </a>
              </li>
              <li>
                <a className="tap break-all text-sm text-primary link-underline" href={MAILTO_URL}>
                  {BUSINESS.email}
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="eyebrow eyebrow-sm">
              Plats
            </h2>
            <address className="mt-4 text-sm not-italic leading-relaxed text-secondary">
              {BUSINESS.venue}
              <br />
              {BUSINESS.city}
              <br />
              <span className="text-muted">{BUSINESS.landmark}</span>
            </address>
            <a
              className="tap mt-1 text-sm text-primary link-underline"
              href={MAPS_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Visa på karta
            </a>
          </div>

          <div>
            <h2 className="eyebrow eyebrow-sm">
              Öppettider
            </h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-muted">{hours.days}</dt>
                <dd className="t-metric tnum text-primary">{hours.times}</dd>
              </div>
              {hours.closed && (
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-muted">Övrigt</dt>
                  <dd className="text-secondary">Stängt</dd>
                </div>
              )}
            </dl>
          </div>
        </div>

        <div className="hairline mt-16" aria-hidden="true" />

        <div className="mt-8 flex flex-col justify-between gap-2 text-xs text-muted sm:flex-row sm:items-center">
          <p>
            © {year} {BUSINESS.name} · {BUSINESS.city}
          </p>
          <Link href="/admin" className="tap link-underline">
            Personal
          </Link>
        </div>
      </div>
    </footer>
  );
}
