// Per-view display settings, stored per project. Each project remembers its own
// settings for every view independently. The type is a superset of every view's
// options; each view reads only the fields it uses, and the Display popover
// shows only the controls that apply to the active view. Missing fields fall
// back to per-view defaults, so the store grows new options without a migration.

import type { CustomField } from '@/lib/api/endpoints/customFields';
import { localeWeekStart } from '@/utils/dates';
import type { ProjectFeatureSet } from '@/utils/projectFeatures';
import type { Sort, WorkItemsView } from '@/utils/viewTypes';

// Field the Project columns / Table sections group by. 'none' is a single flat
// list (Table only). Project always groups by something. `subgroup` (below) adds a
// second level: Project swimlanes / Table sub-sections, and may be 'none'.
// A `cf:<id>` key groups by a member custom field, which holds one person or agent
// the way assignee and delegate do. 'project' groups a board, whose issues come from
// several projects.
export type BuiltinGroupField =
  | 'none'
  | 'status'
  | 'statusType'
  | 'assignee'
  | 'delegate'
  | 'source'
  | 'priority'
  | 'type'
  | 'initiative'
  | 'cycle'
  | 'project';
export type GroupField = BuiltinGroupField | CustomFieldKey;

// Issue properties that can be shown on a Project card or as a Table or Timeline
// column.
// 'source' is the mark of where an issue came from, such as a repository host; 'id' the
// issue identifier; 'status' the state; the rest map to issue fields directly.
export type DisplayProperty =
  | 'source'
  | 'id'
  | 'project'
  | 'status'
  | 'priority'
  | 'type'
  | 'assignee'
  | 'delegate'
  | 'initiative'
  | 'cycle'
  | 'labels'
  | 'estimatePoints'
  | 'estimateTime'
  | 'loggedTime'
  | 'startDate'
  | 'dueDate'
  | 'created'
  | 'updated'
  | 'statusAge';

// A custom field shown on a Kanban card or as a Table or Timeline column, keyed as
// `cf:<id>`. Kept distinct from the built-in DisplayProperty union so both can live
// in the same `properties` list. Stale keys (a since-deleted field) are ignored at
// render.
export type CustomFieldKey = `cf:${number}`;
export type PropertyKey = DisplayProperty | CustomFieldKey;

export const isCustomFieldKey = (p: string): p is CustomFieldKey => /^cf:\d+$/.test(p);
export const customFieldKey = (id: number): CustomFieldKey => `cf:${id}`;
export const customFieldId = (key: CustomFieldKey): number => Number(key.slice(3));

// Every display property, in the canonical order they render (left to right on a
// card, and as Table columns after the title). Used to render the property
// toggles and to keep column order stable regardless of toggle order. The name of
// a property is a message under `display.properties`.
export const DISPLAY_PROPERTIES: DisplayProperty[] = [
  'source',
  'id',
  'project',
  'status',
  'priority',
  'type',
  'assignee',
  'delegate',
  'initiative',
  'cycle',
  'labels',
  'estimatePoints',
  'estimateTime',
  'loggedTime',
  'startDate',
  'dueDate',
  'created',
  'updated',
  'statusAge',
];

// The grouping fields and display properties that depend on a project setting
// that can be off: an optional section, an estimate kind, time logging, or the several
// projects of a board.
// Grouping by one while its section is off would render columns for something
// the project does not show, and its property would print a value from there; an
// estimate or logged-time property would offer a field the project does not use.
const SECTION_FIELDS: Partial<
  Record<BuiltinGroupField | DisplayProperty, keyof ProjectFeatureSet>
> = {
  initiative: 'initiatives',
  cycle: 'cycles',
  estimatePoints: 'pointsEstimate',
  estimateTime: 'timeEstimate',
  loggedTime: 'timeLogging',
  project: 'projects',
  statusType: 'projects',
};

// Whether a grouping field or display property applies to a project: the ones behind
// an optional section only while it is on. A custom field key is never section-bound.
export function isFieldEnabled(
  field: GroupField | PropertyKey,
  features: ProjectFeatureSet,
): boolean {
  const section = SECTION_FIELDS[field as BuiltinGroupField];
  return section === undefined || features[section];
}

// The display properties a project offers, without the ones whose section is off.
export function offeredDisplayProperties(features: ProjectFeatureSet): DisplayProperty[] {
  return DISPLAY_PROPERTIES.filter((p) => isFieldEnabled(p, features));
}

