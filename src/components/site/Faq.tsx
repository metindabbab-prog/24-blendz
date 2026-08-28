'use client';

import { useId, useState } from 'react';
import { BOOKING_WINDOW_DAYS, BUSINESS, SERVICE, type ScheduleSummary } from '@/config/business';
import { formatPhoneSv } from '@/lib/phone';

/**
 * Only questions answerable from verified business data. Nothing about payment
 * methods, walk-ins or staff is claimed, because none of it is confirmed.
 *
 * Built from the live schedule rather than the seeded default, so "När har ni
 * öppet?" cannot answer with hours the barber has since changed.
 */
function buildQuestions(hours: ScheduleSummary) {
  return [
    {
      q: 'Vad kostar en klippning?',
      a: `${SERVICE.priceSek} kr. Samma pris för alla klippningar — inga tillägg.`,
    },
    {
      q: 'Hur lång tid tar det?',
      a: `${SERVICE.durationMinutes} minuter. Varje bokning håller hela tiden, så du behöver inte vänta.`,
    },
    {
      q: 'När har ni öppet?',
      a: hours.closed ? `${hours.hours}. ${hours.closed}.` : `${hours.hours}.`,
    },
    {
      q: 'Hur avbokar eller ändrar jag min tid?',
      a: `Ring eller sms:a ${formatPhoneSv(BUSINESS.phone)} så ordnar vi det.`,
    },
    {
      q: 'Hur långt fram kan jag boka?',
      a: `Upp till ${BOOKING_WINDOW_DAYS} dagar framåt. Kalendern visar bara dagar som har lediga tider kvar.`,
    },
    {
      q: 'Måste jag ange e-post?',
      a: 'Nej. Namn och telefonnummer räcker. E-post är frivilligt.',
    },
    {
      q: 'Var ligger salongen?',
      a: `${BUSINESS.venue} i ${BUSINESS.city}. ${BUSINESS.landmark}.`,
    },
  ] as const;
}

export function Faq({ hours }: { hours: ScheduleSummary }) {
  const [open, setOpen] = useState<number | null>(0);
  const baseId = useId();
  const questions = buildQuestions(hours);

  return (
    <section id="fragor" className="section" style={{ background: 'var(--color-background-soft)' }}>
      <div className="shell">
        <div className="grid gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:gap-20">
          <div className="lg:sticky lg:top-32 lg:self-start">
            <p className="eyebrow">Frågor</p>
            <h2 className="font-display t-heading mt-5 text-primary">Vanliga frågor</h2>
          </div>

          <div className="rule-top">
            {questions.map((item, index) => {
              const isOpen = open === index;
              const triggerId = `${baseId}-trigger-${index}`;
              const panelId = `${baseId}-panel-${index}`;

              return (
                <div key={item.q} className="rule-bottom">
                  <h3>
                    <button
                      type="button"
                      id={triggerId}
                      className="faq-trigger"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpen(isOpen ? null : index)}
                    >
                      <span className="font-display t-subheading pr-5 text-left">{item.q}</span>
                      <PlusGlyph open={isOpen} />
                    </button>
                  </h3>

                  {/* Always mounted; the collapse is pure CSS, so it can never
                      get stuck open waiting for an animation to finish. */}
                  <div className="collapsible" data-open={isOpen ? 'true' : undefined}>
                    <div>
                      <div id={panelId} role="region" aria-labelledby={triggerId}>
                        <p className="measure t-small pb-8 text-secondary">
                          {item.a}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

/** A plus that rotates into a minus. Transform only. */
function PlusGlyph({ open }: { open: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="relative block h-4 w-4 shrink-0"
      style={{
        color: open ? 'var(--color-text-primary)' : 'var(--color-text-muted)',
        transform: open ? 'rotate(135deg)' : 'none',
        transition:
          'transform var(--duration-emphasis) var(--ease-spring), color var(--duration-fast) var(--ease-micro)',
      }}
    >
      <span className="absolute left-0 top-1/2 block h-px w-4 -translate-y-1/2 bg-current" />
      <span className="absolute left-1/2 top-0 block h-4 w-px -translate-x-1/2 bg-current" />
    </span>
  );
}
