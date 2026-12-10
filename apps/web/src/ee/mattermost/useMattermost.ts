import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/core/client';

export const MATTERMOST_EVENTS = [
  'issue.created',
  'issue.updated',
  'issue.deleted',
  'issue.assigned',
  'issue.state_changed',
  'issue.label_changed',
  'issue.link_changed',
  'comment.created',
  'comment.updated',
  'agent_run.finished',
] as const;
export type MattermostEvent = (typeof MATTERMOST_EVENTS)[number];

export const DEFAULT_EVENTS: MattermostEvent[] = [
  'issue.created',
  'issue.state_changed',
  'comment.created',
];

export interface MattermostLink {
  id: number;
  projectId: number;
  projectName: string;
  channelId: string;
  channelName: string;
  events: MattermostEvent[];
  createdAt: string;
}

export interface MattermostSettings {
  connection: {
    serverUrl: string;
    botUsername: string;
    matchByEmail: boolean;
    adminUsername: string | null;
    updatedAt: string;
  } | null;
  instance: { serverUrl: string; botUsername: string } | null;
  links: MattermostLink[];
  projects: { id: number; name: string; teamName: string }[];
}

const key = (workspaceId: number) => ['workspace', workspaceId, 'mattermost'] as const;
const base = (workspaceId: number) => `/workspaces/${workspaceId}/mattermost`;

export function useMattermost(workspaceId: number) {
  return useQuery({
    queryKey: key(workspaceId),
    queryFn: () => request<MattermostSettings>(base(workspaceId)),
  });
}

export function useMattermostChannels(workspaceId: number, enabled: boolean) {
  return useQuery({
    queryKey: [...key(workspaceId), 'channels'],
    queryFn: () => request<{ id: string; name: string }[]>(`${base(workspaceId)}/channels`),
    enabled,
  });
}

function useInvalidate(workspaceId: number) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: key(workspaceId) });
}

export function useConnectMattermost(workspaceId: number) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (body: {
      serverUrl: string;
      token?: string;
      adminToken?: string | null;
      matchByEmail: boolean;
    }) =>
      request<MattermostSettings>(base(workspaceId), {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    onSuccess: invalidate,
  });
}

export function useDisconnectMattermost(workspaceId: number) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: () => request<void>(base(workspaceId), { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useAddMattermostLink(workspaceId: number) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (body: { projectId: number; channelId: string; events: MattermostEvent[] }) =>
      request<MattermostLink>(`${base(workspaceId)}/links`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: invalidate,
  });
}

export function useUpdateMattermostLink(workspaceId: number) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: ({ id, events }: { id: number; events: MattermostEvent[] }) =>
      request<MattermostLink>(`${base(workspaceId)}/links/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ events }),
      }),
    onSuccess: invalidate,
  });
}

export function useRemoveMattermostLink(workspaceId: number) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (id: number) =>
      request<void>(`${base(workspaceId)}/links/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export interface InstanceMattermost {
  serverUrl: string;
  botUsername: string;
  matchByEmail: boolean;
  updatedAt: string;
}

const instanceKey = ['god', 'mattermost'] as const;

export function useInstanceMattermost() {
  return useQuery({
    queryKey: instanceKey,
    queryFn: () => request<InstanceMattermost | null>('/god/mattermost'),
  });
}

export function useSetInstanceMattermost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { serverUrl: string; token?: string; matchByEmail: boolean }) =>
      request<InstanceMattermost | null>('/god/mattermost', {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['god', 'mattermost'] }),
  });
}

export function useDeleteInstanceMattermost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => request<void>('/god/mattermost', { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['god', 'mattermost'] }),
  });
}

export interface MattermostAgentBots {
  bots: { agentId: number; agentName: string; botUsername: string | null }[];
  failed: { agent: string; error: string }[];
}

export function useMattermostAgents(workspaceId: number) {
  return useQuery({
    queryKey: [...key(workspaceId), 'agents'],
    queryFn: () => request<MattermostAgentBots>(`${base(workspaceId)}/agents`),
  });
}

export function useSyncMattermostAgents(workspaceId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      request<MattermostAgentBots>(`${base(workspaceId)}/agents/sync`, { method: 'POST' }),
    onSuccess: (data) => qc.setQueryData([...key(workspaceId), 'agents'], data),
  });
}
