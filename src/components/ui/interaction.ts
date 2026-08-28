'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * The pointer-driven layer.
 *
 * Three hooks, one rule between them: everything here is enhancement. If the
 * device has no fine pointer, or the viewer has asked for reduced motion, the
 * hooks attach nothing at all — no listeners, no writes, no stuck state. The
 * component underneath is fully usable either way.
 *
 * All pointer work is coalesced to one write per animation frame. A raw
 * pointermove handler that touches the DOM fires far faster than the display
 * refreshes, and the extra writes are thrown away by the compositor anyway.
 */

/** True only for a device with a real hovering pointer and motion allowed. */
export function useFinePointer(): boolean {
  const [fine, setFine] = useState(false);

  useEffect(() => {
    const pointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const sync = () => setFine(pointer.matches && !motion.matches);
    sync();

    pointer.addEventListener('change', sync);
    motion.addEventListener('change', sync);
    return () => {
      pointer.removeEventListener('change', sync);
      motion.removeEventListener('change', sync);
    };
  }, []);

  return fine;
}

/**
 * Magnetic pull on a primary action.
 *
 * The button leans toward the pointer by a few pixels and springs back on
 * leave. Written to a CSS custom property rather than to `transform`, so the
 * stylesheet still owns the button's hover lift and press compression and the
 * two compose instead of fighting — see `--mag-x` in `.btn`.
 *
 * Deliberately tiny (6px). A button that visibly chases the cursor is a gimmick
 * and makes the control harder to hit; this should register as weight, not as
 * movement. Transform only, so it can never shift layout.
 */
export function useMagnetic<T extends HTMLElement>(strength = 0.28, max = 6) {
  const ref = useRef<T>(null);
  const fine = useFinePointer();

  useEffect(() => {
    const element = ref.current;
    if (!element || !fine) return;

    let frame = 0;
    let pending: { x: number; y: number } | null = null;

    const write = () => {
      frame = 0;
      if (!pending) return;
      element.style.setProperty('--mag-x', `${pending.x}px`);
      element.style.setProperty('--mag-y', `${pending.y}px`);
    };

    const schedule = (x: number, y: number) => {
      pending = { x, y };
      if (!frame) frame = requestAnimationFrame(write);
    };

    const clamp = (value: number) => Math.max(-max, Math.min(max, value));

    const onMove = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      const dx = event.clientX - (box.left + box.width / 2);
      const dy = event.clientY - (box.top + box.height / 2);
      schedule(clamp(dx * strength), clamp(dy * strength));
    };

    const onLeave = () => schedule(0, 0);

    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerleave', onLeave);
    // A press that ends outside the element would otherwise leave it leaning.
    element.addEventListener('pointercancel', onLeave);
    element.addEventListener('blur', onLeave);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerleave', onLeave);
      element.removeEventListener('pointercancel', onLeave);
      element.removeEventListener('blur', onLeave);
      element.style.removeProperty('--mag-x');
      element.style.removeProperty('--mag-y');
    };
  }, [fine, strength, max]);

  return ref;
}

/**
 * A soft local light that follows the pointer across a surface.
 *
 * Writes the pointer position as a percentage into `--px` / `--py`; the
 * gradient itself lives in `.lit` in the stylesheet, at an opacity low enough
 * that it reads as the surface catching light rather than as an orb chasing
 * the cursor. Never attached on touch, where there is no pointer to follow and
 * a highlight left behind by a tap would simply be wrong.
 */
export function useSurfaceLight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const fine = useFinePointer();

  useEffect(() => {
    const element = ref.current;
    if (!element || !fine) return;

    let frame = 0;
    let pending: { x: number; y: number } | null = null;

    const write = () => {
      frame = 0;
      if (!pending) return;
      element.style.setProperty('--px', `${pending.x}%`);
      element.style.setProperty('--py', `${pending.y}%`);
    };

    const onMove = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      pending = {
        x: ((event.clientX - box.left) / box.width) * 100,
        y: ((event.clientY - box.top) / box.height) * 100,
      };
      if (!frame) frame = requestAnimationFrame(write);
    };

    element.addEventListener('pointermove', onMove);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      element.removeEventListener('pointermove', onMove);
      element.style.removeProperty('--px');
      element.style.removeProperty('--py');
    };
  }, [fine]);

  return ref;
}

/**
 * Scroll progress for the header, as a 0 → 1 value over the first `distance`
 * pixels.
 *
 * The header is a continuous function of this number — height, backdrop, the
 * hairline under it — so it interpolates instead of snapping between a "top"
 * and a "scrolled" class. Written to a custom property rather than held in
 * React state: this changes on every scroll frame, and re-rendering the header
 * sixty times a second to move a blur radius would be absurd.
 */
export function useHeaderScroll<T extends HTMLElement>(distance = 120) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    let frame = 0;
    let last = -1;

    const write = () => {
      frame = 0;
      const progress = Math.min(1, window.scrollY / distance);
      // Two decimals is finer than any of the derived values can show, and it
      // stops a sub-pixel scroll from writing to the DOM at all.
      const rounded = Math.round(progress * 100) / 100;
      if (rounded === last) return;
      last = rounded;
      element.style.setProperty('--scrolled', String(rounded));
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(write);
    };

    write();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, [distance]);

  return ref;
}
