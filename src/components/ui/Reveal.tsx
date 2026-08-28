'use client';

import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { EASE, STAGGER, reveal, staggerParent, type RevealKind } from '@/lib/motion';

/**
 * Scroll and load reveals.
 *
 * Six named ways for something to arrive (see `RevealKind`), and no seventh.
 * A page where every section enters differently reads as restless; a page where
 * everything fades reads as a template. The vocabulary is small on purpose, and
 * each kind is assigned by what the element IS:
 *
 *   rise    body copy, list items, small blocks
 *   settle  panels that carry weight — the booking flow, the board
 *   side    editorial asides and rail content
 *   soft    section statements, where blur-to-sharp reads as focus pulling in
 *   scale   a single figure or mark
 *   fade    anything already carrying motion of its own
 *
 * Transform and opacity only, apart from `soft`, which is the one place a blur
 * filter is animated. Every kind collapses to a plain fade when the viewer has
 * asked the OS to reduce motion — nothing ever fails to appear.
 */

type As = 'div' | 'section' | 'li' | 'article' | 'header' | 'span' | 'dl' | 'ul' | 'ol' | 'p';

type RevealProps = {
  children: ReactNode;
  delay?: number;
  distance?: number;
  kind?: RevealKind;
  className?: string;
  as?: As;
};

/** Reveals once, when scrolled into view. */
export function Reveal({
  children,
  delay = 0,
  distance = 22,
  kind = 'rise',
  className,
  as = 'div',
}: RevealProps) {
  const reduced = useReducedMotion() ?? false;
  const Component = motion[as];

  return (
    <Component
      className={className}
      variants={reveal(reduced, distance, delay, kind)}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '-70px' }}
    >
      {children}
    </Component>
  );
}

/** Reveals immediately on mount — the hero sequence, not scroll. */
export function Enter({
  children,
  delay = 0,
  distance = 16,
  kind = 'rise',
  className,
  as = 'div',
}: RevealProps) {
  const reduced = useReducedMotion() ?? false;
  const Component = motion[as];

  return (
    <Component
      className={className}
      data-enter=""
      variants={reveal(reduced, distance, delay, kind)}
      initial="hidden"
      animate="visible"
    >
      {children}
    </Component>
  );
}

/** Staggers its direct `RevealItem` children when scrolled into view. */
export function RevealGroup({
  children,
  className,
  step = STAGGER.base,
  delay = 0,
  as = 'div',
}: {
  children: ReactNode;
  className?: string;
  step?: number;
  delay?: number;
  as?: As;
}) {
  const reduced = useReducedMotion() ?? false;
  const Component = motion[as];

  return (
    <Component
      className={className}
      variants={staggerParent(reduced, step, delay)}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '-70px' }}
    >
      {children}
    </Component>
  );
}

export function RevealItem({
  children,
  className,
  distance = 16,
  kind = 'rise',
  as = 'div',
}: {
  children: ReactNode;
  className?: string;
  distance?: number;
  kind?: RevealKind;
  as?: As;
}) {
  const reduced = useReducedMotion() ?? false;
  const Component = motion[as];

  return (
    <Component className={className} variants={reveal(reduced, distance, 0, kind)}>
      {children}
    </Component>
  );
}

/**
 * The mark settling in.
 *
 * The one flourish on the page: it arrives slightly large and slightly soft and
 * resolves, which is what a lens focusing looks like. First in the hero
 * sequence, because the brand is the first thing to say.
 */
export function LogoEntrance({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion() ?? false;

  return (
    <motion.div
      className={className}
      data-enter=""
      initial={{
        opacity: 0,
        scale: reduced ? 1 : 1.08,
        filter: reduced ? 'none' : 'blur(12px)',
      }}
      animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
      transition={{ duration: reduced ? 0.25 : 1.05, ease: EASE.reveal }}
    >
      {children}
    </motion.div>
  );
}

export type MaskedLine = { text: string; className?: string };

/**
 * Headline that wipes up from behind a mask, one line at a time.
 *
 * The motion is CSS — see `mask-rise` in globals.css — and that is a
 * correctness decision, not a performance one. A JavaScript transform holds the
 * line at its start position until animation frames tick, and a tab that loads
 * in the background never ticks: the most important element on the page would
 * sit hidden behind its own mask until the visitor came back to it. Driving it
 * from CSS makes the element's resting state the visible one, so the worst
 * case is a headline that appears without motion rather than one that never
 * appears at all.
 *
 * The mask is an overflow clip, which keeps this transform-only — but the clip
 * box has to be able to contain the glyphs. A display line-height below 1 makes
 * the line box shorter than the type itself, and the clip then amputates every
 * descender. `.mask-line` gives the clip descender room as padding and takes
 * the optical tightness back with a negative margin; the travel below is set
 * from that padded total, not from the line box.
 */
export function MaskedLines({
  lines,
  className,
  delay = 0,
}: {
  lines: readonly MaskedLine[];
  className?: string;
  delay?: number;
}) {
  return (
    <span className={className ? `mask-lines ${className}` : 'mask-lines'}>
      {lines.map((line, index) => (
        <span
          key={line.text}
          className={line.className ? `mask-line ${line.className}` : 'mask-line'}
        >
          <span
            style={{
              ['--i' as string]: index,
              ['--mask-delay' as string]: `${delay}s`,
            }}
          >
            {line.text}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * A statement that resolves word by word.
 *
 * Words, not characters. Character-by-character animation on a real sentence
 * is a screensaver: it delays comprehension and, on a headline of any length,
 * looks like the page is malfunctioning. Word groups keep the phrase readable
 * the whole way in while still giving the line a cadence.
 *
 * The words carry a small blur that resolves as they land — focus pulling in,
 * which is the same idea as the logo entrance one level down in emphasis.
 *
 * Whitespace is preserved by rendering the space inside each word's span, so
 * copy still selects and reads normally to a screen reader.
 */
export function WordReveal({
  text,
  className,
  delay = 0,
  step = STAGGER.tight,
  as = 'span',
}: {
  text: string;
  className?: string;
  delay?: number;
  step?: number;
  as?: 'span' | 'h2' | 'h3' | 'p';
}) {
  const reduced = useReducedMotion() ?? false;
  const Component = motion[as];
  const words = text.split(' ');

  return (
    <Component
      className={className}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '-70px' }}
      variants={staggerParent(reduced, step, delay)}
    >
      {words.map((word, index) => (
        <motion.span
          key={`${word}-${index}`}
          style={{ display: 'inline-block', willChange: 'transform' }}
          variants={{
            hidden: reduced
              ? { opacity: 0 }
              : { opacity: 0, y: '0.42em', filter: 'blur(8px)' },
            visible: {
              opacity: 1,
              y: 0,
              filter: 'blur(0px)',
              transition: { duration: reduced ? 0.2 : 0.62, ease: EASE.reveal },
            },
          }}
        >
          {word}
          {index < words.length - 1 ? ' ' : ''}
        </motion.span>
      ))}
    </Component>
  );
}
