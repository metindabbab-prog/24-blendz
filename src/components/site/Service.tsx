import { BUSINESS, SERVICE } from '@/config/business';
import { BookNowButton } from '@/components/site/BookNowButton';
import { Reveal, WordReveal } from '@/components/ui/Reveal';
import { Parallax } from '@/components/ui/Parallax';

/**
 * The service, stated once.
 *
 * The hero already carries the numbers — price, duration, days, hours — so
 * repeating them here would only pad the page. This section does the one thing
 * the hero cannot: say what the cut actually is, and let the price land as a
 * graphic rather than as another data point.
 *
 * The figure is set in the display serif at container scale with the light
 * gradient across it. At that size a high-contrast face is doing the whole job:
 * the hairlines all but disappear at the foot of the glyph, which is what makes
 * the number look lit rather than coloured.
 */
export function Service() {
  return (
    <section id="tjanst" className="section relative">
      <div className="shell">
        <div className="grid items-center gap-14 lg:grid-cols-[1.02fr_0.98fr] lg:gap-20">
          <div>
            <Reveal kind="fade">
              <p className="eyebrow">Tjänsten</p>
            </Reveal>

            <h2 className="font-display t-display mt-6 text-primary">
              <WordReveal text="Ett pris." delay={0.05} />
              <br />
              <WordReveal text="Inga tillägg." className="text-muted" delay={0.14} />
            </h2>

            <Reveal delay={0.1} kind="soft">
              <p className="measure t-body mt-8 text-secondary sm:text-lg">
                {SERVICE.description}
              </p>
            </Reveal>

            <Reveal delay={0.16}>
              <p className="measure t-small mt-4 text-muted">
                Hela tiden är avsatt åt dig, så du slipper vänta när du kommer till{' '}
                {BUSINESS.venue}.
              </p>
            </Reveal>

            <Reveal delay={0.22}>
              <BookNowButton className="btn btn-primary mt-10 w-full sm:w-auto">
                Boka klippning
              </BookNowButton>
            </Reveal>
          </div>

          {/* The figure that decides whether someone books, treated as
              architecture: hairline-ruled top and bottom, lit from above. */}
          <Parallax distance={26}>
            <Reveal delay={0.12} kind="scale">
              <div>
                <div className="hairline" aria-hidden="true" />
                <div className="price-block" aria-hidden="true">
                  <span className="price-figure">{SERVICE.priceSek}</span>
                  <span className="price-unit">kr</span>
                </div>
                <div className="hairline" aria-hidden="true" />
                <p className="eyebrow eyebrow-sm mt-5 text-center">
                  {SERVICE.name} · {SERVICE.durationMinutes} min
                </p>
              </div>
            </Reveal>
          </Parallax>
        </div>
      </div>
    </section>
  );
}
