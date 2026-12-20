const PRIORITY_BARS: Record<string, number> = { low: 1, medium: 2, high: 3 };

// Linear-style priority glyph: three bars of rising height, filled up to the
// level. Urgent is a filled square with an exclamation mark instead of bars.
export function PriorityIcon({ priority, className }: { priority: string; className?: string }) {
  const common = {
    width: 14,
    height: 14,
    viewBox: '0 0 14 14',
    className,
    'aria-hidden': true,
  } as const;
  if (priority === 'urgent') {
    return (
      <svg {...common}>
        <rect x="1" y="1" width="12" height="12" rx="2.5" fill="var(--priority-urgent)" />
        <rect x="6.2" y="3.2" width="1.6" height="4.6" rx="0.8" fill="var(--card)" />
        <rect x="6.2" y="9" width="1.6" height="1.8" rx="0.8" fill="var(--card)" />
      </svg>
    );
  }
  const level = PRIORITY_BARS[priority] ?? 0;
  const bars = [
    { x: 1.5, y: 8.5, h: 3.5 },
    { x: 5.75, y: 5.5, h: 6.5 },
    { x: 10, y: 2.5, h: 9.5 },
  ];
  return (
    <svg {...common}>
      {bars.map((b, i) => (
        <rect
          key={i}
          x={b.x}
          y={b.y}
          width="2.5"
          height={b.h}
          rx="1"
          fill={i < level ? `var(--priority-${priority})` : 'var(--subtle-foreground)'}
          opacity={i < level ? 1 : 0.35}
        />
      ))}
    </svg>
  );
}
