import type { ReactNode } from 'react';
import type { CoreWidgetType } from '@/utils/dashboardWidgets';
import { CHART_PALETTE } from '@/utils/chartSpec';

const [INDIGO, GREEN, AMBER, PINK] = CHART_PALETTE;
const MUTED = 'fill-muted-foreground/35';
const TEXT = 'fill-foreground/70';

// Text rows are drawn as bars: at this size real text could not be read.
function bar(x: number, y: number, w: number, className = MUTED) {
  return <rect x={x} y={y} width={w} height={3} rx={1.5} className={className} />;
}

// Three list rows, each led by its own marker.
function rows(marker: (y: number, i: number) => ReactNode, widths: number[], trail?: number) {
  return [10, 20, 30].map((y, i) => (
    <g key={y}>
      {marker(y, i)}
      {bar(16, y - 1.5, widths[i], TEXT)}
      {trail != null && bar(84 - trail, y - 1.5, trail)}
    </g>
  ));
}

// A heatmap of 14 weeks by 5 days, its levels spread by a fixed pattern.
const PULSE = Array.from({ length: 70 }, (_, i) => {
  const col = Math.floor(i / 5);
  const row = i % 5;
  return { col, row, level: (col * 7 + row * 13 + ((col * row) % 5)) % 9 };
});

const DONUT = [
  { color: INDIGO, share: 0.3 },
  { color: GREEN, share: 0.4 },
  { color: AMBER, share: 0.18 },
  { color: PINK, share: 0.12 },
];
const RING = 2 * Math.PI * 12;

const THROUGHPUT = [14, 10, 10, 12, 20, 14, 12, 14, 16, 12, 12, 18, 22, 16, 14, 20];

// Planned and done per cycle.
const VELOCITY = [
  [22, 18],
  [26, 20],
  [20, 19],
  [28, 22],
];

// The bar heights of a row, one per cycle, each row shifted by one.
const CYCLE_BARS = [4, 6, 5, 7, 6];

// The two parts of each week's stacked bar.
const TIME_LOGGED = [
  [14, 6],
  [20, 4],
  [10, 8],
  [24, 3],
  [18, 6],
  [8, 5],
];

const TIME_IN_COLUMNS = [
  { x: 8, w: 30, color: INDIGO },
  { x: 40, w: 18, color: AMBER },
  { x: 60, w: 28, color: PINK },
];

// The kinds the core lists locked, which another edition has. Their drawings are here, so
// that edition shows the same ones.
export type LockedWidgetType =
  | 'report_figures'
  | 'report_compare'
  | 'report_flow'
  | 'report_cycle_time'
  | 'report_stuck'
  | 'report_time'
  | 'report_table'
  | 'report_forecast'
  | 'roadmap';

