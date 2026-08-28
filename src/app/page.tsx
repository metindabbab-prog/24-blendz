import { BUSINESS, SERVICE, describeSchedule } from '@/config/business';
import { BookingProvider } from '@/components/booking/BookingProvider';
import { BookingSection } from '@/components/booking/BookingSection';
import { Assurance } from '@/components/site/Assurance';
import { ClosingCta } from '@/components/site/ClosingCta';
import { Faq } from '@/components/site/Faq';
import { Footer } from '@/components/site/Footer';
import { Header } from '@/components/site/Header';
import { Hero } from '@/components/site/Hero';
import { Location } from '@/components/site/Location';
import { MobileCta } from '@/components/site/MobileCta';
import { Service } from '@/components/site/Service';
import { Ticker } from '@/components/ui/Ticker';
import { getBoardData } from '@/lib/board';
import { getSchedule } from '@/lib/schedule';
import { getLogoAsset } from '@/lib/brand-asset';
import { PARAM_DATE, PARAM_STEP, PARAM_TIME, parseFlow } from '@/lib/booking-flow';

/**
 * Availability is live, so the page renders per request. It is cheap: one
 * database read for the hero board, everything else is static markup.
 */
export const dynamic = 'force-dynamic';

/** A single query value, ignoring the repeated-parameter form. */
function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const logo = getLogoAsset();
  const board = await getBoardData();
  // One read, shared by every statement of opening hours on the page — so the
  // site cannot advertise hours the barber has since changed.
  const hours = describeSchedule(await getSchedule());

  // Parsing the booking step here means a shared link renders on the right
  // step immediately, with no flash of the calendar during hydration.
  const params = await searchParams;
  const initialFlow = parseFlow({
    step: one(params[PARAM_STEP]),
    date: one(params[PARAM_DATE]),
    time: one(params[PARAM_TIME]),
  });

  /* The band carries facts, which is what earns it its motion. */
  const tickerItems = [
    BUSINESS.name,
    SERVICE.name,
    `${SERVICE.priceSek} kr`,
    `${SERVICE.durationMinutes} min`,
    hours.hours,
    BUSINESS.venue,
    BUSINESS.city,
    BUSINESS.landmark,
  ];

  return (
    <BookingProvider initial={initialFlow}>
      <a className="skip-link" href="#boka">
        Hoppa till bokning
      </a>

      <Header brand={logo} />

      <main id="main">
        <Hero brand={logo} board={board} hours={hours} />
        <Ticker items={tickerItems} />
        <Service />
        <BookingSection logoSrc={logo.src} hours={hours} />
        <Assurance />
        <Location hours={hours} />
        <Faq hours={hours} />
        <ClosingCta />
      </main>

      <Footer brand={logo} hours={hours} />
      <MobileCta />
    </BookingProvider>
  );
}
