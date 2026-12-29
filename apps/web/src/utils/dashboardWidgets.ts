// Widget layout types for saved dashboards. The dashboard's `layout` is an
// ordered list of widget instances, stored as a jsonb blob (like a saved view's
// filters/display). The server requires an array and keeps the entries opaque,
// except that a project copy and template sharing renumber the widgets and remap
// the references in their config (projects/references.ts in the api). These types
// live in the shared layer because lib/api/endpoints/dashboards.ts types
// Dashboard.layout with them and the dashboards feature consumes them.

import { EMPTY_FILTER_SET, type FilterSet } from '@/utils/filters';
import { uuid } from '@/utils/uuid';

// A stored widget names its type with a string: the core's types, or one a build adds through
// useDashboardWidgets in `@/cloud`. A layout can hold a type this build does not have.
export type WidgetType = string;

export type CoreWidgetType =
  | 'stat'
  | 'recent_issues'
  | 'activity_feed'
  | 'pulse'
  | 'throughput'
  | 'burnup'
  | 'breakdown'
  | 'agent_runs'
  | 'agent_health'
  | 'webhook_health'
  | 'agent_workload'
  | 'velocity'
  | 'cycle_people'
  | 'cycle_time'
  | 'active_cycle'
  | 'team_velocity'
  | 'people_load'
  | 'initiatives'
  | 'initiative'
  | 'text';

export type BreakdownBy = 'status' | 'priority' | 'type' | 'assignee' | 'delegate';

// The dashboard grid: a react-grid-layout board. Each widget has a position
// (`x`, `y`) and a size (`w` columns, `h` rows of ROW_UNIT px). In edit mode
// widgets are dragged by the header handle and resized from the corner.
export const GRID_COLS = 12;
export const ROW_UNIT = 40; // px per grid row
export const COL_GAP = 24; // px between columns
export const ROW_GAP = 16; // px between rows
export const MIN_W = 2;
export const MIN_H = 2;

// Below this container width a half-width widget is too narrow to read anything
// in, so the grid drops to STACK_COLS columns (see stackLayout).
export const STACK_WIDTH = 640;
export const STACK_COLS = 2;

// Per-type config. All fields optional — a widget renders with catalog defaults
// when its config is missing (an older layout, or a freshly added widget).
export interface WidgetConfig {
  // recent_issues
  sort?: 'created' | 'updated';
  // the list widgets and breakdown — how many rows or groups to show
  limit?: number;
  // recent_issues, stat and activity_feed — the full board filter set (status/assignee/…)
  filters?: FilterSet;
  // activity_feed actor filter
  actorUserId?: string | null;
  typeId?: number | null;
  // activity_feed
  action?: string | null;
  // pulse — the heatmap bucket unit; the window auto-fits the widget width
  pulseScope?: 'project' | 'me';
  granularity?: 'hour' | 'day' | 'week';
  // throughput
  weeks?: number;
  // breakdown
  by?: BreakdownBy;
  // agent_runs — the run status filter (null = all)
  runStatus?: 'pending' | 'success' | 'failed' | null;
  // agent_health, webhook_health and burnup — the window in days
  days?: number;
  // burnup — one initiative, or null for the whole project
  initiativeId?: number | null;
  // burnup — how many recent weeks the closing rate is taken from
  forecastWeeks?: number;
  // burnup — a single projection line, or a range of about ±40% around it
  forecast?: 'line' | 'range';
  // burnup and breakdown — the cycle active now in place of the whole project
  currentCycle?: boolean;
  // Home dashboards — the project whose cycles a cycle widget shows
  projectId?: number;
  // people_load — the issues on the running cycles, or every open issue
  loadSource?: 'cycle' | 'open';
  // people_load and team_velocity — what is counted
  measure?: 'issues' | 'points' | 'minutes';
  // text — markdown
  text?: string;
}

export interface WidgetInstance {
  id: string;
  type: WidgetType;
  x: number; // column position, 0-indexed
  y: number; // row position, 0-indexed
  w: number; // column span, 1..GRID_COLS
  h: number; // row span, in ROW_UNIT rows
  // The widget's height follows its content, which then never scrolls inside it, and `h` is
  // the rows it took when last saved, held while its data loads. Left out, `h` is fixed.
  autoHeight?: boolean;
  title?: string;
  config?: WidgetConfig;
}

export type DashboardLayout = WidgetInstance[];

// `minH` is the smallest row span that still fits the widget's content, so it can't be resized
// down until the content is hidden behind a scrollbar.
export interface WidgetDefaults {
  w: number;
  h: number;
  minH: number;
  config: WidgetConfig;
}

