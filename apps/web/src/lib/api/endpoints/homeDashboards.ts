import type { DashboardLayout } from '@/utils/dashboardWidgets';
import type { ProjectSources } from '@/utils/projectSources';
import { request } from '@/lib/api/core/client';

// A dashboard under Home: its widgets count several projects of one workspace together, each
// person the ones whose dashboards they may read. A private one is seen by its owner alone, a
// shared one by whoever reads the dashboards of one of its projects.
export interface HomeDashboard extends ProjectSources {
  id: number;
  workspaceId: number;
  name: string;
  layout: DashboardLayout;
  isPrivate: boolean;
  createdAt: string;
}

export interface NewHomeDashboardInput extends ProjectSources {
  name: string;
  layout?: DashboardLayout;
  isPrivate?: boolean;
}

export type HomeDashboardPatch = Partial<NewHomeDashboardInput>;

export const listHomeDashboards = () => request<HomeDashboard[]>('/home-dashboards');

export const createHomeDashboard = (input: NewHomeDashboardInput) =>
  request<HomeDashboard>('/home-dashboards', { method: 'POST', body: JSON.stringify(input) });

export const updateHomeDashboard = (dashboardId: number, patch: HomeDashboardPatch) =>
  request<HomeDashboard>(`/home-dashboards/${dashboardId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const deleteHomeDashboard = (dashboardId: number) =>
  request<void>(`/home-dashboards/${dashboardId}`, { method: 'DELETE' });
