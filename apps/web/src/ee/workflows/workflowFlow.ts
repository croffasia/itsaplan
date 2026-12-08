import { MarkerType, type Edge, type Node } from '@xyflow/react';
import type { WorkflowStepNodeType } from './WorkflowStepNode';
import type { WorkflowTriggerNodeType } from './WorkflowTriggerNode';
import type { GraphEdge, GraphNode, StepStatus, WorkflowGraph } from './useWorkflows';

export type FlowNode = WorkflowTriggerNodeType | WorkflowStepNodeType;
export type FlowEdge = Edge<{ kind: 'next' | 'back'; maxRounds?: number }>;

const BACK_STYLE = { stroke: 'var(--warning)', strokeDasharray: '6 4' };

export function flowEdge(edge: GraphEdge): FlowEdge {
  const back = edge.kind === 'back';
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: back ? 'back' : 'next',
    targetHandle: back ? 'back-in' : 'in',
    type: back ? 'smoothstep' : 'default',
    markerEnd: { type: MarkerType.ArrowClosed, color: back ? 'var(--warning)' : undefined },
    style: back ? BACK_STYLE : undefined,
    data: { kind: edge.kind, maxRounds: edge.maxRounds },
  };
}

export function toFlow(
  graph: WorkflowGraph,
  agents: Map<number, string>,
): { nodes: FlowNode[]; edges: FlowEdge[] } {
  return {
    nodes: graph.nodes.map((node): FlowNode =>
      node.type === 'trigger'
        ? { ...node }
        : {
            ...node,
            data: {
              ...node.data,
              agentName: node.data.agentId == null ? undefined : agents.get(node.data.agentId),
            },
          },
    ),
    edges: graph.edges.map(flowEdge),
  };
}

export function fromFlow(nodes: Node[], edges: FlowEdge[]): WorkflowGraph {
  return {
    nodes: nodes.map((node): GraphNode => {
      const position = { x: Math.round(node.position.x), y: Math.round(node.position.y) };
      if (node.type === 'trigger') {
        return {
          id: node.id,
          type: 'trigger',
          position,
          data: (node as WorkflowTriggerNodeType).data,
        };
      }
      const { name, agentId, task } = (node as WorkflowStepNodeType).data;
      return { id: node.id, type: 'step', position, data: { name, agentId, task } };
    }),
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      kind: edge.data?.kind ?? 'next',
      ...(edge.data?.maxRounds ? { maxRounds: edge.data.maxRounds } : {}),
    })),
  };
}

// The status of each step in a run: its last round's.
export function stepStatuses(steps: { nodeId: string; status: StepStatus }[]) {
  const out = new Map<string, StepStatus>();
  for (const step of steps) out.set(step.nodeId, step.status);
  return out;
}

export function newNodeId(prefix: string, nodes: Node[]): string {
  let i = nodes.length + 1;
  while (nodes.some((node) => node.id === `${prefix}-${i}`)) i++;
  return `${prefix}-${i}`;
}

const COLUMN = 280;
const ROW = 120;

// Where a new node goes: a step to the right of every node, a trigger under the others,
// so it never lands on top of one.
export function freeSpot(type: 'trigger' | 'step', nodes: Node[]): { x: number; y: number } {
  if (nodes.length === 0) return { x: 0, y: 0 };
  if (type === 'step') {
    const right = Math.max(...nodes.map((n) => n.position.x));
    const top = Math.min(...nodes.map((n) => n.position.y));
    return { x: right + COLUMN, y: top };
  }
  const triggers = nodes.filter((n) => n.type === 'trigger');
  if (triggers.length === 0)
    return { x: Math.min(...nodes.map((n) => n.position.x)) - COLUMN, y: 0 };
  return {
    x: Math.min(...triggers.map((n) => n.position.x)),
    y: Math.max(...triggers.map((n) => n.position.y)) + ROW,
  };
}