// Default size and config per core widget type, applied when a widget is added and as
// the fallback when a persisted widget omits a value. Position (x/y) is assigned on add.
export const WIDGET_DEFAULTS: Record<CoreWidgetType, WidgetDefaults> = {
  stat: { w: 3, h: 3, minH: 2, config: {} },
  recent_issues: { w: 6, h: 7, minH: 3, config: { sort: 'created', limit: 10 } },
  activity_feed: { w: 6, h: 7, minH: 3, config: { limit: 20 } },
  pulse: { w: 12, h: 5, minH: 5, config: { granularity: 'day' } },
  throughput: { w: 6, h: 6, minH: 5, config: { weeks: 12 } },
  burnup: {
    w: 6,
    h: 6,
    minH: 5,
    config: { days: 90, initiativeId: null, forecastWeeks: 4, forecast: 'range' },
  },
  breakdown: { w: 6, h: 6, minH: 5, config: { by: 'status' } },
  agent_runs: { w: 6, h: 7, minH: 3, config: { limit: 20 } },
  agent_health: { w: 3, h: 3, minH: 3, config: { days: 30 } },
  webhook_health: { w: 3, h: 3, minH: 3, config: { days: 30 } },
  agent_workload: { w: 6, h: 6, minH: 3, config: {} },
  velocity: { w: 6, h: 7, minH: 7, config: {} },
  cycle_people: { w: 6, h: 8, minH: 3, config: {} },
  cycle_time: { w: 6, h: 7, minH: 3, config: {} },
  active_cycle: { w: 6, h: 8, minH: 4, config: {} },
  team_velocity: { w: 6, h: 6, minH: 3, config: { measure: 'issues' } },
  people_load: { w: 6, h: 7, minH: 3, config: { loadSource: 'cycle', measure: 'issues' } },
  initiatives: { w: 6, h: 7, minH: 3, config: { limit: 10 } },
  initiative: { w: 6, h: 7, minH: 5, config: { initiativeId: null } },
  text: { w: 4, h: 4, minH: 2, config: { text: '' } },
};

// `widget` at the top start corner of `layout`, every other widget moved down by its height so
// none overlaps it. The grid's compaction then moves back up those it does not sit above.
export function addOnTop(layout: DashboardLayout, widget: WidgetInstance): DashboardLayout {
  return [{ ...widget, x: 0, y: 0 }, ...layout.map((w) => ({ ...w, y: w.y + widget.h }))];
}

// `widget` right under `above`, in its columns. Saved rows may overlap, as where a widget grew
// to fit its content, and the grid's compaction places widgets in the order of their rows: so
// every widget whose row comes after `above`'s moves down by the height of `widget`, which then
// comes before all of them.
export function addBelow(
  layout: DashboardLayout,
  above: WidgetInstance,
  widget: WidgetInstance,
): DashboardLayout {
  return layout.flatMap((w) => {
    const moved = w.y > above.y ? { ...w, y: w.y + widget.h } : w;
    return w.id === above.id ? [moved, { ...widget, x: above.x, y: above.y + above.h }] : [moved];
  });
}

// A fresh widget instance with a unique id and its kind's default size/config, its height
// following its content. Placed at the origin; the editor drops it where it is put.
export function createWidget(type: WidgetType, d: WidgetDefaults): WidgetInstance {
  return {
    id: uuid(),
    type,
    x: 0,
    y: 0,
    w: d.w,
    h: d.h,
    autoHeight: true,
    config: { ...d.config },
  };
}

// The rows a widget `px` tall takes: a span of `h` rows is h * ROW_UNIT plus the gaps between
// them.
export function rowsFor(px: number): number {
  return Math.max(MIN_H, Math.ceil((px + ROW_GAP) / (ROW_UNIT + ROW_GAP)));
}

// Legacy layouts stored a `size` of 'full' | 'half' | 'quarter' instead of `w`.
const LEGACY_SIZE_W: Record<string, number> = { full: 12, half: 6, quarter: 3 };

// A stored config is part of the same opaque blob, so its filter set can hold
// anything. A `conditions` that is not a list is read as no filter, which is what
// every filter reader (isActiveFilterSet, applyFilters) expects.
function normalizeConfig(config: WidgetConfig | undefined): WidgetConfig | undefined {
  if (!config || typeof config !== 'object') return undefined;
  if (config.filters === undefined) return config;
  const conditions = config.filters?.conditions;
  return Array.isArray(conditions) ? config : { ...config, filters: EMPTY_FILTER_SET };
}

// Normalizes a persisted widget's size/type. Handles older layouts that carry a
// `size` string or a missing width/height. Position is filled by normalizeLayout.
export function normalizeWidget(w: WidgetInstance): WidgetInstance {
  const legacy = (w as { size?: string }).size;
  const def = WIDGET_DEFAULTS[w.type as CoreWidgetType] ?? WIDGET_DEFAULTS.stat;
  const width = Number.isFinite(w.w) ? w.w : legacy ? (LEGACY_SIZE_W[legacy] ?? def.w) : def.w;
  const height = Number.isFinite(w.h) ? w.h : def.h;
  return {
    id: w.id,
    type: w.type,
    title: w.title,
    config: normalizeConfig(w.config),
    x: Number.isFinite(w.x) ? w.x : 0,
    y: Number.isFinite(w.y) ? w.y : 0,
    w: Math.min(GRID_COLS, Math.max(MIN_W, Math.round(width))),
    h: Math.max(MIN_H, Math.round(height)),
    ...(w.autoHeight === true ? { autoHeight: true } : {}),
  };
}

