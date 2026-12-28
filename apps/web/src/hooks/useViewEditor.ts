import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { View, ViewPatch } from '@/lib/api/endpoints/views';
import type { WorkItemsView } from '@/utils/viewTypes';
import {
  normalizeView,
  useArrangeTabRow,
  useResetTabRow,
  useSetViewHidden,
  useCreateView,
  useDeleteView,
  useReorderViews,
  useUpdateView,
} from '@/services/views.service';
import {
  EMPTY_FILTER_SET,
  isAnyMatch,
  isEffectiveCondition,
  toFilterSet,
  withExistingFields,
  type FilterSet,
} from '@/utils/filters';
import {
  defaultViewSettings,
  getViewSettings,
  setViewSettings,
  type SavedViewDisplay,
  type ViewSettings,
} from '@/utils/viewSettings';

// Which layout (project/table/timeline/calendar) the All tab shows is a global
// preference. The settings of each layout are stored per project in
// lib/viewSettings.
const VIEW_KEY = 'planner_view';

function loadView(): WorkItemsView {
  // Runs in a useState initializer, which also executes during server render —
  // there is no localStorage there, so fall back to the default layout.
  if (typeof window === 'undefined') return 'kanban';
  const raw = localStorage.getItem(VIEW_KEY);
  return raw === 'kanban' || raw === 'table' || raw === 'timeline' || raw === 'calendar'
    ? raw
    : 'kanban';
}

// The ad-hoc filters of every tab, stored per project: the All tab's under `all`, a
// saved view's under its id.
const FILTERS_KEY = 'planner_view_filters';

type FiltersStore = Record<string, Record<string, unknown>>;

function readFiltersStore(): FiltersStore {
  try {
    const parsed = JSON.parse(localStorage.getItem(FILTERS_KEY) ?? 'null');
    return parsed && typeof parsed === 'object' ? (parsed as FiltersStore) : {};
  } catch {
    return {};
  }
}

function tabKey(viewId: number | null): string {
  return viewId == null ? 'all' : String(viewId);
}

function loadFilters(projectKey: string | null, viewId: number | null): FilterSet {
  if (!projectKey) return EMPTY_FILTER_SET;
  return toFilterSet(readFiltersStore()[projectKey]?.[tabKey(viewId)]);
}

function storeFilters(projectKey: string, viewId: number | null, filters: FilterSet) {
  const store = readFiltersStore();
  const tabs = { ...store[projectKey] };
  if (filters.conditions.length > 0) tabs[tabKey(viewId)] = filters;
  else delete tabs[tabKey(viewId)];
  store[projectKey] = tabs;
  try {
    localStorage.setItem(FILTERS_KEY, JSON.stringify(store));
  } catch {
    // Storage unavailable (private mode / quota): the filters still apply.
  }
}

// The conditions of a saved view followed by the ad-hoc ones, re-keyed so the two
// sources cannot collide on a condition id. Only called where the two fold exactly
// (foldsExactly), so at most one of them matches any, and the merged set does too.
function mergeFilters(base: FilterSet | null | undefined, extra: FilterSet): FilterSet {
  return {
    ...((isAnyMatch(base) || isAnyMatch(extra)) && { match: 'any' }),
    conditions: [...(base?.conditions ?? []), ...extra.conditions].map((c, i) => ({
      ...c,
      id: `c${i}`,
    })),
  };
}

// Whether a view's conditions and the ad-hoc ones fold into one list that means what
// the two do together: (A or B) and C is no single list, so not when one of them
// matches any and the other holds conditions of its own.
function foldsExactly(base: FilterSet | null | undefined, extra: FilterSet): boolean {
  const holds = (set: FilterSet | null | undefined) =>
    !!set && set.conditions.some(isEffectiveCondition);
  return !(isAnyMatch(base) || isAnyMatch(extra)) || !holds(base) || !holds(extra);
}

// What filters the screen outside edit view: the saved view's conditions and the
// ad-hoc ones, AND-ed through `and` when one flat list would change what each means.
function screenFilters(base: FilterSet | null | undefined, extra: FilterSet): FilterSet {
  return foldsExactly(base, extra) ? mergeFilters(base, extra) : { ...extra, and: base! };
}

// What the editor reads of a saved tab: a project's view or a board.
type EditableTab = Pick<View, 'id' | 'name' | 'icon' | 'filters' | 'display' | 'isPrivate'> & {
  hidden?: boolean;
};

// A saved view's display snapshot is the current layout plus that layout's
// settings.
function toDisplay(view: WorkItemsView, settings: ViewSettings): SavedViewDisplay {
  return { layout: view, ...settings };
}

