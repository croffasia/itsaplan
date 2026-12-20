import { useMemo, useState } from 'react';
import type { Layout } from 'react-grid-layout';
import {
  addBelow,
  addOnTop,
  createWidget,
  type DashboardLayout,
  type WidgetInstance,
} from '@/utils/dashboardWidgets';
import type { WidgetKind } from '@/utils/dashboardWidgetKinds';
import { uuid } from '@/utils/uuid';

// The layout of a dashboard on screen and its unsaved edits, which `persist` writes. A widget
// whose height follows its content takes the rows `measure` last gave it, which is no edit:
// it is saved with the layout's next save.
//
// A draft is scoped to one dashboard (keyed by `key`). Navigating to another dashboard
// changes the key, so the draft no longer matches and the base layout shows — unsaved edits
// are dropped on navigation, which is the expected "switch tab, lose the scratch edit"
// behavior.
export function useLayoutEditor(
  key: string,
  base: DashboardLayout,
  persist: (layout: DashboardLayout) => Promise<void>,
) {
  const [draft, setDraft] = useState<{ key: string; layout: DashboardLayout } | null>(null);
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const dirty = draft != null && draft.key === key;
  const layout = useMemo(
    () =>
      (dirty ? draft.layout : base).map((w) =>
        w.autoHeight && measured[w.id] ? { ...w, h: measured[w.id]! } : w,
      ),
    [dirty, draft, base, measured],
  );

  const measure = (id: string, rows: number) =>
    setMeasured((all) => (all[id] === rows ? all : { ...all, [id]: rows }));

  const edit = (next: DashboardLayout) => setDraft({ key, layout: next });

  const removeWidget = (id: string) => edit(layout.filter((w) => w.id !== id));
  const updateWidget = (id: string, patch: Partial<Omit<WidgetInstance, 'id' | 'type'>>) =>
    edit(
      layout.map((w) =>
        w.id === id
          ? { ...w, ...patch, config: patch.config ? { ...w.config, ...patch.config } : w.config }
          : w,
      ),
    );
  // react-grid-layout's positions and sizes applied back onto the widgets.
  const withGridPositions = (items: Layout) => {
    const byId = new Map(items.map((it) => [it.i, it]));
    return layout.map((w) => {
      const it = byId.get(w.id);
      return it ? { ...w, x: it.x, y: it.y, w: it.w, h: it.h } : w;
    });
  };
  // `pinned` is a widget whose height was dragged: it keeps that height from then on.
  const applyGrid = (items: Layout, pinned?: string) =>
    edit(
      withGridPositions(items).map((w) => (w.id === pinned ? { ...w, autoHeight: undefined } : w)),
    );
  // A widget dragged in from the add panel, at the cell it was dropped on. `items`
  // holds the moves the grid made to free that cell. Returns the new widget's id, so
  // the caller can point at it and take it back.
  const dropWidget = (kind: WidgetKind, items: Layout, at: { x: number; y: number }) => {
    const widget = { ...createWidget(kind.type, kind), ...at };
    edit([...withGridPositions(items), widget]);
    return widget.id;
  };
  // A widget added from the add panel without a drag: on top of the dashboard. Returns its id.
  const addWidget = (kind: WidgetKind) => {
    const widget = createWidget(kind.type, kind);
    edit(addOnTop(layout, widget));
    return widget.id;
  };
  // A copy of a widget, its settings and its size included, right under it. Returns its id.
  const duplicateWidget = (id: string) => {
    const source = layout.find((w) => w.id === id);
    if (!source) return null;
    const copy = { ...structuredClone(source), id: uuid() };
    edit(addBelow(layout, source, copy));
    return copy.id;
  };

  const save = async () => {
    setSaving(true);
    try {
      await persist(layout);
      setDraft((current) => (current === draft ? null : current));
    } finally {
      setSaving(false);
    }
  };

  return {
    layout,
    dirty,
    saving,
    dropWidget,
    addWidget,
    duplicateWidget,
    removeWidget,
    updateWidget,
    applyGrid,
    measure,
    discard: () => setDraft(null),
    save,
  };
}

export type LayoutEditor = ReturnType<typeof useLayoutEditor>;
