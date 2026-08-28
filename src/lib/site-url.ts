/**
 * The public origin this deployment is served from.
 *
 * Used for canonical URLs, Open Graph and the LocalBusiness structured data —
 * all of which are wrong, and publicly wrong, if they say `localhost`.
 *
 * Resolution order:
 *   1. NEXT_PUBLIC_SITE_URL — set it explicitly and this is what is used.
 *   2. The host's own build variable. Netlify sets URL for production deploys
 *      and DEPLOY_PRIME_URL for branch and preview deploys; Vercel sets
 *      VERCEL_URL without a scheme.
 *   3. In development only, localhost.
 *
 * If none of those resolve in production the value is empty, and callers omit
 * the canonical/OG tags rather than publishing a localhost address. A missing
 * tag is recoverable; a tag pointing at localhost is served to crawlers.
 */

function fromHost(): string | null {
  // Netlify: production deploys.
  const netlify = process.env.URL?.trim();
  if (netlify) return netlify;

  // Netlify: deploy previews and branch deploys.
  const netlifyPreview = process.env.DEPLOY_PRIME_URL?.trim();
  if (netlifyPreview) return netlifyPreview;

  // Vercel supplies a bare host, no scheme.
  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) return vercel.startsWith('http') ? vercel : `https://${vercel}`;

  return null;
}

function resolve(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');

  const host = fromHost();
  if (host) return host.replace(/\/+$/, '');

  if (process.env.NODE_ENV !== 'production') return 'http://localhost:4321';

  return '';
}

export const SITE_URL = resolve();

/** True when a real public origin is known, so absolute URLs can be emitted. */
export const HAS_SITE_URL = SITE_URL.length > 0;

/** Absolute URL for a path, or the path itself when the origin is unknown. */
export function absoluteUrl(path: string): string {
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return HAS_SITE_URL ? `${SITE_URL}${suffix}` : suffix;
}
