import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Resolves the 24 BLENDZ logo.
 *
 * The official mark is a raster file the owner supplies. Drop it in as
 * `public/logo.png` (or .webp / .svg / .jpg) and every logo slot in the site —
 * header, hero, footer, confirmation, favicon, social card — picks it up with
 * no code change. Until then a neutral placeholder mark is used, and
 * `isPlaceholder` stays true so the app can be honest about it.
 *
 * On serverless hosts `public/` is served by the CDN and is not part of the
 * function bundle by default, so netlify.toml ships `public/**` with the
 * functions and this lookup keeps working there. The path stays statically
 * scoped to one subfolder on purpose: anything less specific makes the bundler
 * trace the entire project into the server output.
 */

const CANDIDATES = ['logo.svg', 'logo.png', 'logo.webp', 'logo.jpg', 'logo.jpeg'] as const;

export type BrandAsset = { src: string; isPlaceholder: boolean };

let cached: BrandAsset | null = null;

export function getLogoAsset(): BrandAsset {
  if (cached) return cached;

  const publicDir = join(process.cwd(), 'public');
  for (const candidate of CANDIDATES) {
    if (existsSync(join(publicDir, candidate))) {
      cached = { src: `/${candidate}`, isPlaceholder: false };
      return cached;
    }
  }

  cached = { src: '/logo-placeholder.svg', isPlaceholder: true };
  return cached;
}