// The custom fields the Timeline offers as columns. A text or markdown value does
// not fit a Timeline row.
export const isTimelineField = (field: CustomField): boolean =>
  field.fieldType !== 'text' && field.fieldType !== 'markdown';

// Timeline zoom: how much horizontal space one day gets, which sets whether day
// numbers or only week/month ticks are legible.
export type TimelineScale = 'week' | 'month' | 'quarter';

// Which date drives Calendar placement (and the Timeline is start->due always).
// A `cf:<id>` key places the issues by a date, datetime or datetime range custom
// field; a stale key (a since-deleted field) falls back to the due date.
export type BuiltinDateField = 'dueDate' | 'startDate';
export type DateField = BuiltinDateField | CustomFieldKey;

// date-fns weekStartsOn: 6 Saturday, 0 Sunday, 1 Monday.
export type WeekStart = 6 | 0 | 1;
export const WEEK_STARTS: WeekStart[] = [6, 0, 1];

// How the Calendar lays out its days: a month grid, a column per day, or a column
// per week.
export type CalendarMode = 'month' | 'byDay' | 'byWeek';
export const CALENDAR_MODES: CalendarMode[] = ['month', 'byDay', 'byWeek'];

// Which subtasks a parent lists: every one, only those neither done nor canceled, or
// only those in the parent's own column. The done/total count still counts every one.
export type SubtaskFilter = 'all' | 'open' | 'parentStatus';
export const SUBTASK_FILTERS: SubtaskFilter[] = ['all', 'open', 'parentStatus'];
export const CALENDAR_MAX_DAYS = 7;
export const CALENDAR_MAX_WEEKS = 4;

export interface ViewSettings {
  sort: Sort;
  group: GroupField;
  // Second grouping level: Project swimlanes (rows) / Table and Timeline
  // sub-sections. 'none' disables it. Kept distinct from `group`; the Display
  // panel never offers the primary field here, and normalizeViewSettings forces
  // it back to 'none' if it ever equals `group`.
  subgroup: GroupField;
  // Parent lanes group by ancestry across several levels, only on a Kanban with status columns.
  parentSwimlanes?: boolean;
  showImagePreviews: boolean;
  showEmptyGroups: boolean;
  // Whether the sub-groups stand apart as blocks. It has no effect without a sub-group.
  separateGroups: boolean;
  // The issues' relations: rows under a Kanban card, sub-rows under a Table or
  // Timeline row. Off by default — the relations are an extra load, and most
  // boards do not use them.
  showLinks: boolean;
  // The issues' subtasks, rendered the same way under their parent.
  showSubtasks: boolean;
  // Whether a subtask also gets a card or row of its own next to the other issues.
  // Independent of showSubtasks: with both on it shows in both places, with both
  // off it is only visible inside its parent issue.
  separateSubtasks: boolean;
  // Whether a Kanban card starts with its subtasks folded away, leaving the count
  // and a progress bar. A card unfolds on its own from there; changing this folds
  // or unfolds every card again.
  collapseSubtasks: boolean;
  subtaskFilter: SubtaskFilter;
  properties: PropertyKey[];
  timelineScale: TimelineScale;
  // Initial Timeline group state. Individual group toggles are transient and do
  // not update this saved preference.
  timelineCollapseAll: boolean;
  calendarDateField: DateField;
  calendarMode: CalendarMode;
  // How many days the by-day mode shows, and how many weeks the by-week mode shows.
  calendarDays: number;
  calendarWeeks: number;
  // Whether a week column of the by-week mode splits into a section per day,
  // or lists the week's issues in date order.
  calendarSplitByDay: boolean;
  calendarUnscheduledCollapsed: boolean;
  weekStart: WeekStart;
  // Group keys collapsed into the "Hidden columns" panel on the flat project (see
  // KanbanBoard). Keys are namespaced by grouping field (c<id>/a<id>/p<v>/t<id>/
  // f<fieldId>u<userId>), so a set from one grouping never matches another. Empty
  // for every other layout. Part of the display, so each saved view keeps its own
  // hidden set.
  hiddenGroups: string[];
  // Group keys collapsed to a narrow vertical strip on the flat project. Unlike
  // hiddenGroups the column stays in place (in column order) with its count
  // visible; collapsing only gives its horizontal space back. Namespaced like
  // hiddenGroups, empty for every other layout, and part of the display so each
  // saved view keeps its own collapsed set.
  collapsedGroups: string[];
  // Group key of the column pinned to the start edge of the flat project, or null
  // when none is. Namespaced like hiddenGroups, and null for every other layout.
  pinnedGroup: string | null;
  // Column ids in custom display order; empty falls back to the project's column order.
  statusOrder: number[];
}

