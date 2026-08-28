/**
 * The "24" as architecture.
 *
 * The brand name already contains a number, so it becomes the structural
 * graphic instead of a stock pattern: outlined, oversized, cropped by its
 * container. Stroke only, so it reads as texture behind content rather than
 * competing with it.
 *
 * Purely decorative — hidden from assistive tech and inert to pointers.
 */
export function Numeral({
  children = '24',
  className,
  style,
}: {
  children?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={className}
      style={{
        position: 'absolute',
        pointerEvents: 'none',
        userSelect: 'none',
        fontFamily: 'var(--font-display)',
        lineHeight: 0.75,
        letterSpacing: '-0.05em',
        color: 'transparent',
        WebkitTextStroke: '1px rgb(244 241 234 / 0.07)',
        ...style,
      }}
    >
      {children}
    </span>
  );
}
