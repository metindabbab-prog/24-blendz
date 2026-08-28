import type { NextConfig } from 'next';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // This project sits inside a folder that holds other projects; pin the root
  // so the bundler does not walk up and adopt a sibling lockfile.
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },
  poweredByHeader: false,
  compress: true,
  // pg opens real sockets and loads optional native helpers: let it run as a
  // plain Node dependency inside the server bundle rather than being traced.
  serverExternalPackages: ['pg'],
  images: {
    formats: ['image/avif', 'image/webp'],
    // The logo is rendered at a higher quality than the default: it is a small
    // mark with fine linework, and artefacts in it are very visible.
    qualities: [75, 90],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
          /*
           * The last line of defence behind an already-clean XSS surface.
           * `unsafe-inline` for styles is required by Next's inlined critical
           * CSS and by the inline style attributes this design uses; scripts
           * need it for the framework's bootstrap payload. Everything else is
           * locked to this origin — no third-party script, frame or form
           * target can load at all.
           */
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              "font-src 'self' data:",
              "connect-src 'self'",
              "form-action 'self'",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "object-src 'none'",
            ].join('; '),
          },
          // Only meaningful once TLS terminates in front of this app; harmless
          // over plain HTTP, where browsers ignore it.
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        ],
      },
      {
        // Never let a proxy or browser cache a personal booking or admin payload.
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store, max-age=0' }],
      },
    ];
  },
};

export default nextConfig;
