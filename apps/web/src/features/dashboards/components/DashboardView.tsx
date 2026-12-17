import { useState, type ReactNode } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WidgetType } from '@/utils/dashboardWidgets';
import type { LayoutEditor } from '../hooks/useLayoutEditor';
import AddWidgetPanel from './AddWidgetPanel';
import DashboardLayoutActions from './DashboardLayoutActions';
import WidgetGrid from './WidgetGrid';

// A dashboard: its tab row, drawn by `tabs` around the layout buttons, over the grid of
// widgets. In edit mode the add panel opens over the grid, widgets are dragged from it onto
// the grid, and the ones added while it is open are marked as new. Key it by the dashboard,
// so another one opens out of edit mode.
export default function DashboardView({
  project,
  editor,
  unsaved = false,
  canEdit,
  tabs,
}: {
  project: ProjectDetail;
  editor: LayoutEditor;
  unsaved?: boolean;
  canEdit: boolean;
  tabs: (actions: ReactNode) => ReactNode;
}) {
  // The page keeps an unsaved layout while the projects load again, which unmounts the view.
  const [editing, setEditing] = useState(editor.dirty);
  const [panelOpen, setPanelOpen] = useState(false);
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const [dragType, setDragType] = useState<WidgetType | null>(null);
  // Undo, a discard or the widget's own menu can take an added widget away again.
  const addedWidgets = addedIds.flatMap((id) => editor.layout.filter((w) => w.id === id));

  const showPanel = (open: boolean) => {
    setPanelOpen(open);
    setAddedIds([]);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {tabs(
        canEdit && (
          <DashboardLayoutActions
            editor={editor}
            unsaved={unsaved}
            editing={editing}
            panelOpen={panelOpen}
            onEdit={() => setEditing(true)}
            onTogglePanel={() => showPanel(!panelOpen)}
            onDone={() => {
              setEditing(false);
              showPanel(false);
            }}
          />
        ),
      )}

      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
          <div className="flex w-full grow flex-col px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
            <WidgetGrid
              project={project}
              editor={editor}
              editing={editing}
              dropType={dragType}
              newIds={addedWidgets.map((w) => w.id)}
              onDropped={(id) => setAddedIds([...addedIds, id])}
            />
          </div>
        </div>
        {panelOpen && (
          <AddWidgetPanel
            addedTypes={addedWidgets.map((w) => w.type)}
            dragging={dragType != null}
            onDragStart={setDragType}
            onDragEnd={() => setDragType(null)}
            onUndo={() => {
              const last = addedWidgets.at(-1);
              if (last) editor.removeWidget(last.id);
            }}
            onClose={() => showPanel(false)}
          />
        )}
      </div>
    </div>
  );
}
