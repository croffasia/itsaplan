import { useState } from 'react';
import type { Layout } from 'react-grid-layout';
import {
  createWidget,
  type DashboardLayout,
  type WidgetInstance,
  type WidgetType,
} from '@/utils/dashboardWidgets';

// The layout of a dashboard on screen and its unsaved edits, which `persist` writes.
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
  const [saving, setSaving] = useState(false);
  const dirty = draft != null && draft.key === key;
  const layout = dirty ? draft.layout : base;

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
  const applyGrid = (items: Layout) => edit(withGridPositions(items));
  // A widget dragged in from the add panel, at the cell it was dropped on. `items`
  // holds the moves the grid made to free that cell. Returns the new widget's id, so
  // the caller can point at it and take it back.
  const dropWidget = (type: WidgetType, items: Layout, at: { x: number; y: number }) => {
    const widget = { ...createWidget(type), ...at };
    edit([...withGridPositions(items), widget]);
    return widget.id;
  };

  const save = async () => {
    setSaving(true);
    try {
      await persist(layout);
      setDraft(null);
    } finally {
      setSaving(false);
    }
  };

  return {
    layout,
    dirty,
    saving,
    dropWidget,
    removeWidget,
    updateWidget,
    applyGrid,
    discard: () => setDraft(null),
    save,
  };
}

export type LayoutEditor = ReturnType<typeof useLayoutEditor>;
