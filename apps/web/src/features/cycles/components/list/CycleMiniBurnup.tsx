import type { Cycle, CycleReport } from '@/lib/api/endpoints/cycles';
import { cycleBurnupPoints, type CycleBurnupPoint } from '@/utils/cyclePace';

const W = 240;
const H = 60;

// A small burnup of a running cycle: its scope, what is done, and the pace line, with no
// axes. The figures beside it carry the numbers.
export default function CycleMiniBurnup({ cycle, report }: { cycle: Cycle; report: CycleReport }) {
  const points = cycleBurnupPoints(cycle, report);
  if (points.length < 2) return null;
  const max = Math.max(
    1,
    ...points.map((p) => Math.max(p.scope ?? p.scopeAhead ?? 0, p.pace ?? 0)),
  );
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (value: number) => H - 2 - (value / max) * (H - 4);
  const line = (pick: (p: CycleBurnupPoint) => number | undefined) =>
    points
      .flatMap((p, i) => {
        const value = pick(p);
        return value == null ? [] : [`${x(i)},${y(value)}`];
      })
      .join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-15 w-60 shrink-0" aria-hidden>
      <polyline
        points={line((p) => p.pace)}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeDasharray="3 3"
        className="text-muted-foreground/50"
      />
      <polyline
        points={line((p) => p.scope ?? p.scopeAhead)}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        className="text-muted-foreground"
      />
      <polyline
        points={line((p) => p.completed)}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        className="text-foreground"
      />
    </svg>
  );
}
