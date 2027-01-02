import { useState, type ReactNode } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WidgetKind } from '@/utils/dashboardWidgetKinds';
import type { LayoutEditor } from '../hooks/useLayoutEditor';
import { useWidgetKinds } from '../hooks/useWidgetKinds';
import AddWidgetPanel from './AddWidgetPanel';
import DashboardLayoutActions from './DashboardLayoutActions';
import ManagementDialog from './management/ManagementDialog';
import WidgetGrid from './WidgetGrid';

// A dashboard: its tab row, drawn by `tabs` around the layout buttons, over the grid of
// widgets. In edit mode the add panel opens over the grid, widgets are dragged from it onto
// the grid or clicked to go on top of it, and the ones added while it is open are marked as
// new. Key it by the dashboard, so another one opens out of edit mode.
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
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const [dragKind, setDragKind] = useState<WidgetKind | null>(null);
  const kinds = useWidgetKinds(project);
  // Undo, a discard or the widget's own menu can take an added widget away again.
  const addedWidgets = addedIds.flatMap((id) => editor.layout.filter((w) => w.id === id));

  const showPanel = (open: boolean) => {
    setPanelOpen(open);
    setAddedIds([]);
  };
  const markAdded = (id: string) => {
    setAddedIds([...addedIds, id]);
    setLastAdded(id);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {tabs(
        <>
          {!project.merged && !editing && (
            <ManagementDialog key={project.project.ref} project={project} />
          )}
          {canEdit && (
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
                setLastAdded(null);
              }}
            />
          )}
        </>,
      )}

      {/* Saving Overview opens a new page that cannot carry edits made during creation. */}
      <div inert={unsaved && editor.saving} className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
          <div className="flex w-full grow flex-col px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
            <WidgetGrid
              project={project}
              editor={editor}
              kinds={kinds.byType}
              editing={editing}
              dropKind={dragKind}
              newIds={addedWidgets.map((w) => w.id)}
              lastAdded={lastAdded}
              onAdded={markAdded}
            />
          </div>
        </div>
        {panelOpen && (
          <AddWidgetPanel
            kinds={kinds.offered}
            addedTypes={addedWidgets.map((w) => w.type)}
            dragging={dragKind != null}
            onDragStart={setDragKind}
            onDragEnd={() => setDragKind(null)}
            onAdd={(kind) => {
              markAdded(editor.addWidget(kind));
              // Below md the panel covers the dashboard, which would hide the widget.
              if (!window.matchMedia('(min-width: 48rem)').matches) setPanelOpen(false);
            }}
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
