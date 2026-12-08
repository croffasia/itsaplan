import { HttpError } from '#shared/lib';
import type { StepNode, TriggerNode, WorkflowGraph } from './model';

type Edge = WorkflowGraph['edges'][number];

export const DEFAULT_MAX_ROUNDS = 3;

export const isTrigger = (node: WorkflowGraph['nodes'][number]): node is TriggerNode =>
  node.type === 'trigger';
export const isStep = (node: WorkflowGraph['nodes'][number]): node is StepNode =>
  node.type === 'step';

export function emptyGraph(): WorkflowGraph {
  return {
    nodes: [
      {
        id: 'trigger-1',
        type: 'trigger',
        position: { x: 0, y: 0 },
        data: { name: 'Run by hand', trigger: 'manual' },
      },
    ],
    edges: [],
  };
}

export function nextOf(graph: WorkflowGraph, nodeId: string): StepNode | null {
  const edge = graph.edges.find((e) => e.kind === 'next' && e.source === nodeId);
  const node = edge && graph.nodes.find((n) => n.id === edge.target);
  return node && isStep(node) ? node : null;
}

export function backEdgesOf(graph: WorkflowGraph, nodeId: string): (Edge & { step: StepNode })[] {
  return graph.edges.flatMap((edge) => {
    if (edge.kind !== 'back' || edge.source !== nodeId) return [];
    const step = graph.nodes.find((n) => n.id === edge.target);
    return step && isStep(step) ? [{ ...edge, step }] : [];
  });
}

// The steps before `nodeId` on its 'next' edges, which a send back may return the work to.
function upstream(graph: WorkflowGraph, nodeId: string): Set<string> {
  const seen = new Set<string>();
  const queue = [nodeId];
  while (queue.length > 0) {
    const at = queue.pop()!;
    for (const edge of graph.edges) {
      if (edge.kind === 'next' && edge.target === at && !seen.has(edge.source)) {
        seen.add(edge.source);
        queue.push(edge.source);
      }
    }
  }
  return seen;
}

// A saved graph: trigger and step ids unique, every edge between two of its nodes, one way
// out of each node, no loop on 'next' edges, and a send back only to an earlier step. A
// step without an agent or task is kept as a draft and stops a run that reaches it.
export function checkGraph(graph: WorkflowGraph): void {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  if (byId.size !== graph.nodes.length) throw new HttpError(400, 'Node ids must be unique');
  const out = new Set<string>();
  const into = new Set<string>();
  for (const edge of graph.edges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source || !target) throw new HttpError(400, 'An edge names a node the graph lacks');
    if (!isStep(target)) throw new HttpError(400, 'An edge must end at a step');
    if (edge.source === edge.target) throw new HttpError(400, 'A step cannot lead to itself');
    if (edge.kind === 'back') {
      if (!isStep(source)) throw new HttpError(400, 'Only a step sends work back');
      continue;
    }
    if (out.has(edge.source)) throw new HttpError(400, 'A node leads to one step only');
    out.add(edge.source);
    if (isTrigger(source)) into.add(edge.target);
  }
  for (const node of graph.nodes) {
    if (isStep(node) && upstream(graph, node.id).has(node.id)) {
      throw new HttpError(400, 'The steps cannot form a loop; use a send back instead');
    }
  }
  for (const edge of graph.edges) {
    if (edge.kind === 'back' && !upstream(graph, edge.source).has(edge.target)) {
      throw new HttpError(400, 'A step sends work back only to a step before it');
    }
  }
  const backs = new Set<string>();
  for (const edge of graph.edges.filter((e) => e.kind === 'back')) {
    const key = `${edge.source}>${edge.target}`;
    if (backs.has(key)) throw new HttpError(400, 'Two send backs join the same steps');
    backs.add(key);
  }
  for (const node of graph.nodes.filter(isTrigger)) {
    const data = node.data;
    if (data.trigger === 'schedule' && !data.cron?.trim()) {
      throw new HttpError(400, 'A schedule trigger needs a cron');
    }
    if (data.trigger === 'issue_event' && !data.events?.length) {
      throw new HttpError(400, 'An issue event trigger needs at least one event');
    }
  }
}

const SEND_BACK = /^\s*SEND BACK(?:\s*:\s*(.+?))?\s*$/i;

// An answer whose first line is `SEND BACK` or `SEND BACK: <step name>` returns the work; the
// rest of it is the notes.
export function readSendBack(output: string): { target: string | null; notes: string } | null {
  const [first, ...rest] = output.trimStart().split('\n');
  const match = SEND_BACK.exec(first ?? '');
  if (!match) return null;
  return { target: match[1]?.trim() || null, notes: rest.join('\n').trim() };
}
