/**
 * The information band.
 *
 * A single slow marquee carrying the four facts a customer needs — service,
 * price, hours, place. It earns its motion by being information rather than
 * decoration, and it is the only looping animation on the page besides the
 * live-data pip.
 *
 * The track is duplicated and shifted by exactly -50%, so the loop is seamless.
 * The transform is compositor-only. Under `prefers-reduced-motion` the
 * animation stops and the band reads as a static strip.
 */

export function Ticker({ items, className }: { items: readonly string[]; className?: string }) {
  const track = [...items, ...items];

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        overflow: 'hidden',
        borderBlock: '1px solid var(--color-border)',
        background: 'var(--color-background-soft)',
        // Fade the ends so text does not hard-cut at the viewport edge.
        WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)',
        maskImage: 'linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)',
      }}
    >
      {/* One announcement of the real content for screen readers; the visual
          track is duplicated and would otherwise be read twice. */}
      <span className="sr-only">{items.join(`. `)}</span>

      <div className="ticker-track" aria-hidden="true">
        {track.map((item, index) => (
          <span key={`${item}-${index}`} className="ticker-item">
            <span>{item}</span>
            {/* A hairline, not a bullet. A dot at this tracking reads as a
                typo; a rule reads as a column break. */}
            <span
              style={{
                display: 'inline-block',
                width: 1,
                height: '0.85em',
                background: 'var(--color-border-strong)',
              }}
            />
          </span>
        ))}
      </div>
    </div>
  );
}
