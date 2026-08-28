import { BUSINESS, MAILTO_URL, MAPS_URL, TEL_URL, type ScheduleSummary } from '@/config/business';
import { formatPhoneSv } from '@/lib/phone';
import { Reveal, RevealGroup, RevealItem, WordReveal } from '@/components/ui/Reveal';

/**
 * Where to go and how to reach the shop.
 *
 * Only verified details appear: venue, city, landmark, phone, email, hours.
 * No street address has been confirmed for this business, so none is shown or
 * implied — the map link searches for the venue by name.
 */
export function Location({ hours }: { hours: ScheduleSummary }) {
  const rows = [
    { label: 'Öppettider', value: hours.hours },
    ...(hours.closed ? [{ label: 'Stängt', value: hours.closed.replace(/^Stängt /, '') }] : []),
    { label: 'Telefon', value: formatPhoneSv(BUSINESS.phone), href: TEL_URL },
    { label: 'E-post', value: BUSINESS.email, href: MAILTO_URL },
  ];

  return (
    <section id="hitta-hit" className="section">
      <div className="shell">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-20">
          <div>
            <Reveal kind="fade">
              <p className="eyebrow">Hitta hit</p>
            </Reveal>

            <h2 className="font-display t-display mt-6 text-primary">
              <WordReveal text={BUSINESS.venue} delay={0.05} />
            </h2>

            <Reveal delay={0.12} kind="side" distance={-18}>
              <address className="mt-7 t-body not-italic text-secondary sm:text-lg">
                {BUSINESS.city}
                <br />
                <span className="text-muted">{BUSINESS.landmark}</span>
              </address>
            </Reveal>

            <Reveal delay={0.18}>
              <div className="mt-10 flex flex-col gap-3 sm:flex-row">
                {/* Secondary, not primary: this sends the customer away from
                    the site, and the page already has one primary action. */}
                <a
                  className="btn btn-secondary w-full sm:w-auto"
                  href={MAPS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Öppna i kartor
                </a>
                <a className="btn btn-secondary w-full sm:w-auto" href={TEL_URL}>
                  Ring {formatPhoneSv(BUSINESS.phone)}
                </a>
              </div>
            </Reveal>
          </div>

          <RevealGroup className="grid content-start" step={0.05} as="dl">
            {rows.map((row) => (
              <RevealItem key={row.label} className="rule-top" as="div">
                <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-6">
                  <dt className="eyebrow eyebrow-sm">
                    {row.label}
                  </dt>
                  <dd className="t-metric text-[1.05rem] text-primary">
                    {row.href ? (
                      <a href={row.href} className="tap link-underline">
                        {row.value}
                      </a>
                    ) : (
                      row.value
                    )}
                  </dd>
                </div>
              </RevealItem>
            ))}
            <div className="rule-top" aria-hidden="true" />
          </RevealGroup>
        </div>
      </div>
    </section>
  );
}
