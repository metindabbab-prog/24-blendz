'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { SERVICE, TEL_URL } from '@/config/business';
import { useBooking } from '@/components/booking/BookingProvider';
import { Wordmark, type Brand } from '@/components/ui/Logo';
import { useHeaderScroll, useMagnetic } from '@/components/ui/interaction';

const NAV = [
  { href: '#tjanst', label: 'Tjänst' },
  { href: '#boka', label: 'Boka' },
  { href: '#hitta-hit', label: 'Hitta hit' },
  { href: '#fragor', label: 'Frågor' },
] as const;

/**
 * The header interpolates; it does not switch states.
 *
 * `useHeaderScroll` writes a 0 → 1 progress value into `--scrolled`, and every
 * property in `.site-header` — height, backdrop blur, the hairline underneath —
 * is a function of that number. There is no "top" class and no "scrolled"
 * class, so there is nothing to snap between: at 40px of scroll the header is
 * genuinely a third of the way compacted.
 */
export function Header({ brand }: { brand: Brand }) {
  const headerRef = useHeaderScroll<HTMLElement>();
  const ctaRef = useMagnetic<HTMLButtonElement>();
  const [menuOpen, setMenuOpen] = useState(false);
  const { startBooking } = useBooking();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }, []);

  /**
   * While the menu is open the page behind it must not scroll. Compensating
   * for the scrollbar width stops the layout jumping sideways on desktop.
   */
  useEffect(() => {
    if (!menuOpen) return;

    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    const { overflow, paddingRight } = document.body.style;
    document.body.style.overflow = 'hidden';
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;

    return () => {
      document.body.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
    };
  }, [menuOpen]);

  /**
   * While the menu is open it behaves as a modal dialog: Escape closes it and
   * returns focus, Tab cycles inside it, and the page behind is made `inert` so
   * neither the keyboard nor a screen reader can reach the forty-odd controls
   * sitting invisible underneath a full-screen overlay.
   *
   * The overlay itself stays mounted when closed and is made `inert` instead —
   * see `.nav-overlay`. That is what lets it animate closed as well as open
   * without an unmount ever waiting on an animation to finish.
   */
  useEffect(() => {
    if (!menuOpen) return;

    const sheet = sheetRef.current;
    const background = [document.getElementById('main'), document.querySelector('footer')].filter(
      (node): node is HTMLElement => node !== null,
    );
    for (const node of background) node.inert = true;

    const focusables = () =>
      sheet
        ? Array.from(
            sheet.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((node) => node.offsetParent !== null)
        : [];

    // Move focus in, so the next Tab starts inside the menu rather than behind it.
    focusables()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        return;
      }

      if (event.key !== 'Tab') return;

      const items = focusables();
      if (items.length === 0) return;

      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;

      if (event.shiftKey && (active === first || !sheet?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      for (const node of background) node.inert = false;
    };
  }, [menuOpen, close]);

  return (
    <>
      <header ref={headerRef} className="site-header">
        <div className="shell flex h-full items-center justify-between gap-4">
          <a
            href="#top"
            className="header-mark shrink-0"
            aria-label="24 BLENDZ, till toppen"
            onClick={() => setMenuOpen(false)}
          >
            <Wordmark brand={brand} size={32} priority />
          </a>

          <nav aria-label="Huvudmeny" className="hidden items-center lg:flex">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} className="nav-link">
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            {/* The offer stays on screen at all times, beside the action. */}
            <span className="eyebrow eyebrow-sm hidden xl:inline">
              {SERVICE.name} · {SERVICE.priceSek} kr
            </span>

            <button
              ref={ctaRef}
              type="button"
              className="btn btn-primary btn-sm hidden sm:inline-flex"
              onClick={() => startBooking()}
            >
              Boka tid
            </button>

            <button
              ref={menuButtonRef}
              type="button"
              className="btn btn-secondary btn-sm lg:hidden"
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label={menuOpen ? 'Stäng meny' : 'Öppna meny'}
              onClick={() => (menuOpen ? close() : setMenuOpen(true))}
            >
              <MenuGlyph open={menuOpen} />
            </button>
          </div>
        </div>
      </header>

      <div
        id="mobile-menu"
        className="nav-overlay lg:hidden"
        data-open={menuOpen}
        inert={!menuOpen}
        role="dialog"
        aria-modal="true"
        aria-label="Meny"
      >
        {/* A press outside the sheet closes it, which is what the scrim is for. */}
        <button
          type="button"
          className="nav-scrim"
          tabIndex={-1}
          aria-hidden="true"
          onClick={close}
        />

        <div ref={sheetRef} className="nav-sheet">
          <nav aria-label="Meny" className="shell flex flex-col" style={{ paddingTop: 'calc(var(--header-height) + 12px)', paddingBottom: 32 }}>
            {NAV.map((item, index) => (
              <a
                key={item.href}
                href={item.href}
                className="nav-sheet-link font-display"
                style={{ ['--i' as string]: index }}
                onClick={close}
              >
                {item.label}
                <span className="nav-sheet-index">{String(index + 1).padStart(2, '0')}</span>
              </a>
            ))}

            <div className="nav-sheet-actions mt-9 flex flex-col gap-3">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => {
                  close();
                  startBooking();
                }}
              >
                Boka tid · {SERVICE.priceSek} kr
              </button>
              <a href={TEL_URL} className="btn btn-secondary btn-block" onClick={close}>
                Ring oss
              </a>
            </div>
          </nav>
        </div>
      </div>
    </>
  );
}

/** Two rules that cross into an X. Transform only, no layout shift. */
function MenuGlyph({ open }: { open: boolean }) {
  const line = {
    transition:
      'transform var(--duration-standard) var(--ease-spring), top var(--duration-standard) var(--ease-spring)',
  } as const;

  return (
    <span aria-hidden="true" className="relative block h-3 w-5">
      <span
        className="absolute left-0 block h-px w-5 bg-current"
        style={{ ...line, top: open ? 6 : 1, transform: open ? 'rotate(45deg)' : 'none' }}
      />
      <span
        className="absolute left-0 block h-px w-5 bg-current"
        style={{ ...line, top: open ? 6 : 11, transform: open ? 'rotate(-45deg)' : 'none' }}
      />
    </span>
  );
}
