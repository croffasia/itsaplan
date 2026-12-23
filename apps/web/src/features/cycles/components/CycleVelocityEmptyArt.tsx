import { Fragment } from 'react';
import { CircleCheck } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

const BASE = 62;

// The heights of the planned and the done bar of each cycle.
const CYCLES = [
  { cx: 36, planned: 30, done: 18 },
  { cx: 76, planned: 36, done: 24 },
  { cx: 116, planned: 33, done: 28 },
  { cx: 156, planned: 44, done: 40 },
];

const bar = (x: number, height: number) =>
  `M${x} ${BASE}V${BASE - height + 3}a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3V${BASE}Z`;

// The velocity chart of finished cycles: planned next to done. The latest cycle stands out.
export default function CycleVelocityEmptyArt() {
  return (
    <>
      {CYCLES.map(({ cx, planned, done }, i) => {
        const latest = i === CYCLES.length - 1;
        return (
          <Fragment key={cx}>
            <path className="fill-muted-foreground/20" d={bar(cx - 11, planned)} />
            <path
              className={latest ? 'fill-primary' : 'fill-muted-foreground/50'}
              d={bar(cx + 1, done)}
            />
            <EmptyArtIcon
              icon={CircleCheck}
              cx={cx}
              cy={75}
              size={11}
              className={latest ? undefined : 'text-muted-foreground/70'}
            />
          </Fragment>
        );
      })}
      <path className="stroke-border" d={`M16 ${BASE}.5H176`} />
    </>
  );
}
