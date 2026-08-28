import { MINIMUM_LEAD_MINUTES, SERVICE } from '@/config/business';
import { Reveal, RevealGroup, RevealItem, WordReveal } from '@/components/ui/Reveal';
import { Numeral } from '@/components/ui/Numeral';

/**
 * Why the booking can be trusted.
 *
 * Every claim here is a description of how the system actually behaves — the
 * server re-checks availability inside the transaction, a unique index makes a
 * second booking on a slot impossible, and the price is read from config
 * server-side. Nothing about the barber, the shop or the results is asserted,
 * because none of that has been verified.
 */
const POINTS = [
  {
    title: 'Tiderna stämmer',
    body: `Kalendern visar bara tider som verkligen är lediga. Bokas en tid försvinner den direkt — även från den här sidan. Du kan boka från ${MINIMUM_LEAD_MINUTES} minuter framåt.`,
  },
  {
    title: 'Tiden blir din',
    body: 'När du bekräftar låses tiden till dig i samma sekund. Två personer kan aldrig få samma tid, hur nära i tid de än trycker.',
  },
  {
    title: 'Inga överraskningar',
    body: `${SERVICE.priceSek} kr för en klippning, ${SERVICE.durationMinutes} minuter avsatta. Inga tillägg, ingen prislista att läsa igenom.`,
  },
] as const;

export function Assurance() {
  return (
    <section
      id="sa-funkar-det"
      className="section relative overflow-hidden"
      style={{ background: 'var(--color-background-soft)' }}
    >
      <Numeral
        className="hidden lg:block"
        style={{ left: '-3vw', bottom: '-12%', fontSize: 'min(32vw, 24rem)' }}
      >
        24
      </Numeral>

      <div className="shell relative">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
          <div>
            <Reveal>
              <p className="eyebrow">Så funkar det</p>
            </Reveal>
            <h2 className="font-display t-heading mt-6 max-w-md text-primary">
              <WordReveal text="Boka på en minut, utan att ringa" delay={0.05} />
            </h2>
          </div>

          <RevealGroup className="grid" step={0.07}>
            {POINTS.map((point, index) => (
              <RevealItem
                key={point.title}
                className="rule-top flex gap-7 py-8"
                as="div"
              >
                <span className="eyebrow eyebrow-sm tnum shrink-0 pt-1.5">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3 className="font-display t-subheading text-primary">{point.title}</h3>
                  <p className="measure t-small mt-3 text-secondary">{point.body}</p>
                </div>
              </RevealItem>
            ))}
          </RevealGroup>
        </div>
      </div>
    </section>
  );
}
