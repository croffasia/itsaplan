import { cn } from '@/lib/utils';

// A share from 0 to 100 as a ring filled clockwise from the top. Used wherever a cycle
// shows how much of it is done.
export default function ProgressRing({
  percent,
  size = 14,
  className,
}: {
  percent: number;
  size?: number;
  className?: string;
}) {
  const stroke = size >= 24 ? 3 : 2;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden
      className={cn('shrink-0 -rotate-90 rtl:scale-y-[-1]', className)}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        strokeWidth={stroke}
        className="stroke-muted"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - Math.min(100, Math.max(0, percent)) / 100)}
        className="stroke-primary"
      />
    </svg>
  );
}
