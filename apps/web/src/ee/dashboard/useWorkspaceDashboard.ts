import { useQuery } from '@tanstack/react-query';
import { request } from '@/lib/api/core/client';

export interface DayCount {
  day: string;
  count: number;
}

export interface WorkspaceDashboard {
  summary: {
    teams: number;
    projects: number;
    people: number;
    agents: number;
    openIssues: number;
    storageBytes: number;
  };
  agents: {
    runs: number;
    failed: number;
    days: DayCount[];
    top: { id: number; name: string; teamName: string; runs: number }[];
  };
  schedules: {
    id: number;
    name: string;
    agentName: string;
    projectKey: string;
    nextRunAt: string | null;
  }[];
  time: {
    minutes: number;
    people: number;
    days: DayCount[];
    top: { userId: string; name: string; minutes: number }[];
  };
  flow: { created: number; closed: number };
  projects: { id: number; key: string; name: string; teamName: string; changes: number }[];
  teams: { id: number; name: string; changes: number }[];
}

export function useWorkspaceDashboard(workspaceId: number) {
  return useQuery({
    queryKey: ['workspace', workspaceId, 'dashboard'],
    queryFn: () => request<WorkspaceDashboard>(`/workspaces/${workspaceId}/dashboard`),
  });
}