const DEFAULT_SORT: Sort = { field: 'manual', dir: 'asc' };

// Options shared by every view; group, subgroup and properties differ per view, the
// week start per language.
const COMMON: Omit<ViewSettings, 'group' | 'subgroup' | 'properties' | 'sort' | 'weekStart'> = {
  showImagePreviews: false,
  showEmptyGroups: true,
  separateGroups: false,
  showLinks: false,
  showSubtasks: true,
  parentSwimlanes: false,
  separateSubtasks: false,
  collapseSubtasks: false,
  subtaskFilter: 'open',
  timelineScale: 'week',
  timelineCollapseAll: false,
  calendarDateField: 'dueDate',
  calendarMode: 'month',
  calendarDays: CALENDAR_MAX_DAYS,
  calendarWeeks: CALENDAR_MAX_WEEKS,
  calendarSplitByDay: true,
  calendarUnscheduledCollapsed: false,
  hiddenGroups: [],
  collapsedGroups: [],
  pinnedGroup: null,
  statusOrder: [],
};

// The properties shown by default per view; the Timeline and Calendar lay issues
// out by date and show none. 'project' shows only on a board: a single project leaves it
// out like a property of a section that is off.
const DEFAULT_PROPERTIES: Record<WorkItemsView, DisplayProperty[]> = {
  kanban: [
    'source',
    'id',
    'project',
    'statusAge',
    'priority',
    'type',
    'dueDate',
    'labels',
    'assignee',
    'created',
    'updated',
  ],
  table: ['project', 'priority', 'labels', 'startDate', 'dueDate', 'assignee'],
  timeline: [],
  calendar: [],
};

// What a board under Home starts with over the layout's defaults. It holds the columns of
// every project in it, and many are empty at any time, so it leaves empty columns out.
export const BOARD_SETTINGS: Partial<ViewSettings> = { showEmptyGroups: false };

export function defaultViewSettings(view: WorkItemsView): ViewSettings {
  const group: GroupField = view === 'calendar' ? 'none' : 'status';
  return {
    ...COMMON,
    weekStart: localeWeekStart(),
    sort: { ...DEFAULT_SORT },
    group,
    subgroup: 'none',
    properties: [...DEFAULT_PROPERTIES[view]],
  };
}

const GROUP_FIELDS: BuiltinGroupField[] = [
  'none',
  'status',
  'statusType',
  'assignee',
  'delegate',
  'source',
  'priority',
  'type',
  'initiative',
  'cycle',
  'project',
];
const DISPLAY_VALUES: string[] = DISPLAY_PROPERTIES;
export const TIMELINE_SCALES: TimelineScale[] = ['week', 'month', 'quarter'];

const isGroupField = (value: unknown): value is GroupField =>
  typeof value === 'string' &&
  (GROUP_FIELDS.includes(value as BuiltinGroupField) || isCustomFieldKey(value));

const isCount = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max;

const isPositiveInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

function normalizeSort(sort: unknown): Sort | null {
  if (sort && typeof sort === 'object') {
    const s = sort as Partial<Sort>;
    if (s.field && (s.dir === 'asc' || s.dir === 'desc')) return { field: s.field, dir: s.dir };
  }
  return null;
}

// localStorage holds a map of project key -> per-view settings, each stored as a
// partial that is merged over the per-view defaults on read.
const STORE_KEY = 'planner_view_settings';
type Store = Record<string, Partial<Record<WorkItemsView, Partial<ViewSettings>>>>;

function readStore(): Store {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
    if (!parsed || typeof parsed !== 'object') return {};
    const store = parsed as Store;
    // Migrate the kanban layout's stored settings from its former key 'board'.
    for (const perView of Object.values(store)) {
      const legacy = perView as Record<string, Partial<ViewSettings> | undefined>;
      if (legacy.board && !legacy.kanban) {
        legacy.kanban = legacy.board;
        delete legacy.board;
      }
    }
    return store;
  } catch {
    return {};
  }
}

function writeStore(store: Store) {
  localStorage.setItem(STORE_KEY, JSON.stringify(store));
}

