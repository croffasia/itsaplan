import {
  INITIATIVE_GROUPINGS,
  INITIATIVE_SORTS,
  type InitiativeGrouping,
  type InitiativeSort,
} from '@/lib/api/endpoints/initiatives';
import { TIMELINE_SCALES, type TimelineScale } from '@/utils/viewSettings';

export const INITIATIVE_COLUMNS = [
  'team',
  'priority',
  'owner',
  'dates',
  'progress',
  'health',
  'labels',
] as const;

export type InitiativeColumn = (typeof INITIATIVE_COLUMNS)[number];

export const INITIATIVE_TIMELINE_FIELDS = ['team', 'priority', 'owner', 'health'] as const;

export type InitiativeTimelineField = (typeof INITIATIVE_TIMELINE_FIELDS)[number];

// How a list of initiatives shows them: its groups and their order, the columns of the
// table, what a timeline row shows beside its bar, and the timeline's zoom.
export interface InitiativesDisplay {
  grouping: InitiativeGrouping;
  sort: { field: InitiativeSort; dir: 'asc' | 'desc' };
  emptyGroups: boolean;
  // Each group is a block of its own, apart from the others.
  separate: boolean;
  // The groups folded to their header, each with the grouping it belongs to.
  collapsed: string[];
  columns: InitiativeColumn[];
  timelineFields: InitiativeTimelineField[];
  scale: TimelineScale;
}

export const DEFAULT_INITIATIVES_DISPLAY: InitiativesDisplay = {
  grouping: 'status',
  sort: { field: 'createdAt', dir: 'asc' },
  emptyGroups: false,
  separate: false,
  collapsed: [],
  columns: ['team', 'priority', 'owner', 'dates', 'progress', 'health'],
  timelineFields: ['team', 'health'],
  scale: 'month',
};

// A label group's key lists the ids of every label with its name, and changes as initiatives
// gain or lose one of them, so a group is remembered by each id apart.
const groupMarks = (grouping: InitiativeGrouping, key: string) =>
  key.split(',').map((id) => `${grouping}:${id}`);

export const isGroupCollapsed = ({ grouping, collapsed }: InitiativesDisplay, key: string) =>
  groupMarks(grouping, key).some((mark) => collapsed.includes(mark));

export function toggleGroup(display: InitiativesDisplay, key: string): string[] {
  const marks = groupMarks(display.grouping, key);
  return isGroupCollapsed(display, key)
    ? display.collapsed.filter((mark) => !marks.includes(mark))
    : [...display.collapsed, ...marks];
}

// The last display the user chose is remembered per project, or per workspace under Home,
// in this browser.
const storageKey = (place: string) => `initiatives-display:${place}`;

const oneOf = <T extends string>(values: readonly T[], value: unknown, fallback: T): T =>
  values.includes(value as T) ? (value as T) : fallback;

const someOf = <T extends string>(values: readonly T[], value: unknown, fallback: T[]): T[] =>
  Array.isArray(value) ? values.filter((v) => value.includes(v)) : fallback;

// Displays stored by an earlier version name the lead team 'project'.
function led(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(led);
  return value === 'project' ? 'team' : value;
}

// A stored value this version does not know falls back to the default, field by field.
export function readInitiativesDisplay(place: string): InitiativesDisplay {
  const fallback = DEFAULT_INITIATIVES_DISPLAY;
  let stored: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(place)) ?? '{}');
    if (parsed && typeof parsed === 'object') stored = parsed as Record<string, unknown>;
  } catch {
    // The defaults, when browser storage is unavailable or holds something else.
  }
  const sort = (stored.sort ?? {}) as Record<string, unknown>;
  return {
    grouping: oneOf(INITIATIVE_GROUPINGS, led(stored.grouping), fallback.grouping),
    sort: {
      field: oneOf(INITIATIVE_SORTS, sort.field, fallback.sort.field),
      dir: sort.dir === 'desc' ? 'desc' : 'asc',
    },
    emptyGroups:
      typeof stored.emptyGroups === 'boolean' ? stored.emptyGroups : fallback.emptyGroups,
    separate: typeof stored.separate === 'boolean' ? stored.separate : fallback.separate,
    collapsed: Array.isArray(stored.collapsed)
      ? stored.collapsed.filter((mark) => typeof mark === 'string')
      : fallback.collapsed,
    columns: someOf(INITIATIVE_COLUMNS, led(stored.columns), fallback.columns),
    timelineFields: someOf(
      INITIATIVE_TIMELINE_FIELDS,
      led(stored.timelineFields),
      fallback.timelineFields,
    ),
    scale: oneOf(TIMELINE_SCALES, stored.scale, fallback.scale),
  };
}

export function rememberInitiativesDisplay(place: string, display: InitiativesDisplay) {
  try {
    localStorage.setItem(storageKey(place), JSON.stringify(display));
  } catch {
    // The list still changes for this session.
  }
}
