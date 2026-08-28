'use client';

import { useEffect, useState } from 'react';
import { SERVICE, TEL_URL } from '@/config/business';
import { useBooking } from '@/components/booking/BookingProvider';

/**
 * Sticky booking bar for phones.
 *
 * It stays out of the way in the two places it would be noise: at the top of
 * the page, where the hero CTA is already on screen, and while the booking
 * section itself is visible.
 *
 * Always mounted and translated out of view, rather than conditionally
 * rendered: a presence animation has to finish before its element unmounts,
 * and a booking bar that refuses to leave is worse than one that never
 * arrived. `inert` keeps it out of the tab order and the accessibility tree
 * while it is hidden.
 */
export function MobileCta() {
  const [visible, setVisible] = useState(false);
  const { startBooking } = useBooking();

  useEffect(() => {
    const bookingSection = document.getElementById('boka');
    let bookingVisible = false;
    let scrolledPastHero = false;

    const update = () => setVisible(scrolledPastHero && !bookingVisible);

    const onScroll = () => {
      scrolledPastHero = window.scrollY > window.innerHeight * 0.55;
      update();
    };

    const observer = bookingSection
      ? new IntersectionObserver(
          ([entry]) => {
            bookingVisible = entry?.isIntersecting ?? false;
            update();
          },
          { rootMargin: '-10% 0px -35% 0px' },
        )
      : null;

    if (bookingSection && observer) observer.observe(bookingSection);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      observer?.disconnect();
    };
  }, []);

  return (
    <div
      className="mobile-cta safe-bottom lg:hidden"
      data-visible={visible ? 'true' : undefined}
      inert={!visible}
      aria-hidden={!visible}
    >
      <div className="shell flex items-center gap-3 py-3">
        <div className="min-w-0 flex-1">
          <p className="font-display text-[1.05rem] leading-tight text-primary">{SERVICE.name}</p>
          <p className="t-caption tnum mt-0.5">
            {SERVICE.priceSek} kr · {SERVICE.durationMinutes} min
          </p>
        </div>
        <a href={TEL_URL} className="btn btn-secondary btn-sm" aria-label="Ring 24 Blendz">
          Ring
        </a>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => startBooking()}>
          Boka tid
        </button>
      </div>
    </div>
  );
}
