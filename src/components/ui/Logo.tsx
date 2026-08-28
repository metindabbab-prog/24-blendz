import Image from 'next/image';

/**
 * The 24 BLENDZ mark.
 *
 * Always the file resolved by `getLogoAsset()` — never a redrawn or re-typeset
 * version of the wordmark, and never distorted: the box is square and the image
 * is `object-fit: contain`, so a non-square source letterboxes rather than
 * stretches. Nothing here recolours, masks or filters the artwork.
 *
 * The mark is dark artwork, and on a graphite page dark-on-dark disappears. The
 * `plate` option sets it on a lit seal — a faint raised disc with the light
 * caught on its top edge — which lifts the mark off the page without touching
 * a pixel of it. That is the same light system the rest of the product uses,
 * applied to the one asset we are not allowed to change.
 */

/** What the server resolved: the file, and whether it is the real logo. */
export type Brand = { src: string; isPlaceholder: boolean };

type LogoProps = {
  src: string;
  size?: number;
  priority?: boolean;
  className?: string;
  /** Adds the lit seal behind the mark. */
  plate?: boolean;
};

export function Logo({ src, size = 44, priority = false, className, plate = false }: LogoProps) {
  const image = (
    <Image
      src={src}
      alt="24 BLENDZ"
      width={size}
      height={size}
      priority={priority}
      // Ask for a 2x source so the mark stays crisp on high-DPI screens.
      sizes={`${size}px`}
      quality={90}
      style={{ width: size, height: size, objectFit: 'contain', display: 'block' }}
    />
  );

  if (!plate) {
    return <span className={className}>{image}</span>;
  }

  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size + 22,
        height: size + 22,
        borderRadius: '50%',
        background:
          'radial-gradient(circle at 50% 22%, var(--color-surface-interactive) 0%, var(--color-surface) 62%, var(--color-background-soft) 100%)',
        border: '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-raised)',
      }}
    >
      {image}
    </span>
  );
}

type WordmarkProps = {
  brand: Brand;
  size?: number;
  priority?: boolean;
};

/**
 * Mark plus name, locked up consistently across header, footer and admin.
 *
 * When the real logo is in place it already contains the wordmark, so the mark
 * stands alone and nothing is typeset beside it — setting "24 BLENDZ" next to a
 * logo that already says "24 BLENDZ" is how a brand ends up looking doubled.
 *
 * Until then the placeholder mark carries no name, so the name is set beside
 * it — in the UI sans, tracked and small, which reads unmistakably as a caption
 * rather than as an attempt at the logo's own lettering.
 */
export function Wordmark({ brand, size = 40, priority = false }: WordmarkProps) {
  if (!brand.isPlaceholder) {
    return <Logo src={brand.src} size={size} priority={priority} />;
  }

  return (
    <span className="inline-flex items-center gap-3">
      <Logo src={brand.src} size={size} priority={priority} />
      <span
        style={{
          fontFamily: 'var(--font-sans)',
          fontWeight: 600,
          fontSize: Math.max(11, size * 0.3),
          letterSpacing: '0.2em',
          lineHeight: 1,
          color: 'var(--color-text-primary)',
          whiteSpace: 'nowrap',
        }}
      >
        24 BLENDZ
      </span>
    </span>
  );
}
