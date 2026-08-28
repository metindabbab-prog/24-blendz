import { BUSINESS, MAPS_URL, SERVICE, type ScheduleSummary } from '@/config/business';
import { BookNowButton } from '@/components/site/BookNowButton';
import { TonightBoard } from '@/components/site/TonightBoard';
import { Enter, LogoEntrance, MaskedLines } from '@/components/ui/Reveal';
import { Parallax } from '@/components/ui/Parallax';
import { Logo, type Brand } from '@/components/ui/Logo';
import type { BoardData } from '@/lib/board';

/**
 * The hero states the offer and shows the next open times, in that order.
 *
 * The headline is the offer itself — service, then price — rather than a
 * slogan, because those are the two things a customer came to find out. The
 * name is carried by the mark, not typeset again underneath it.
 *
 * Composition is deliberately asymmetric: a heavy type column against a live
 * data panel, with the brand's own numeral bled off the edge behind them at a
 * scale where it stops being readable and becomes structure.
 *
 * The load sequence is a hierarchy, not a burst — mark, then eyebrow, then the
 * service, then the price, then the proof, then the action. Four beats, each
 * one landing before the next begins.
 */
export function Hero({
  brand,
  board,
  hours,
}: {
  brand: Brand;
  board: BoardData;
  hours: ScheduleSummary;
}) {
  // Every figure here is derived from the live schedule, so the fact strip
  // cannot drift from what the booking engine will actually accept.
  const stats = [
    { label: 'Tid', value: `${SERVICE.durationMinutes} min` },
    { label: 'Dagar', value: hours.days },
    { label: 'Öppet', value: hours.timesShort },
    { label: 'Plats', value: BUSINESS.city },
  ];

  return (
    <section id="top" className="relative overflow-hidden">
      {/* The far layer: the brand numeral, drifting slower than the content. */}
      {/*
        aria-hidden sits on the span, not on the Parallax wrapper: Parallax
        forwards only the props it declares, so an attribute passed to it is
        silently dropped and the numeral would be read out as the word "24".
      */}
      <Parallax distance={70} className="pointer-events-none absolute inset-0">
        <span className="hero-numeral" aria-hidden="true">
          24
        </span>
      </Parallax>

      <div
        className="shell relative"
        style={{
          zIndex: 'var(--z-raised)',
          paddingTop: 'calc(var(--header-height) + clamp(36px, 7vw, 92px))',
          paddingBottom: 'clamp(52px, 7vw, 104px)',
        }}
      >
        <div className="hero-grid">
          {/* ---------------- the statement ---------------- */}
          <div className="hero-head">
            <LogoEntrance>
              <Logo src={brand.src} size={78} priority plate className="mb-8 sm:mb-10" />
            </LogoEntrance>

            <Enter delay={0.25} kind="fade">
              <p className="eyebrow">
                Barber · {BUSINESS.city}
              </p>
            </Enter>

            {/* Both lines run through one MaskedLines so they share a cadence. */}
            <h1 className="font-display t-display-xl mt-5">
              <MaskedLines
                lines={[
                  { text: SERVICE.name },
                  { text: `${SERVICE.priceSek} kr`, className: 'type-lit' },
                ]}
                delay={0.35}
              />
            </h1>

            <Enter delay={0.62} kind="soft" distance={18}>
              <p className="measure t-body mt-7 text-secondary sm:text-[1.08rem]">
                En tjänst, ett pris, en tid som är ledig på riktigt. {hours.hours} hos{' '}
                {BUSINESS.venue} i {BUSINESS.city}.
              </p>
            </Enter>

            {/* The fact strip: four figures, hairline-separated. */}
            <Enter delay={0.72}>
              <dl className="grid-hairline mt-9 grid-cols-2 sm:grid-cols-4">
                {stats.map((stat) => (
                  <div key={stat.label} className="px-4 py-4">
                    <dt className="eyebrow eyebrow-sm">{stat.label}</dt>
                    <dd className="t-metric mt-2 text-[1.05rem] text-primary sm:text-[1.15rem]">
                      {stat.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Enter>
          </div>

          {/* ---------------- the live board ---------------- */}
          <Enter delay={0.5} kind="settle" distance={26} className="hero-board">
            <TonightBoard board={board} />
          </Enter>

          {/* ---------------- the action ---------------- */}
          <Enter delay={0.85} className="hero-cta">
            <div className="flex flex-col gap-3 sm:flex-row">
              <BookNowButton className="btn btn-primary w-full sm:w-auto">
                Boka tid
                <Arrow />
              </BookNowButton>
              <a
                className="btn btn-secondary w-full sm:w-auto"
                href={MAPS_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                Hitta hit
              </a>
            </div>
          </Enter>
        </div>
      </div>
    </section>
  );
}

/** One icon shape, reused everywhere a control moves the customer forward. */
function Arrow() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
      <path
        d="M2 7.5h11M8.5 3l4.5 4.5L8.5 12"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="square"
      />
    </svg>
  );
}
