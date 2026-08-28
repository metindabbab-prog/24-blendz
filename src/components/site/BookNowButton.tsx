'use client';

import type { ReactNode } from 'react';
import { useBooking } from '@/components/booking/BookingProvider';
import { useMagnetic } from '@/components/ui/interaction';

/**
 * Every "Boka tid" control on the page routes through here.
 *
 * The primary action carries the magnetic pull — a few pixels of lean toward
 * the pointer, on desktop pointers only. It is written to a custom property, so
 * it composes with the hover lift and the press compression the stylesheet
 * already owns rather than overwriting them.
 */
export function BookNowButton({
  children,
  className = 'btn btn-primary',
}: {
  children: ReactNode;
  className?: string;
}) {
  const { startBooking } = useBooking();
  const ref = useMagnetic<HTMLButtonElement>();

  return (
    <button ref={ref} type="button" className={className} onClick={() => startBooking()}>
      {children}
    </button>
  );
}
