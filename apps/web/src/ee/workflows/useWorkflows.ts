import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/core/client';
import { nextPageParam, type Page } from '@/lib/api/core/paging';

export type TriggerType = 'manual' | 'schedule' | 'issue_event' | 'webhook';

export const ISSUE_EVENTS = [
  'issue.created',
  'issue.updated',
  'issue.assigned',
  'issue.state_changed',
  'issue.label_changed',
  'comment.created',
] as const;
export type IssueEvent = (typeof ISSUE_EVENTS)[number];

// Type aliases, not interfaces: React Flow's node data needs an index signature.
export type TriggerData = {
  name: string;
  trigger: TriggerType;
  cron?: string;
  events?: IssueEvent[];
  webhookToken?: string;
};

export type StepData = {
  name: string;
  agentId: number | null;
  task: string;
};

type Position = { x: number; y: number };

export type GraphNode =
  | { id: string; type: 'trigger'; position: Position; data: TriggerData }
  | { id: string; type: 'step'; position: Position; data: StepData };

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: 'next' | 'back';
  maxRounds?: number;
}

export interface WorkflowGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface Workflow {
  id: number;
  name: string;
  status: 'active' | 'paused';
  graph: WorkflowGraph;
}

export type RunStatus = 'running' | 'success' | 'failed' | 'canceled';
export type StepStatus = RunStatus | 'sent_back';

export interface WorkflowRun {
  id: number;
  status: RunStatus;
  triggerNodeId: string;
  triggerType: TriggerType;
  issueId: number | null;
  issueIdentifier: string | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface WorkflowRunStep {
  id: number;
  nodeId: string;
  name: string;
  agentId: number | null;
  agentName: string | null;
  round: number;
  status: StepStatus;
  agentRunId: number | null;
  task: string;
  input: string;
  notes: string | null;
  output: string | null;
  error: string | null;
  inputTokens: number;
  outputTokens: number;
  cost: number | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface WorkflowRunDetail extends WorkflowRun {
  input: string;
  steps: WorkflowRunStep[];
}

const base = (projectKey: string) => `/projects/${projectKey}/agent-workflows`;

export const workflowKeys = {
  all: (projectKey: string) => ['agent-workflows', projectKey] as const,
  one: (projectKey: string, id: number) => ['agent-workflows', projectKey, id] as const,
  runs: (projectKey: string, id: number) => ['agent-workflows', projectKey, id, 'runs'] as const,
  run: (projectKey: string, id: number, runId: number) =>
    ['agent-workflows', projectKey, id, 'runs', runId] as const,
};

export type WorkflowSummary = Pick<Workflow, 'id' | 'name' | 'status'> & {
  triggers: TriggerType[];
  stepCount: number;
  lastRun: { status: RunStatus; createdAt: string } | null;
  updatedAt: string;
};

export function useWorkflows(projectKey: string) {
  return useQuery({
    queryKey: workflowKeys.all(projectKey),
    queryFn: () => request<WorkflowSummary[]>(base(projectKey)),
  });
}

export function useWorkflow(projectKey: string, id: number | null) {
  return useQuery({
    queryKey: workflowKeys.one(projectKey, id ?? 0),
    queryFn: () => request<Workflow>(`${base(projectKey)}/${id}`),
    enabled: id != null,
  });
}

// Newest first, one page at a time.
export function useWorkflowRuns(projectKey: string, id: number | null) {
  return useInfiniteQuery({
    queryKey: workflowKeys.runs(projectKey, id ?? 0),
    queryFn: ({ pageParam }) =>
      request<Page<WorkflowRun>>(`${base(projectKey)}/${id}/runs?page=${pageParam}&pageSize=50`),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    enabled: id != null,
  });
}

export function useWorkflowRun(projectKey: string, id: number | null, runId: number | null) {
  return useQuery({
    queryKey: workflowKeys.run(projectKey, id ?? 0, runId ?? 0),
    queryFn: () => request<WorkflowRunDetail>(`${base(projectKey)}/${id}/runs/${runId}`),
    enabled: id != null && runId != null,
  });
}

export function useCreateWorkflow(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Pick<Workflow, 'name' | 'graph'>) =>
      request<Workflow>(base(projectKey), { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: workflowKeys.all(projectKey) }),
  });
}

export function useUpdateWorkflow(projectKey: string, id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<Pick<Workflow, 'name' | 'status' | 'graph'>>) =>
      request<Workflow>(`${base(projectKey)}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: (data) => {
      qc.setQueryData(workflowKeys.one(projectKey, id), data);
      void qc.invalidateQueries({ queryKey: workflowKeys.all(projectKey), exact: true });
    },
  });
}

export function useDeleteWorkflow(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => request<void>(`${base(projectKey)}/${id}`, { method: 'DELETE' }),
    // The deleted workflow's own queries are dropped, not refetched into a 404.
    onSuccess: (_, id) => {
      qc.removeQueries({ queryKey: workflowKeys.one(projectKey, id) });
      qc.setQueryData<WorkflowSummary[]>(workflowKeys.all(projectKey), (list) =>
        list?.filter((one) => one.id !== id),
      );
      void qc.invalidateQueries({ queryKey: workflowKeys.all(projectKey), exact: true });
    },
  });
}

export function useStartWorkflow(projectKey: string, id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { triggerNodeId?: string; input?: string }) =>
      request<{ runId: number }>(`${base(projectKey)}/${id}/runs`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: workflowKeys.runs(projectKey, id) }),
  });
}

export function useCancelWorkflowRun(projectKey: string, id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (runId: number) =>
      request<void>(`${base(projectKey)}/${id}/runs/${runId}/cancel`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: workflowKeys.runs(projectKey, id) }),
  });
}
