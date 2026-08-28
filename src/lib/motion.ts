import type { Variants } from 'motion/react';

/**
 * The motion language.
 *
 * These values mirror the `--ease-*` and `--duration-*` tokens in globals.css.
 * CSS handles hover and press (cheap, interruptible); this file handles
 * entrances, step changes and anything that needs orchestration.
 *
 * Rules the whole product follows:
 *   - transform and opacity only, so everything stays on the compositor
 *   - a curve is chosen for the action, never used because it is the default
 *   - one orchestrated moment per view, not motion on every element
 *   - every component reads `useReducedMotion()` and collapses to a plain fade
 *   - nothing whose correctness matters waits for an animation to finish
 */

export const EASE = {
  /** Presses and hovers. Fast to leave, quick to answer. */
  micro: [0.3, 0, 0.2, 1],
  /** Navigation and layout change. Even, unshowy. */
  nav: [0.4, 0, 0.2, 1],
  /** Entrances. A long soft tail, so content settles rather than stops. */
  reveal: [0.16, 1, 0.3, 1],
  /** Sheets and drawers — weight arriving. */
  spring: [0.34, 1.28, 0.42, 1],
  /** A controlled overshoot, reserved for a selection locking in. */
  overshoot: [0.22, 1.4, 0.36, 1],
  /** Leaving. Accelerates away. */
  exit: [0.55, 0, 0.9, 0.35],
} as const;

export const DURATION = {
  micro: 0.09,
  fast: 0.16,
  standard: 0.26,
  emphasis: 0.42,
  dramatic: 0.72,
} as const;

/** Stagger steps, in seconds. */
export const STAGGER = {
  tight: 0.035,
  base: 0.06,
  loose: 0.09,
} as const;

/**
 * The reveal vocabulary.
 *
 * Six named ways for something to arrive, deliberately limited so the page
 * stays coherent — a section that reveals differently every time is noise, not
 * craft. Each one is transform + opacity, with an optional blur that resolves
 * to sharp (`soft`), which is the only filter animated anywhere.
 */
export type RevealKind = 'rise' | 'settle' | 'side' | 'soft' | 'scale' | 'fade';

function hidden(kind: RevealKind, distance: number) {
  switch (kind) {
    case 'rise':
      return { opacity: 0, y: distance };
    case 'settle':
      // Arrives from slightly below AND slightly large, so it lands rather
      // than slides. Used for panels that carry weight.
      return { opacity: 0, y: distance * 0.7, scale: 1.02 };
    case 'side':
      return { opacity: 0, x: distance };
    case 'soft':
      return { opacity: 0, y: distance * 0.5, filter: 'blur(10px)' };
    case 'scale':
      return { opacity: 0, scale: 0.94 };
    case 'fade':
      return { opacity: 0 };
  }
}

function shown(kind: RevealKind) {
  switch (kind) {
    case 'settle':
      return { opacity: 1, y: 0, scale: 1 };
    case 'side':
      return { opacity: 1, x: 0 };
    case 'soft':
      return { opacity: 1, y: 0, filter: 'blur(0px)' };
    case 'scale':
      return { opacity: 1, scale: 1 };
    default:
      return { opacity: 1, y: 0 };
  }
}

/**
 * Builds a reveal. `reduced` collapses every variant to a plain fade — no
 * travel, no blur, shorter timing — while keeping the element arriving, so the
 * page still reads as composed rather than as a static dump.
 */
export function reveal(
  reduced: boolean,
  distance = 22,
  delay = 0,
  kind: RevealKind = 'rise',
): Variants {
  const duration = kind === 'soft' || kind === 'settle' ? DURATION.dramatic : DURATION.emphasis;

  return {
    hidden: reduced ? { opacity: 0 } : hidden(kind, distance),
    visible: {
      ...(reduced ? { opacity: 1 } : shown(kind)),
      transition: {
        duration: reduced ? 0.2 : duration,
        delay: reduced ? 0 : delay,
        ease: EASE.reveal,
      },
    },
  };
}

/** Parent that staggers its revealed children. */
export function staggerParent(reduced: boolean, step: number = STAGGER.base, delay = 0): Variants {
  return {
    hidden: {},
    visible: {
      transition: { staggerChildren: reduced ? 0 : step, delayChildren: reduced ? 0 : delay },
    },
  };
}

/**
 * Entrance for a booking step.
 *
 * Entrance only, deliberately. An exit animation has to finish before its
 * element unmounts, so anything that gates content on one can strand the
 * previous view on screen. Collapsing and dismissing are done in CSS instead —
 * see `.collapsible` in globals.css.
 */
export function stepEnter(reduced: boolean) {
  return {
    initial: { opacity: 0, x: reduced ? 0 : 18 },
    animate: {
      opacity: 1,
      x: 0,
      transition: { duration: reduced ? 0.15 : DURATION.standard, ease: EASE.reveal },
    },
  };
}