// A small drawing of what each kind of widget shows, for the add panel. It is not the widget
// itself: that one needs data, and the panel shows the kind of view.
export const WIDGET_PREVIEWS: Record<CoreWidgetType | LockedWidgetType, ReactNode> = {
  stat: (
    <>
      {bar(8, 7, 28)}
      <text x={8} y={33} fontSize={20} className="fill-foreground font-semibold">
        24
      </text>
    </>
  ),
  breakdown: (
    <>
      <g transform="rotate(-90 20 20)">
        {DONUT.map((d, i) => {
          const offset = DONUT.slice(0, i).reduce((sum, s) => sum + s.share, 0);
          return (
            <circle
              key={d.color}
              cx={20}
              cy={20}
              r={12}
              fill="none"
              stroke={d.color}
              strokeWidth={6}
              strokeDasharray={`${d.share * RING} ${RING}`}
              strokeDashoffset={-offset * RING}
            />
          );
        })}
      </g>
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <circle cx={44} cy={11 + i * 9} r={2} fill={DONUT[i].color} />
          {bar(50, 9.5 + i * 9, 30 - i * 6)}
        </g>
      ))}
    </>
  ),
  throughput: THROUGHPUT.map((h, i) => (
    <rect
      key={i}
      x={7 + Math.floor(i / 2) * 11 + (i % 2) * 5}
      y={36 - h}
      width={4}
      height={h}
      rx={1}
      fill={i % 2 ? GREEN : INDIGO}
    />
  )),
  burnup: (
    <g fill="none" strokeLinecap="round">
      <path d="M70 4v32" className="stroke-muted-foreground/50" strokeDasharray="2 2" />
      <path d="M4 14h26l14-3 26-1" className="stroke-muted-foreground" strokeWidth={1.5} />
      <path d="M4 34l16-4 16-5 16-4 18-3" stroke={GREEN} strokeWidth={2} />
      <path d="M70 18l20-8" stroke={GREEN} strokeWidth={1.5} strokeDasharray="3 2" />
    </g>
  ),
  pulse: PULSE.map(({ col, row, level }) => (
    <rect
      key={`${col}-${row}`}
      x={10 + col * 5.5}
      y={7 + row * 5.5}
      width={4}
      height={4}
      rx={1}
      fill={level < 4 ? undefined : GREEN}
      fillOpacity={level < 4 ? undefined : (level - 3) / 5}
      className={level < 4 ? MUTED : undefined}
    />
  )),
  recent_issues: rows(
    (y) => <circle cx={9} cy={y} r={2.5} fill="none" strokeWidth={1.5} stroke={AMBER} />,
    [52, 44, 58],
  ),
  activity_feed: rows(
    (y, i) => <circle cx={9} cy={y} r={3.5} fill={[INDIGO, PINK, GREEN][i]} />,
    [42, 34, 48],
    8,
  ),
  // A success, a failed and a queued run.
  agent_runs: rows(
    (y, i) => (
      <circle
        cx={9}
        cy={y}
        r={2.5}
        fill={[GREEN, undefined, AMBER][i]}
        className={i === 1 ? 'fill-destructive' : undefined}
      />
    ),
    [24, 30, 20],
    16,
  ),
  agent_health: (
    <>
      <text x={8} y={24} fontSize={16} className="fill-foreground font-semibold">
        94%
      </text>
      <rect x={8} y={31} width={74} height={3} rx={1.5} fill={GREEN} />
      <rect x={82} y={31} width={6} height={3} rx={1.5} className="fill-destructive" />
    </>
  ),
  webhook_health: (
    <>
      <text x={8} y={24} fontSize={16} className="fill-foreground font-semibold">
        1.2k
      </text>
      <path d="M11 29l3 5h-6z" className="fill-warning" />
      {bar(18, 30.5, 40)}
    </>
  ),
  agent_workload: [10, 20, 30].map((y, i) => (
    <g key={y}>
      {bar(8, y - 1.5, [30, 22, 26][i], TEXT)}
      {bar(60, y - 1.5, 6)}
      {bar(74, y - 1.5, 14)}
    </g>
  )),
  velocity: (
    <>
      {VELOCITY.map(([planned, done], i) => (
        <g key={i}>
          <rect
            x={10 + i * 20}
            y={36 - planned}
            width={6}
            height={planned}
            rx={1}
            fill={INDIGO}
            fillOpacity={0.35}
          />
          <rect x={17 + i * 20} y={36 - done} width={6} height={done} rx={1} fill={GREEN} />
        </g>
      ))}
      <path d="M6 16h84" className="stroke-muted-foreground" strokeDasharray="3 2" />
    </>
  ),
  cycle_people: [10, 20, 30].map((y, i) => (
    <g key={y}>
      <circle cx={9} cy={y} r={3.5} fill={[INDIGO, PINK, AMBER][i]} />
      {bar(16, y - 1.5, [26, 20, 30][i], TEXT)}
      {bar(52, y - 1.5, 36)}
      <rect x={52} y={y - 1.5} width={[28, 14, 22][i]} height={3} rx={1.5} fill={GREEN} />
    </g>
  )),
  cycle_time: (
    <>
      {TIME_IN_COLUMNS.map((c) => (
        <rect key={c.x} x={c.x} y={7} width={c.w} height={4} rx={1} fill={c.color} />
      ))}
      <rect x={8} y={18} width={80} height={16} rx={2} className="fill-muted-foreground/15" />
      {bar(12, 24.5, 40, TEXT)}
      {bar(70, 24.5, 14)}
    </>
  ),
  active_cycle: (
    <>
      {bar(8, 6, 30, TEXT)}
      {bar(62, 6, 26)}
      <rect x={8} y={14} width={80} height={4} rx={2} className="fill-muted-foreground/20" />
      <rect x={8} y={14} width={34} height={4} rx={2} fill={GREEN} />
      <path d="M52 12v8" className="stroke-foreground/70" strokeWidth={1.5} />
      <g fill="none" strokeLinecap="round">
        <path d="M8 36l80-12" className="stroke-muted-foreground" strokeDasharray="2 2" />
        <path d="M8 26h40l12-1h28" stroke={INDIGO} strokeWidth={1.5} />
        <path d="M8 36l14-2 14-3 14-4" stroke={GREEN} strokeWidth={2} />
      </g>
    </>
  ),
  team_velocity: [10, 20, 30].map((y, i) => (
    <g key={y}>
      {bar(8, y - 1.5, [26, 20, 30][i], TEXT)}
      {[0, 1, 2, 3, 4].map((k) => {
        const h = CYCLE_BARS[(k + i) % CYCLE_BARS.length];
        return (
          <rect key={k} x={50 + k * 8} y={y + 3 - h} width={5} height={h} rx={1} fill={GREEN} />
        );
      })}
    </g>
  )),
  people_load: [10, 20, 30].map((y, i) => (
    <g key={y}>
      <circle cx={9} cy={y} r={3.5} fill={[INDIGO, PINK, AMBER][i]} />
      {bar(16, y - 1.5, [22, 18, 26][i], TEXT)}
      <rect
        x={48}
        y={y - 2}
        width={[30, 40, 18][i]}
        height={4}
        rx={2}
        fill={i === 1 ? AMBER : GREEN}
      />
      <path d={`M80 ${y - 4}v8`} className="stroke-foreground/60" strokeWidth={1.5} />
    </g>
  )),
  initiatives: (
    <>
      <rect x={8} y={6} width={18} height={5} rx={1} className="fill-destructive" />
      <rect x={27} y={6} width={22} height={5} rx={1} className="fill-warning" />
      <rect x={50} y={6} width={38} height={5} rx={1} fill={GREEN} />
      {[20, 30].map((y, i) => (
        <g key={y}>
          {bar(8, y - 1.5, [34, 28][i], TEXT)}
          <rect x={56} y={y - 1.5} width={32} height={3} rx={1.5} className={MUTED} />
          <rect x={56} y={y - 1.5} width={[10, 20][i]} height={3} rx={1.5} fill={GREEN} />
        </g>
      ))}
    </>
  ),
  initiative: (
    <>
      {bar(8, 6, 40, TEXT)}
      <circle cx={84} cy={7.5} r={3} className="fill-warning" />
      <g fill="none" strokeLinecap="round">
        <path d="M8 18h60l20 1" stroke={INDIGO} strokeWidth={1.5} />
        <path d="M8 36l20-4 20-5 20-4" stroke={GREEN} strokeWidth={2} />
        <path d="M68 23l20-5" stroke={GREEN} strokeWidth={1.5} strokeDasharray="3 2" />
        <path d="M80 14v22" className="stroke-muted-foreground/60" strokeDasharray="2 2" />
      </g>
    </>
  ),
  text: (
    <>
      {bar(8, 8, 36, 'fill-foreground/80')}
      {bar(8, 17, 76)}
      {bar(8, 24, 68)}
      {bar(8, 31, 52)}
    </>
  ),
  report_figures: [8, 37, 66].map((x, i) => (
    <g key={x}>
      {bar(x, 8, 18)}
      <text x={x} y={28} fontSize={13} className="fill-foreground font-semibold">
        {['42', '6d', '12'][i]}
      </text>
      <rect x={x} y={33} width={14} height={3} rx={1.5} fill={i === 2 ? PINK : GREEN} />
    </g>
  )),
  report_compare: [10, 20, 30].map((y, i) => (
    <g key={y}>
      {bar(8, y - 1.5, [24, 18, 28][i], TEXT)}
      <rect x={44} y={y - 2} width={[20, 30, 12][i]} height={4} rx={1} fill={INDIGO} />
      <rect x={70} y={y - 2} width={[14, 8, 18][i]} height={4} rx={1} fill={GREEN} />
    </g>
  )),
  report_flow: (
    <>
      <path d="M4 36V30l20-2 20-3 20-2 24-2v15z" fill={GREEN} fillOpacity={0.8} />
      <path d="M4 30l20-2 20-3 20-2 24-2V16l-24 3-20 2-20 3-20 2z" fill={AMBER} fillOpacity={0.8} />
      <path d="M4 26l20-2 20-3 20-2 24-3V8l-24 4-20 3-20 3-20 2z" fill={INDIGO} fillOpacity={0.8} />
    </>
  ),
  report_cycle_time: (
    <>
      {[
        [10, 30],
        [18, 26],
        [24, 32],
        [32, 20],
        [40, 28],
        [46, 14],
        [54, 30],
        [62, 24],
        [70, 10],
        [78, 27],
        [86, 22],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r={1.8} fill={INDIGO} />
      ))}
      <path d="M6 16h84" stroke={AMBER} strokeDasharray="3 2" />
    </>
  ),
  report_stuck: rows(
    (y, i) => <rect x={6} y={y - 3} width={8} height={6} rx={1.5} fill={[PINK, AMBER, AMBER][i]} />,
    [44, 36, 50],
    12,
  ),
  report_time: TIME_LOGGED.map(([lower, upper], i) => (
    <g key={i}>
      <rect x={10 + i * 14} y={36 - lower} width={9} height={lower} rx={1} fill={INDIGO} />
      <rect x={10 + i * 14} y={36 - lower - upper} width={9} height={upper} rx={1} fill={GREEN} />
    </g>
  )),
  report_table: [0, 1, 2, 3].map((row) => (
    <g key={row}>
      {bar(8, 7 + row * 8, 22, row === 0 ? 'fill-foreground/80' : TEXT)}
      {[0, 1, 2].map((col) => (
        <rect
          key={col}
          x={40 + col * 17}
          y={5.5 + row * 8}
          width={14}
          height={6}
          rx={1}
          fill={row === 0 ? undefined : GREEN}
          fillOpacity={row === 0 ? undefined : ((row * 3 + col * 5) % 7) / 8 + 0.1}
          className={row === 0 ? MUTED : undefined}
        />
      ))}
    </g>
  )),
  report_forecast: (
    <>
      {[3, 6, 11, 16, 20, 17, 12, 7, 4, 2].map((h, i) => (
        <rect
          key={i}
          x={8 + i * 8}
          y={30 - h}
          width={6}
          height={h}
          rx={1}
          fill={INDIGO}
          fillOpacity={i < 6 ? 0.9 : 0.4}
        />
      ))}
      <path d="M54 6v26" stroke={GREEN} strokeWidth={1.5} />
      {bar(8, 34, 80)}
    </>
  ),
  roadmap: [
    { y: 8, x: 8, w: 40, color: INDIGO },
    { y: 17, x: 26, w: 46, color: GREEN },
    { y: 26, x: 50, w: 36, color: AMBER },
  ].map((r) => (
    <g key={r.y}>
      <rect x={r.x} y={r.y} width={r.w} height={6} rx={2} fill={r.color} fillOpacity={0.85} />
      <path d="M44 4v32" className="stroke-foreground/50" strokeDasharray="2 2" />
    </g>
  )),
};
