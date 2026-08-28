'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { DURATION, EASE } from '@/lib/motion';

/**
 * Animates its own height to match its content.
 *
 * Without this, swapping booking steps collapses the container to zero for a
 * frame — the page jumps, and whatever the customer was looking at moves under
 * their thumb. Measuring the child and tweening the wrapper keeps the layout
 * continuous through the transition.
 *
 * Height is a layout property, so this is deliberately used on exactly one
 * container rather than sprinkled around.
 */
export function AutoHeight({ children, className }: { children: ReactNode; className?: string }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | 'auto'>('auto');
  const reduced = useReducedMotion() ?? false;

  useEffect(() => {
    const element = inner.current;
    if (!element) return;

    // ResizeObserver is an external subscription, so setting state from its
    // callback is the intended pattern rather than an effect-time write.
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <motion.div
      className={className}
      animate={{ height }}
      initial={false}
      transition={{ duration: reduced ? 0 : DURATION.standard, ease: EASE.reveal }}
      style={{ overflow: 'hidden' }}
    >
      <div ref={inner}>{children}</div>
    </motion.div>
  );
}