// The saved-views and display/filter editing for one project. The active view is
// controlled: it comes from the caller (the route param) and selecting a view
// calls onSelectView to navigate. This hook owns the live layout, its display
// settings, the live filter set and the inline edit-bar state, and loads the
// selection's display and stored filters whenever the active view (or project)
// changes.
//
// Filters and display settings are live state: changing them filters the current
// screen and never writes to a saved view. The ad-hoc filters persist to
// localStorage per tab (the All tab and each saved view), so a tab opens with the
// filters it had last. On the All tab the layout and its settings also persist there
// as the ad-hoc default. A view is written only from the edit bar, which is opened
// explicitly by Edit view (update the active view) or New view (create one from the
// live state).
//
// `filters` holds only the ad-hoc conditions. A saved view's own conditions are
// not shown in the filter row: they are part of the view and are merged in behind
// it (see effectiveFilters). Edit view folds them into `filters` so they can be
// changed, and Save writes that set back to the view.
//
// `customFields` are the project's custom fields, or null until they are known.
//
// The boards under Home are edited the same way: `projectKey` then only names where the
// ad-hoc filters are stored, the tabs are the boards, `updateTab` saves one, and
// `layoutDefaults` is what a layout it switches to starts with over that layout's defaults.
export function useViewEditor(
  projectKey: string | null,
  views: EditableTab[],
  activeViewId: number | null,
  onSelectView: (id: number | null) => void,
  keepsPrivateViews: boolean,
  customFields: readonly { id: number }[] | null = null,
  updateTab?: (id: number, patch: ViewPatch) => Promise<unknown>,
  layoutDefaults?: Partial<ViewSettings>,
) {
  const [view, setView] = useState<WorkItemsView>(loadView);
  const [settings, setSettings] = useState<ViewSettings>(() => defaultViewSettings(loadView()));
  const [filters, setFilters] = useState<FilterSet>(EMPTY_FILTER_SET);
  // editing is true while the name/Cancel/Save bar is shown. draftName/draftIcon
  // back the name input and icon picker in the bar.
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  // A save belongs to a single edit, even when another edit opens on the same tab.
  const session = useRef({ saving: false });
  function resetSession() {
    session.current = { saving: false };
    setSaving(false);
  }
  useLayoutEffect(() => {
    setSaving(false);
    return () => {
      session.current = { saving: false };
    };
  }, [projectKey, activeViewId]);

  // The shell stays mounted on other pages of the same project. A tab click can also
  // arrive before the router commits the new path.
  function currentTab() {
    const started = session.current;
    const path = window.location.pathname;
    return () => session.current === started && window.location.pathname === path;
  }

  function selectView(id: number | null) {
    if (id !== activeViewId) resetSession();
    onSelectView(id);
  }

  const [draftName, setDraftName] = useState('');
  const [draftIcon, setDraftIcon] = useState<string | null>(null);
  // Whether Save creates a private view. New views start private for whoever may keep one,
  // a member of the project who reads its views: making one the project's is the
  // deliberate choice.
  const [draftPrivate, setDraftPrivate] = useState(true);

  const createView = useCreateView(projectKey);
  const updateView = useUpdateView(projectKey);
  const deleteViewMutation = useDeleteView(projectKey);
  const reorderViewsMutation = useReorderViews(projectKey);
  const arrangeTabRowMutation = useArrangeTabRow(projectKey);
  const resetTabRowMutation = useResetTabRow(projectKey);
  const setViewHiddenMutation = useSetViewHidden(projectKey);

  const activeView =
    activeViewId != null ? (views.find((v) => v.id === activeViewId) ?? null) : null;

  // What actually filters the screen: the active view's own conditions plus the
  // ad-hoc ones. While editing, the row already holds the view's conditions.
  const effectiveFilters = useMemo(() => {
    if (editing) return filters;
    const base = activeView?.filters;
    return screenFilters(
      base && customFields ? withExistingFields(base, customFields) : base,
      filters,
    );
  }, [editing, filters, activeView, customFields]);

  // Whether the edit row holds the ad-hoc filters as well as the view's own: they fold
  // into it when that keeps what is on screen (foldsExactly). Otherwise the row holds
  // the view's own conditions, which is what Save stores, and the ad-hoc ones stay with
  // the tab, out of the edit, to come back after it.
  const adHocFolded = useRef(true);
  function editRow(base: FilterSet | null | undefined, extra: FilterSet): FilterSet {
    const currentBase = base && customFields ? withExistingFields(base, customFields) : base;
    adHocFolded.current = foldsExactly(currentBase, extra);
    return mergeFilters(currentBase, adHocFolded.current ? extra : EMPTY_FILTER_SET);
  }

  // Load the live layout/settings and the stored ad-hoc filters of a selection: the
  // All tab restores the persisted global layout and its stored settings; a saved
  // view uses its own stored display. forEdit loads the view's own conditions into
  // the filter row ahead of the stored ones, for the edit bar to change them.
  function loadSelection(id: number | null, forEdit = false) {
    if (id == null) {
      setFilters(loadFilters(projectKey, null));
      const allView = loadView();
      setView(allView);
      if (projectKey) setSettings(getViewSettings(projectKey, allView));
      return;
    }
    const v = views.find((x) => x.id === id);
    if (!v) return;
    const stored = loadFilters(projectKey, id);
    setFilters(forEdit ? editRow(v.filters, stored) : stored);
    setView(v.display.layout);
    const { layout: _layout, ...s } = v.display;
    setSettings(s);
  }

  // Apply the selection's display whenever the routed view or the project changes,
  // or once the selected view's data arrives. loadedRef keys on project+view so an
  // unrelated views refetch (e.g. after Save) does not clobber the live edit.
  // openEditNext lets beginNewView/beginEditView/beginDuplicate keep the edit bar open
  // across the navigation that changes the selection; keepLiveNext lets beginNewView and
  // beginDuplicate carry the drafted filters and display into the draft instead of
  // reloading the selection.
  const loadedRef = useRef<string | null>(null);
  const openEditNext = useRef(false);
  const keepLiveNext = useRef(false);
  useEffect(() => {
    if (activeViewId != null && !views.some((v) => v.id === activeViewId)) return; // wait for views
    const key = `${projectKey}:${activeViewId}`;
    if (loadedRef.current === key) return;
    loadedRef.current = key;
    if (keepLiveNext.current) keepLiveNext.current = false;
    else loadSelection(activeViewId, openEditNext.current);
    setEditing(openEditNext.current);
    openEditNext.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectKey, activeViewId, views]);

  // A stored condition on a custom field deleted since is dropped once the project's
  // fields are known, whichever of the two arrives first. The updater runs after a
  // selection loaded in the same commit; the stored entry loses it on the next change.
  useEffect(() => {
    if (customFields) setFilters((current) => withExistingFields(current, customFields));
  }, [customFields, filters]);

  // Enters edit mode, seeding the name and icon inputs from the given view (or
  // blank for a new/All-tab draft).
  function beginEdit(from: EditableTab | null) {
    resetSession();
    setEditing(true);
    setDraftName(from?.name ?? '');
    setDraftIcon(from?.icon ?? null);
    setDraftPrivate(keepsPrivateViews);
  }

  // Enter edit mode for a new view, drafted from what is on screen: the active
  // view's conditions plus the ad-hoc ones, and the live display. Deselecting the
  // active view (navigating to the All tab) keeps that state, so saveEdits creates
  // (not updates).
  function beginNewView() {
    setFilters(editRow(activeView?.filters, filters));
    if (activeViewId != null) {
      openEditNext.current = true;
      keepLiveNext.current = true;
      onSelectView(null);
    }
    beginEdit(null);
  }

  function changeView(next: WorkItemsView) {
    setView(next);
    if (activeViewId == null && !editing) {
      // On the All tab (not editing), layout + its settings are the ad-hoc
      // localStorage default.
      localStorage.setItem(VIEW_KEY, next);
      if (projectKey) setSettings(getViewSettings(projectKey, next));
    } else {
      // A saved view or a draft: the layout change is live only; start the new
      // layout from its defaults.
      setSettings({ ...defaultViewSettings(next), ...layoutDefaults });
    }
  }

  function changeSettings(next: ViewSettings) {
    setSettings(next);
    // On the All tab (not editing) the settings are the ad-hoc localStorage
    // default; everywhere else they stay live until an explicit Save.
    if (activeViewId == null && !editing && projectKey) setViewSettings(projectKey, view, next);
  }

  // Not stored while editing: the row is then the draft of a view, live until Save or
  // Cancel.
  function changeFilters(next: FilterSet) {
    setFilters(next);
    if (!editing && projectKey) storeFilters(projectKey, activeViewId, next);
  }

  // Reset the live filters/display back to the selected view and leave edit mode.
  function cancelEdits() {
    resetSession();
    setEditing(false);
    loadSelection(activeViewId);
  }

  // Update the current saved view (also applying any rename), or create a new
  // view from the draft when there is no active view and select it. The edited
  // conditions become the view's own, so the filter row is emptied: they now apply
  // through the view. An update also clears the view's stored ad-hoc filters, which
  // the edit row held and the view now carries; ones kept out of the edit come back.
  async function saveEdits() {
    if (!projectKey || session.current.saving) return;
    const name = draftName.trim();
    if (!activeView && !name) return;
    const display = toDisplay(view, settings);
    const edit = session.current;
    const isCurrent = currentTab();
    edit.saving = true;
    setSaving(true);
    try {
      if (activeView) {
        const patch = { name: name || activeView.name, icon: draftIcon, filters, display };
        if (updateTab) await updateTab(activeView.id, patch);
        else await updateView.mutateAsync({ id: activeView.id, input: patch });
        if (!isCurrent()) return;
        if (adHocFolded.current) storeFilters(projectKey, activeView.id, EMPTY_FILTER_SET);
        setFilters(adHocFolded.current ? EMPTY_FILTER_SET : loadFilters(projectKey, activeView.id));
      } else {
        const created = normalizeView(
          await createView.mutateAsync({
            input: { name, icon: draftIcon, filters, display, isPrivate: draftPrivate },
          }),
        );
        if (session.current !== edit) return;
        setFilters(EMPTY_FILTER_SET);
        if (isCurrent()) onSelectView(created.id);
      }
      setEditing(false);
    } finally {
      if (session.current === edit) {
        edit.saving = false;
        setSaving(false);
      }
    }
  }

  // Edit from a tab's menu: select the view (keeping the edit bar open across the
  // navigation) and show its own conditions in the filter row, with any ad-hoc
  // ones folded in so Save keeps what is on screen.
  function beginEditView(target: EditableTab) {
    if (activeViewId !== target.id) {
      openEditNext.current = true;
      onSelectView(target.id); // the load effect fills the filter row for the edit
    } else {
      // From `views`: a board's tab passes the board as stored, with ids another person picked.
      setFilters(editRow((activeView ?? target).filters, filters));
    }
    beginEdit(target);
  }

  // A new-view draft seeded with the target as it is stored (its own conditions and
  // display, not what is on screen beyond them), saved from the edit bar like any new view.
  function beginDuplicate(target: EditableTab, name: string) {
    setFilters(editRow(target.filters, EMPTY_FILTER_SET));
    setView(target.display.layout);
    const { layout: _layout, ...s } = target.display;
    setSettings(s);
    if (activeViewId != null) {
      openEditNext.current = true;
      keepLiveNext.current = true;
      onSelectView(null);
    }
    beginEdit(target);
    setDraftName(name);
  }

  async function deleteView(target: EditableTab) {
    const isCurrent = currentTab();
    await deleteViewMutation.mutateAsync(target.id);
    if (activeViewId === target.id && isCurrent()) selectView(null);
  }

  // Stores the caller's own tab row. Nobody else's row changes.
  function arrangeTabRow(orderedIds: number[]) {
    arrangeTabRowMutation.mutate(orderedIds);
  }

  async function hideView(target: EditableTab) {
    const isCurrent = currentTab();
    await setViewHiddenMutation.mutateAsync({ id: target.id, hidden: true });
    if (activeViewId === target.id && isCurrent()) selectView(null);
  }

  function showView(target: EditableTab) {
    setViewHiddenMutation.mutate({ id: target.id, hidden: false });
  }

  function resetTabRow() {
    resetTabRowMutation.mutate();
  }

  // The project's views in the order of the caller's row become the project's order, which
  // whoever has not placed them in their own row sees; the ones the caller hid go last.
  function pinProjectOrder() {
    const projectViews = views.filter((v) => !v.isPrivate);
    reorderViewsMutation.mutate(
      [...projectViews.filter((v) => !v.hidden), ...projectViews.filter((v) => v.hidden)].map(
        (v) => v.id,
      ),
    );
  }

  return {
    view,
    settings,
    filters,
    effectiveFilters,
    // The filter row is shown while editing or while there is an ad-hoc condition,
    // so a condition can never be hidden.
    showFilters: editing || filters.conditions.length > 0,
    activeViewId,
    activeView,
    editing,
    saving,
    draftName,
    setDraftName,
    draftIcon,
    setDraftIcon,
    draftPrivate,
    setDraftPrivate,
    beginNewView,
    changeView,
    changeSettings,
    changeFilters,
    // Selecting a saved view (or the All tab when id is null) navigates; the load
    // effect then applies its display and leaves edit mode.
    selectView,
    cancelEdits,
    saveEdits,
    beginEditView,
    deleteView,
    beginDuplicate,
    arrangeTabRow,
    hideView,
    showView,
    resetTabRow,
    pinProjectOrder,
  };
}
