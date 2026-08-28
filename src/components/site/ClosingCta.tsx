import { SERVICE, TEL_URL } from '@/config/business';
import { formatPhoneSv } from '@/lib/phone';
import { BUSINESS } from '@/config/business';
import { BookNowButton } from '@/components/site/BookNowButton';
import { Reveal, WordReveal } from '@/components/ui/Reveal';
import { Numeral } from '@/components/ui/Numeral';

/**
 * The last ask, for anyone who read the whole page instead of booking from the
 * hero. One statement, one primary action, one fallback.
 */
export function ClosingCta() {
  return (
    <section className="section-tight relative overflow-hidden">
      <Numeral
        className="hidden sm:block"
        style={{
          right: '4%',
          top: '50%',
          transform: 'translateY(-50%)',
          fontSize: 'min(26vw, 17rem)',
        }}
      />

      <div className="shell relative">
        <div className="hairline hairline-lit" aria-hidden="true" />

        <div className="pt-16 sm:pt-20">
        <Reveal kind="fade">
          <p className="eyebrow">Redo?</p>
        </Reveal>

        <h2 className="font-display t-display mt-6 max-w-2xl text-primary">
          <WordReveal text="Ta en tid ikväll" delay={0.05} />
        </h2>

        <Reveal delay={0.1} kind="soft">
          <p className="measure t-body mt-6 text-secondary">
            {SERVICE.name} för {SERVICE.priceSek} kr hos {BUSINESS.venue} i {BUSINESS.city}. Välj en
            ledig tid, skriv namn och nummer, klart.
          </p>
        </Reveal>

        <Reveal delay={0.15}>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <BookNowButton className="btn btn-primary w-full sm:w-auto">
              Boka tid · {SERVICE.priceSek} kr
            </BookNowButton>
            <a className="btn btn-secondary w-full sm:w-auto" href={TEL_URL}>
              Ring {formatPhoneSv(BUSINESS.phone)}
            </a>
          </div>
        </Reveal>
        </div>
      </div>
    </section>
  );
}