// Validates a stored partial against the per-view defaults, keeping only
// recognized values. Shared by the localStorage store (getViewSettings) and by
// saved views, whose display blob comes from the DB (see normalizeSavedDisplay).
export function normalizeViewSettings(
  s: Partial<ViewSettings> | null | undefined,
  view: WorkItemsView,
): ViewSettings {
  const d = defaultViewSettings(view);
  if (!s) return d;
  const storedGroup = isGroupField(s.group) ? s.group : d.group;
  // Timeline was previously hard-coded to State while its persisted group was
  // `none`. Normalize that legacy value so existing local and saved views keep
  // their visible grouping after the control becomes configurable.
  const group = view === 'timeline' && storedGroup === 'none' ? d.group : storedGroup;
  // The sub-group is only kept when it names a different field than the primary
  // group; grouping twice by the same field would collapse to one level.
  const parentSwimlanes = view === 'kanban' && group === 'status' && s.parentSwimlanes === true;
  const rawSubgroup = !parentSwimlanes && isGroupField(s.subgroup) ? s.subgroup : 'none';
  return {
    sort: normalizeSort(s.sort) ?? d.sort,
    group,
    subgroup: rawSubgroup !== 'none' && rawSubgroup !== group ? rawSubgroup : 'none',
    parentSwimlanes,
    showImagePreviews: (view === 'kanban' || view === 'table') && s.showImagePreviews === true,
    showEmptyGroups: typeof s.showEmptyGroups === 'boolean' ? s.showEmptyGroups : d.showEmptyGroups,
    separateGroups: typeof s.separateGroups === 'boolean' ? s.separateGroups : d.separateGroups,
    showLinks: typeof s.showLinks === 'boolean' ? s.showLinks : d.showLinks,
    showSubtasks: typeof s.showSubtasks === 'boolean' ? s.showSubtasks : d.showSubtasks,
    separateSubtasks:
      typeof s.separateSubtasks === 'boolean' ? s.separateSubtasks : d.separateSubtasks,
    collapseSubtasks:
      typeof s.collapseSubtasks === 'boolean' ? s.collapseSubtasks : d.collapseSubtasks,
    subtaskFilter: SUBTASK_FILTERS.includes(s.subtaskFilter as SubtaskFilter)
      ? (s.subtaskFilter as SubtaskFilter)
      : d.subtaskFilter,
    // Stored order is preserved as-is (it is the Table column order, reorderable
    // by drag); only unknown entries are dropped. A since-deleted custom field's
    // key stays until the next reorder, and is ignored when rendering.
    properties: Array.isArray(s.properties)
      ? (s.properties as unknown[]).filter(
          (p): p is PropertyKey =>
            typeof p === 'string' && (DISPLAY_VALUES.includes(p) || isCustomFieldKey(p)),
        )
      : d.properties,
    timelineScale: TIMELINE_SCALES.includes(s.timelineScale as TimelineScale)
      ? (s.timelineScale as TimelineScale)
      : d.timelineScale,
    timelineCollapseAll:
      typeof s.timelineCollapseAll === 'boolean' ? s.timelineCollapseAll : d.timelineCollapseAll,
    calendarDateField:
      s.calendarDateField === 'startDate' ||
      s.calendarDateField === 'dueDate' ||
      (typeof s.calendarDateField === 'string' && isCustomFieldKey(s.calendarDateField))
        ? s.calendarDateField
        : d.calendarDateField,
    calendarMode: CALENDAR_MODES.includes(s.calendarMode as CalendarMode)
      ? (s.calendarMode as CalendarMode)
      : d.calendarMode,
    calendarDays: isCount(s.calendarDays, CALENDAR_MAX_DAYS) ? s.calendarDays : d.calendarDays,
    calendarWeeks: isCount(s.calendarWeeks, CALENDAR_MAX_WEEKS) ? s.calendarWeeks : d.calendarWeeks,
    calendarSplitByDay:
      typeof s.calendarSplitByDay === 'boolean' ? s.calendarSplitByDay : d.calendarSplitByDay,
    calendarUnscheduledCollapsed:
      typeof s.calendarUnscheduledCollapsed === 'boolean'
        ? s.calendarUnscheduledCollapsed
        : d.calendarUnscheduledCollapsed,
    weekStart: WEEK_STARTS.includes(s.weekStart as WeekStart)
      ? (s.weekStart as WeekStart)
      : d.weekStart,
    hiddenGroups: Array.isArray(s.hiddenGroups)
      ? (s.hiddenGroups as unknown[]).filter((x): x is string => typeof x === 'string')
      : d.hiddenGroups,
    collapsedGroups: Array.isArray(s.collapsedGroups)
      ? (s.collapsedGroups as unknown[]).filter((x): x is string => typeof x === 'string')
      : d.collapsedGroups,
    pinnedGroup: typeof s.pinnedGroup === 'string' ? s.pinnedGroup : d.pinnedGroup,
    statusOrder: Array.isArray(s.statusOrder)
      ? [...new Set((s.statusOrder as unknown[]).filter(isPositiveInt))]
      : d.statusOrder,
  };
}

