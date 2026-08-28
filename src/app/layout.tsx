import type { Metadata, Viewport } from 'next';
import { Instrument_Sans, Instrument_Serif } from 'next/font/google';
import { BUSINESS, SERVICE, TIMEZONE, describeSchedule, type ScheduleSummary } from '@/config/business';
import { getLogoAsset } from '@/lib/brand-asset';
import { getScheduleForDisplay } from '@/lib/schedule';
import { absoluteUrl, HAS_SITE_URL, SITE_URL } from '@/lib/site-url';
import './globals.css';

/**
 * The pairing.
 *
 * Instrument Serif is a high-contrast editorial face — the thick/thin inside
 * the letterforms is the same raking light the rest of the design is built on.
 * It ships one weight, which is a constraint worth having: hierarchy has to
 * come from size and space rather than from bolding things.
 *
 * Instrument Sans is its designed companion, so the pairing is a decision
 * rather than a coincidence. It carries everything operational — booking,
 * forms, the calendar, admin — where legibility outranks personality.
 *
 * `latin-ext` is not optional: it is the subset that carries å, ä and ö.
 * Both are self-hosted by next/font at build time — no external request, which
 * also keeps the font-src CSP locked to 'self'.
 */
const instrumentSerif = Instrument_Serif({
  subsets: ['latin', 'latin-ext'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-instrument-serif',
  display: 'swap',
});

const instrumentSans = Instrument_Sans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-instrument-sans',
  display: 'swap',
});

function buildDescription(hours: ScheduleSummary): string {
  return `${SERVICE.name} ${SERVICE.priceSek} kr hos ${BUSINESS.name} i ${BUSINESS.city}. ${hours.hours}. Boka tid på under en minut.`;
}

/**
 * Generated per request rather than declared as a constant: the description and
 * the structured data below both quote opening hours, and those live in the
 * database once the barber has edited them.
 */
export async function generateMetadata(): Promise<Metadata> {
  const description = buildDescription(describeSchedule(await getScheduleForDisplay()));

  return {
  // Omitted rather than defaulted: a localhost metadataBase makes every
  // canonical and og:url in production point at the developer's machine.
  ...(HAS_SITE_URL ? { metadataBase: new URL(SITE_URL) } : {}),
  title: {
    default: `${BUSINESS.name} — ${BUSINESS.tagline}`,
    template: `%s — ${BUSINESS.name}`,
  },
  description,
  applicationName: BUSINESS.name,
  keywords: ['barber', 'barberare', 'frisör', 'klippning', BUSINESS.city, BUSINESS.name, 'boka tid'],
  authors: [{ name: BUSINESS.name }],
  ...(HAS_SITE_URL ? { alternates: { canonical: '/' as const } } : {}),
  openGraph: {
    type: 'website',
    locale: 'sv_SE',
    ...(HAS_SITE_URL ? { url: SITE_URL } : {}),
    siteName: BUSINESS.name,
    title: `${BUSINESS.name} — ${BUSINESS.tagline}`,
    description,
  },
  twitter: {
    card: 'summary_large_image',
    title: `${BUSINESS.name} — ${BUSINESS.tagline}`,
    description,
  },
  robots: { index: true, follow: true },
  icons: {
    icon: [{ url: getLogoAsset().src }],
    apple: [{ url: getLogoAsset().src }],
  },
    formatDetection: { telephone: true },
  };
}

export const viewport: Viewport = {
  themeColor: '#08080A',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

/**
 * Structured data. Every field here is verified: name, phone, email, city,
 * price and hours. No street address, no ratings, no review counts — those do
 * not exist for this business and inventing them would be lying to Google and
 * to customers alike.
 */
function localBusinessJsonLd(hours: ScheduleSummary) {
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  return {
    '@context': 'https://schema.org',
    '@type': 'HairSalon',
    name: BUSINESS.name,
    description: buildDescription(hours),
    ...(HAS_SITE_URL ? { url: SITE_URL } : {}),
    telephone: BUSINESS.phoneE164,
    email: BUSINESS.email,
    image: absoluteUrl(getLogoAsset().src),
    priceRange: `${SERVICE.priceSek} SEK`,
    currenciesAccepted: 'SEK',
    address: {
      '@type': 'PostalAddress',
      addressLocality: BUSINESS.city,
      addressCountry: 'SE',
    },
    areaServed: { '@type': 'City', name: BUSINESS.city },
    openingHoursSpecification: hours.open.map((day) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: `https://schema.org/${dayNames[day.weekday]}`,
      opens: day.opensAt,
      closes: day.closesAt,
    })),
    makesOffer: {
      '@type': 'Offer',
      itemOffered: { '@type': 'Service', name: SERVICE.name, description: SERVICE.description },
      price: String(SERVICE.priceSek),
      priceCurrency: 'SEK',
    },
    potentialAction: {
      '@type': 'ReserveAction',
      target: { '@type': 'EntryPoint', urlTemplate: absoluteUrl('/#boka') },
      result: { '@type': 'Reservation', name: `${SERVICE.name} hos ${BUSINESS.name}` },
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const hours = describeSchedule(await getScheduleForDisplay());

  return (
    <html lang="sv" data-timezone={TIMEZONE} className={`${instrumentSerif.variable} ${instrumentSans.variable}`}>
      <body>
        {/*
          Scroll reveals render as `opacity: 0` in the server HTML and are
          animated in on the client. Without JavaScript that would leave the
          page blank — so a visitor who cannot run it still gets the price,
          the hours, the address and a phone number to call.
        */}
        <noscript>
          <style
            dangerouslySetInnerHTML={{
              __html:
                'main *, footer * { opacity: 1 !important; transform: none !important; filter: none !important; }',
            }}
          />
        </noscript>

        {/* The room: a fixed light wash and a fine grain, behind everything. */}
        <div className="roomlight" aria-hidden="true" />
        <div className="grain" aria-hidden="true" />
        {children}
        <script
          type="application/ld+json"
          // Structured data is generated server-side from config, never from user input.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessJsonLd(hours)) }}
        />
      </body>
    </html>
  );
}
