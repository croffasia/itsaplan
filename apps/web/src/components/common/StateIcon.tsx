import type { StateType } from '@/lib/api/endpoints/columns';

// Linear-style status icon, colored by the column color. One glyph per state
// type: backlog is a dashed ring, unstarted an empty ring, started a ring with
// a filled sector, completed a filled check, canceled a filled cross.
export default function StateIcon({
  stateType,
  color,
  className,
}: {
  stateType: StateType;
  color: string;
  className?: string;
}) {
  const common = {
    width: 14,
    height: 14,
    viewBox: '0 0 14 14',
    className,
    'aria-hidden': true,
  } as const;
  switch (stateType) {
    case 'backlog':
      return (
        <svg {...common}>
          <circle
            cx="7"
            cy="7"
            r="5.5"
            fill="none"
            stroke={color}
            strokeWidth="1.5"
            strokeDasharray="1.6 1.8"
          />
        </svg>
      );
    case 'unstarted':
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="5.5" fill="none" stroke={color} strokeWidth="1.5" />
        </svg>
      );
    case 'started':
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="5.5" fill="none" stroke={color} strokeWidth="1.5" />
          <path d="M7 7 L7 2.5 A4.5 4.5 0 0 1 11.5 7 Z" fill={color} />
          <circle cx="7" cy="7" r="4.5" fill="none" stroke={color} strokeWidth="1" />
        </svg>
      );
    case 'completed':
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="6" fill={color} />
          <path
            d="M4.3 7.1 L6.2 9 L9.7 5"
            fill="none"
            stroke="var(--card)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'canceled':
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="6" fill={color} />
          <path
            d="M5 5 L9 9 M9 5 L5 9"
            fill="none"
            stroke="var(--card)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );
    default:
      return null;
  }
}
