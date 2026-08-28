'use client';

import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

/**
 * Layered scroll depth.
 *
 * Wraps a layer and moves it against the page as it scrolls. Several layers at
 * different speeds is what makes a flat composition read as having distance in
 * it — the far layer lags, the near layer leads, and the eye reads the gap
 * between them as depth.
 *
 * Driven by Motion's scroll progress, which reads scroll once per frame and
 * writes a transform. No per-element scroll listener, no layout reads during
 * the scroll, and nothing animated but `transform`.
 *
 * On phones the travel is cut hard. A small viewport means a layer has very
 * little room to move before it collides with the content in front of it, and
 * parallax on a touch screen mostly reads as the page failing to keep up.
 */
export function Parallax({
  children,
  /** Travel in pixels across the whole section, positive moves down. */
  distance = 60,
  className,
  style,
}: {
  children: ReactNode;
  distance?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion() ?? false;
  const [narrow, setNarrow] = useState(true);

  useEffect(() => {
    const query = window.matchMedia('(min-width: 768px)');
    const sync = () => setNarrow(!query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });

  const travel = reduced ? 0 : narrow ? distance * 0.3 : distance;
  const y = useTransform(scrollYProgress, [0, 1], [-travel, travel]);

  return (
    <motion.div ref={ref} className={className} style={{ ...style, y }}>
      {children}
    </motion.div>
  );
}