// The same settings without the grouping, sub-grouping, display properties and
// subtask rows of a section the project has turned off: a display built while the
// section was on then renders no dead column, lane, property or row.
export function withoutHiddenSections(
  settings: ViewSettings,
  features: ProjectFeatureSet,
): ViewSettings {
  return {
    ...settings,
    group: isFieldEnabled(settings.group, features) ? settings.group : 'status',
    subgroup: isFieldEnabled(settings.subgroup, features) ? settings.subgroup : 'none',
    properties: settings.properties.filter((p) => isFieldEnabled(p, features)),
    parentSwimlanes: features.subtasks && settings.parentSwimlanes,
    showSubtasks: features.subtasks && settings.showSubtasks,
  };
}

// The same settings without a grouping by source, for a public link: it hides where the
// issues came from, since a repository may be private.
export function withoutSourceGrouping(settings: ViewSettings): ViewSettings {
  const group = settings.group === 'source' ? 'status' : settings.group;
  const subgroup =
    settings.subgroup === 'source' || settings.subgroup === group ? 'none' : settings.subgroup;
  return { ...settings, group, subgroup };
}

// The counterpart of withoutHiddenSections: puts the stored choices of a hidden
// section back into a display edited while it was off, each property at the column
// position it had. The panel could not show them, so an edit made then must not
// drop them — the display comes back as it was once the section is on again. A
// value the user did change carries through, since it then differs from what
// stripping left.
export function restoreHiddenSections(
  edited: ViewSettings,
  stored: ViewSettings,
  features: ProjectFeatureSet,
): ViewSettings {
  const hidden = (field: GroupField | PropertyKey) => !isFieldEnabled(field, features);
  // Stored order is ascending, so every insert lands at the index it had once the
  // earlier hidden properties are back.
  const properties = [...edited.properties];
  stored.properties.forEach((p, index) => {
    if (hidden(p)) properties.splice(index, 0, p);
  });
  const parentSwimlanes = features.subtasks
    ? edited.parentSwimlanes
    : stored.parentSwimlanes && edited.group === 'status' && edited.subgroup === 'none';
  return {
    ...edited,
    parentSwimlanes,
    group:
      !parentSwimlanes && hidden(stored.group) && edited.group === 'status'
        ? stored.group
        : edited.group,
    subgroup:
      !parentSwimlanes && hidden(stored.subgroup) && edited.subgroup === 'none'
        ? stored.subgroup
        : edited.subgroup,
    properties,
    showSubtasks: features.subtasks ? edited.showSubtasks : stored.showSubtasks,
  };
}

// Settings for one project+view, each field validated against the stored partial
// and falling back to the per-view default.
export function getViewSettings(projectKey: string, view: WorkItemsView): ViewSettings {
  return normalizeViewSettings(readStore()[projectKey]?.[view], view);
}

// A saved view's display snapshot: which layout is active plus that layout's
// settings. Stored in kanban_views.display and applied when the view is opened.
export interface SavedViewDisplay extends ViewSettings {
  layout: WorkItemsView;
}

const LAYOUTS: WorkItemsView[] = ['kanban', 'table', 'timeline', 'calendar'];

// Normalizes a saved view's display blob (arbitrary JSON from the DB) into a
// SavedViewDisplay, picking the layout first so the settings fall back to that
// layout's defaults.
export function normalizeSavedDisplay(blob: unknown): SavedViewDisplay {
  const b = (blob && typeof blob === 'object' ? blob : {}) as Partial<SavedViewDisplay>;
  const layout: WorkItemsView = LAYOUTS.includes(b.layout as WorkItemsView)
    ? (b.layout as WorkItemsView)
    : 'kanban';
  return { layout, ...normalizeViewSettings(b, layout) };
}

export function setViewSettings(projectKey: string, view: WorkItemsView, settings: ViewSettings) {
  const store = readStore();
  const project = store[projectKey] ?? (store[projectKey] = {});
  project[view] = settings;
  writeStore(store);
}