// A widget the grid can key on. The server stores the layout verbatim, so an API
// client can leave anything in it; entries without an id are dropped.
function isWidget(w: unknown): w is WidgetInstance {
  return typeof w === 'object' && w !== null && typeof (w as WidgetInstance).id === 'string';
}

// Normalizes every widget and, for older layouts without positions, packs them
// left-to-right (wrapping at GRID_COLS) in list order so react-grid-layout has
// valid coordinates. New layouts already carry x/y and pass through unchanged.
// The argument is `unknown` because it comes from the opaque jsonb blob: a layout
// that is not a list of widgets is read as an empty dashboard.
export function normalizeLayout(layout: unknown): DashboardLayout {
  const stored = Array.isArray(layout) ? layout.filter(isWidget) : [];
  const needsPack = stored.some((it) => !Number.isFinite(it.x) || !Number.isFinite(it.y));
  const items = stored.map(normalizeWidget);
  if (!needsPack) return items;
  let x = 0;
  let y = 0;
  let rowH = 0;
  return items.map((it) => {
    if (x + it.w > GRID_COLS) {
      x = 0;
      y += rowH;
      rowH = 0;
    }
    const placed = { ...it, x, y };
    x += it.w;
    rowH = Math.max(rowH, it.h);
    return placed;
  });
}

// The saved layout laid out for a narrow screen: widgets keep their reading order
// (top row first, then left to right), a tile that took a quarter of the desktop
// width or less takes one column, and everything wider takes the full width.
// Derived on render — what is stored stays the desktop layout.
export function stackLayout(layout: DashboardLayout): DashboardLayout {
  const ordered = [...layout].sort((a, b) => a.y - b.y || a.x - b.x);
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  return ordered.map((widget) => {
    const w = widget.w <= GRID_COLS / 4 ? 1 : STACK_COLS;
    if (x + w > STACK_COLS) {
      x = 0;
      y += rowHeight;
      rowHeight = 0;
    }
    const placed = { ...widget, x, y, w };
    x += w;
    rowHeight = Math.max(rowHeight, widget.h);
    return placed;
  });
}

// Preset filters for the default metric tiles, expressed with the same board
// filter set the widget configures. "Open" is any non-terminal state; the rest
// pin a single state or the unassigned bucket.
const OPEN_FILTER: FilterSet = {
  conditions: [
    { id: 'c1', field: 'statusType', op: 'is_not', values: ['completed', 'canceled', 'closed'] },
  ],
};
const IN_PROGRESS_FILTER: FilterSet = {
  conditions: [{ id: 'c1', field: 'statusType', op: 'is', values: ['started'] }],
};
const BACKLOG_FILTER: FilterSet = {
  conditions: [{ id: 'c1', field: 'statusType', op: 'is', values: ['backlog'] }],
};
const UNASSIGNED_FILTER: FilterSet = {
  conditions: [{ id: 'c1', field: 'assignee', op: 'is', values: [null] }],
};

// The built-in layout shown when a project has no saved dashboards. Saving it
// persists it as the project's first real dashboard, so the tile names are taken
// in the reader's language (messages under `dashboards.defaultWidgets`). The top
// row is small metric tiles (each a filtered count), then the charts, pulse, and
// the two lists.
export type DefaultStatKey = 'open' | 'inProgress' | 'backlog' | 'unassigned';

export function defaultDashboardLayout(
  statTitle: (key: DefaultStatKey) => string,
): DashboardLayout {
  return [
    {
      id: 'default-open',
      type: 'stat',
      x: 0,
      y: 0,
      w: 3,
      h: 3,
      title: statTitle('open'),
      config: { filters: OPEN_FILTER },
    },
    {
      id: 'default-progress',
      type: 'stat',
      x: 3,
      y: 0,
      w: 3,
      h: 3,
      title: statTitle('inProgress'),
      config: { filters: IN_PROGRESS_FILTER },
    },
    {
      id: 'default-backlog',
      type: 'stat',
      x: 6,
      y: 0,
      w: 3,
      h: 3,
      title: statTitle('backlog'),
      config: { filters: BACKLOG_FILTER },
    },
    {
      id: 'default-unassigned',
      type: 'stat',
      x: 9,
      y: 0,
      w: 3,
      h: 3,
      title: statTitle('unassigned'),
      config: { filters: UNASSIGNED_FILTER },
    },
    { id: 'default-throughput', type: 'throughput', x: 0, y: 3, w: 6, h: 6, config: { weeks: 12 } },
    {
      id: 'default-breakdown',
      type: 'breakdown',
      x: 6,
      y: 3,
      w: 6,
      h: 6,
      config: { by: 'status' },
    },
    { id: 'default-pulse', type: 'pulse', x: 0, y: 9, w: 12, h: 5, config: { granularity: 'day' } },
    {
      id: 'default-recent',
      type: 'recent_issues',
      x: 0,
      y: 14,
      w: 6,
      h: 7,
      config: { sort: 'created', limit: 10 },
    },
    { id: 'default-activity', type: 'activity_feed', x: 6, y: 14, w: 6, h: 7, config: {} },
  ];
}
