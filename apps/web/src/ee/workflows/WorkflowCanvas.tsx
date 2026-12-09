'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  Background,
  Controls,
  ReactFlow,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Button } from '@/components/ui/button';
import { isTypingTarget } from '@/utils/hotkeys';
import { useUnsavedChangesWarning } from './useUnsavedChangesWarning';
import type { ProjectAgent } from '@/lib/api/endpoints/agents';
import { WorkflowCanvasActionsContext } from './context/WorkflowCanvasActions';
import WorkflowInspector from './WorkflowInspector';
import WorkflowPaneMenu from './WorkflowPaneMenu';
import WorkflowStepNode from './WorkflowStepNode';
import WorkflowTriggerNode from './WorkflowTriggerNode';
import {
  flowEdge,
  freeSpot,
  fromFlow,
  newNodeId,
  toFlow,
  type FlowEdge,
  type FlowNode,
} from './workflowFlow';
import {
  useUpdateWorkflow,
  type StepData,
  type StepStatus,
  type TriggerData,
  type Workflow,
} from './useWorkflows';

const NODE_TYPES = { trigger: WorkflowTriggerNode, step: WorkflowStepNode };

// The workflow on a React Flow canvas with the inspector of what is selected beside it.
// Edits stay local until saved. `statuses` marks how the open run went at each step.
// Keyed by workflow id by the host, so its state resets when the workflow changes.
export default function WorkflowCanvas({
  projectKey,
  workflow,
  agents,
  canEdit,
  statuses,
}: {
  projectKey: string;
  workflow: Workflow;
  agents: ProjectAgent[];
  canEdit: boolean;
  statuses: Map<string, StepStatus>;
}) {
  const t = useTranslations('zuna.workflows');
  const agentNames = useMemo(() => new Map(agents.map((a) => [a.id, a.name])), [agents]);
  const initial = useMemo(() => toFlow(workflow.graph, agentNames), [workflow.graph, agentNames]);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>(initial.edges);
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState<{ node?: string; edge?: string }>({});
  const update = useUpdateWorkflow(projectKey, workflow.id);
  const { screenToFlowPosition } = useReactFlow();
  // Where a right click on the empty canvas opened its menu: on screen relative to the
  // canvas, and in the flow, where a node added from it goes.
  const [paneMenu, setPaneMenu] = useState<{
    x: number;
    y: number;
    flow: { x: number; y: number };
  } | null>(null);
  useUnsavedChangesWarning(dirty);

  // A save hands back tokens the api made for new webhook triggers.
  useEffect(() => {
    if (dirty) return;
    setNodes(toFlow(workflow.graph, agentNames).nodes);
  }, [workflow.graph, agentNames, dirty, setNodes]);

  const shown = useMemo(
    () =>
      nodes.map((node) =>
        node.type === 'step'
          ? { ...node, data: { ...node.data, status: statuses.get(node.id) } }
          : node,
      ) as FlowNode[],
    [nodes, statuses],
  );

  const touch = () => setDirty(true);

  const onConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target || conn.source === conn.target) return;
      const kind = conn.sourceHandle === 'back' ? 'back' : 'next';
      setEdges((current) => {
        const kept = current.filter(
          (e) => !(e.data?.kind === kind && e.source === conn.source && e.target === conn.target),
        );
        return [
          ...kept,
          flowEdge({
            id: `${kind}-${conn.source}-${conn.target}`,
            source: conn.source!,
            target: conn.target!,
            kind,
          }),
        ];
      });
      touch();
    },
    [setEdges],
  );

  const add = (type: 'trigger' | 'step', at?: { x: number; y: number }) => {
    const id = newNodeId(type, nodes);
    const position = at ?? freeSpot(type, nodes);
    const node: FlowNode =
      type === 'trigger'
        ? { id, type, position, data: { name: t('triggerType.manual'), trigger: 'manual' } }
        : { id, type, position, data: { name: t('newStep'), agentId: null, task: '' } };
    setNodes((current) => [...current, node]);
    setSelected({ node: id });
    touch();
  };

  const duplicate = (nodeId: string) => {
    const source = nodes.find((n) => n.id === nodeId);
    if (!source) return;
    const id = newNodeId(source.type ?? 'step', nodes);
    // A copied webhook trigger gets a token of its own when saved.
    const data =
      source.type === 'trigger'
        ? { ...(source.data as TriggerData), webhookToken: undefined }
        : { ...source.data, status: undefined };
    const copy = {
      ...source,
      id,
      selected: false,
      position: { x: source.position.x + 40, y: source.position.y + 40 },
      data,
    } as FlowNode;
    setNodes((current) => [...current, copy]);
    setSelected({ node: id });
    touch();
  };

  const removeNode = (nodeId: string) => {
    setNodes((current) => current.filter((n) => n.id !== nodeId));
    setEdges((current) => current.filter((e) => e.source !== nodeId && e.target !== nodeId));
    setSelected((current) => (current.node === nodeId ? {} : current));
    touch();
  };

  const patchNode = (patch: Partial<TriggerData> | Partial<StepData>) => {
    setNodes((current) =>
      current.map((node) => {
        if (node.id !== selected.node) return node;
        const data = { ...node.data, ...patch } as FlowNode['data'];
        if ('agentId' in patch) {
          (data as StepData & { agentName?: string }).agentName =
            patch.agentId == null ? undefined : agentNames.get(patch.agentId);
        }
        return { ...node, data } as FlowNode;
      }),
    );
    touch();
  };

  const patchEdge = (maxRounds: number) => {
    setEdges((current) =>
      current.map((e) =>
        e.id === selected.edge
          ? { ...e, data: { kind: 'back' as const, ...e.data, maxRounds } }
          : e,
      ),
    );
    touch();
  };

  const remove = () => {
    if (selected.node) removeNode(selected.node);
    else if (selected.edge) {
      setEdges((current) => current.filter((e) => e.id !== selected.edge));
      setSelected({});
      touch();
    }
  };

  const save = () =>
    update.mutate(
      { graph: fromFlow(nodes, edges) },
      {
        onSuccess: () => {
          setDirty(false);
          toast.success(t('saved'));
        },
      },
    );

  const node = nodes.find((n) => n.id === selected.node) ?? null;
  const edge = edges.find((e) => e.id === selected.edge) ?? null;
  const targetName = edge ? (nodes.find((n) => n.id === edge.target)?.data.name ?? null) : null;

  return (
    <div className="flex min-h-[460px] flex-1 flex-col gap-3">
      {canEdit && (
        <div className="flex min-h-8 flex-wrap items-center gap-2">
          <p
            className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground lg:block"
            title={t('hint')}
          >
            {t('hint')}
          </p>
          <div className="ms-auto flex items-center gap-3">
            {dirty && <span className="text-xs text-muted-foreground">{t('unsaved')}</span>}
            <Button size="sm" onClick={save} disabled={!dirty || update.isPending}>
              {t('save')}
            </Button>
          </div>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border md:flex-row">
        <WorkflowCanvasActionsContext.Provider
          value={canEdit ? { duplicate, remove: removeNode } : null}
        >
          <div className="workflow-canvas relative min-h-[320px] min-w-0 flex-1 bg-sidebar">
            <ReactFlow
              nodes={shown}
              edges={edges}
              nodeTypes={NODE_TYPES}
              onNodesChange={(changes) => {
                onNodesChange(changes);
                if (changes.some((c) => c.type === 'position' && c.dragging === false)) touch();
              }}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_, n) => setSelected({ node: n.id })}
              onEdgeClick={(_, e) => setSelected({ edge: e.id })}
              onPaneClick={() => setSelected({})}
              onPaneContextMenu={(event) => {
                if (!canEdit) return;
                event.preventDefault();
                const box = (event.currentTarget as HTMLElement)
                  .closest('.workflow-canvas')!
                  .getBoundingClientRect();
                setPaneMenu({
                  x: event.clientX - box.left,
                  y: event.clientY - box.top,
                  flow: screenToFlowPosition({ x: event.clientX, y: event.clientY }),
                });
              }}
              onKeyDown={(event) => {
                if (!canEdit || isTypingTarget(event.target)) return;
                if (event.key === 'Delete' || event.key === 'Backspace') {
                  event.preventDefault();
                  remove();
                }
              }}
              nodesDraggable={canEdit}
              nodesConnectable={canEdit}
              deleteKeyCode={null}
              fitView
              fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
              proOptions={{ hideAttribution: true }}
              // See NoteCanvas: globals.css sets the canvas colors for both themes.
              colorMode="light"
            >
              <Background />
              <Controls showInteractive={false} />
            </ReactFlow>
            {canEdit && (
              <WorkflowPaneMenu
                at={paneMenu}
                onAdd={(type) => paneMenu && add(type, paneMenu.flow)}
                onClose={() => setPaneMenu(null)}
              />
            )}
            {canEdit && nodes.length === 0 && (
              <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted-foreground">
                {t('emptyCanvas')}
              </p>
            )}
          </div>
        </WorkflowCanvasActionsContext.Provider>
        {canEdit && (
          <aside className="max-h-72 shrink-0 overflow-y-auto border-t bg-card md:max-h-none md:w-[300px] md:border-s md:border-t-0">
            <WorkflowInspector
              node={node}
              edge={edge}
              targetName={targetName}
              agents={agents}
              onNode={patchNode}
              onEdge={patchEdge}
              onRemove={remove}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
