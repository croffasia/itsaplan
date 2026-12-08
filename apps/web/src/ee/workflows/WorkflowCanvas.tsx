'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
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
import type { ProjectAgent } from '@/lib/api/endpoints/agents';
import WorkflowInspector from './WorkflowInspector';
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
  const { fitView } = useReactFlow();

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
        // One way on from a node: a new 'next' edge replaces the one it had.
        const kept =
          kind === 'next'
            ? current.filter((e) => !(e.data?.kind === 'next' && e.source === conn.source))
            : current.filter(
                (e) =>
                  !(
                    e.data?.kind === 'back' &&
                    e.source === conn.source &&
                    e.target === conn.target
                  ),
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

  const add = (type: 'trigger' | 'step') => {
    setNodes((current) => {
      const id = newNodeId(type, current);
      const position = freeSpot(type, current);
      const node: FlowNode =
        type === 'trigger'
          ? { id, type, position, data: { name: t('triggerType.manual'), trigger: 'manual' } }
          : { id, type, position, data: { name: t('newStep'), agentId: null, task: '' } };
      return [...current, node];
    });
    // The new node can land past the visible area, behind the inspector.
    requestAnimationFrame(() => void fitView({ maxZoom: 1, padding: 0.3, duration: 200 }));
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
    if (selected.node) {
      setNodes((current) => current.filter((n) => n.id !== selected.node));
      setEdges((current) =>
        current.filter((e) => e.source !== selected.node && e.target !== selected.node),
      );
    } else if (selected.edge) {
      setEdges((current) => current.filter((e) => e.id !== selected.edge));
    }
    setSelected({});
    touch();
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
    <div className="flex min-h-[360px] flex-1 overflow-hidden">
      <div className="workflow-canvas relative flex-1 bg-sidebar">
        {canEdit && (
          <div className="absolute start-3 top-3 z-10 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => add('trigger')}>
              <Plus className="size-4" /> {t('addTrigger')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => add('step')}>
              <Plus className="size-4" /> {t('addStep')}
            </Button>
            <Button size="sm" onClick={save} disabled={!dirty || update.isPending}>
              {t('save')}
            </Button>
            {dirty && <span className="text-xs text-muted-foreground">{t('unsaved')}</span>}
          </div>
        )}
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
          nodesDraggable={canEdit}
          nodesConnectable={canEdit}
          deleteKeyCode={null}
          fitView
          fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
          // See NoteCanvas: globals.css sets the canvas colors for both themes.
          colorMode="light"
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
        {canEdit && (
          <p className="pointer-events-none absolute start-14 bottom-3 max-w-md text-xs text-muted-foreground">
            {t('hint')}
          </p>
        )}
      </div>
      {canEdit && (
        <aside className="w-[300px] shrink-0 overflow-y-auto border-s bg-card">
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
  );
}
