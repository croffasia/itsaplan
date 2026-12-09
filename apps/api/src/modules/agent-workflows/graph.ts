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

// The steps a node hands its work to. More than one starts branches that run side by side.
export function nextOf(graph: WorkflowGraph, nodeId: string): StepNode[] {
  return graph.edges.flatMap((edge) => {
    if (edge.kind !== 'next' || edge.source !== nodeId) return [];
    const node = graph.nodes.find((n) => n.id === edge.target);
    return node && isStep(node) ? [node] : [];
  });
}

export function backEdgesOf(graph: WorkflowGraph, nodeId: string): (Edge & { step: StepNode })[] {
  return graph.edges.flatMap((edge) => {
    if (edge.kind !== 'back' || edge.source !== nodeId) return [];
    const step = graph.nodes.find((n) => n.id === edge.target);
    return step && isStep(step) ? [{ ...edge, step }] : [];
  });
}

// The nodes before (`up`) or after `nodeId` on its 'next' edges.
function reach(graph: WorkflowGraph, nodeId: string, up = true): Set<string> {
  const seen = new Set<string>();
  const queue = [nodeId];
  while (queue.length > 0) {
    const at = queue.pop()!;
    for (const edge of graph.edges) {
      if (edge.kind !== 'next') continue;
      const [from, to] = up ? [edge.target, edge.source] : [edge.source, edge.target];
      if (from === at && !seen.has(to)) {
        seen.add(to);
        queue.push(to);
      }
    }
  }
  return seen;
}

const upstream = (graph: WorkflowGraph, nodeId: string) => reach(graph, nodeId);

// A saved graph: trigger and step ids unique, every edge between two of its nodes, no loop on
// 'next' edges, each step reached one way only from a trigger, so it runs once per run, and a
// send back only to an earlier step on the same branch. A step without an agent or task is
// kept as a draft and stops a run that reaches it.
export function checkGraph(graph: WorkflowGraph): void {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  if (byId.size !== graph.nodes.length) throw new HttpError(400, 'Node ids must be unique');
  const nexts = new Set<string>();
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
    const key = `${edge.source}>${edge.target}`;
    if (nexts.has(key)) throw new HttpError(400, 'Two edges join the same nodes');
    nexts.add(key);
  }
  for (const node of graph.nodes) {
    if (isStep(node) && upstream(graph, node.id).has(node.id)) {
      throw new HttpError(400, 'The steps cannot form a loop; use a send back instead');
    }
  }
  for (const trigger of graph.nodes.filter(isTrigger)) {
    const seen = new Set<string>();
    const queue = [trigger.id];
    while (queue.length > 0) {
      for (const step of nextOf(graph, queue.pop()!)) {
        if (seen.has(step.id)) {
          throw new HttpError(400, 'A step can be reached one way only from a trigger');
        }
        seen.add(step.id);
        queue.push(step.id);
      }
    }
  }
  for (const edge of graph.edges) {
    if (edge.kind !== 'back') continue;
    const before = upstream(graph, edge.source);
    if (!before.has(edge.target)) {
      throw new HttpError(400, 'A step sends work back only to a step before it');
    }
    // The step sent back to runs again and hands its answer on to every step after it; with a
    // branch in between, the other branch would run a second time.
    const between = [
      edge.target,
      ...[...reach(graph, edge.target, false)].filter((id) => before.has(id)),
    ];
    if (between.some((id) => nextOf(graph, id).length > 1)) {
      throw new HttpError(400, 'A send back cannot cross a branch');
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
