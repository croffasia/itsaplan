import type { AnalyticsSource } from '@/lib/api/endpoints/analytics';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';

// What the metrics of a dashboard count: its project, or every project of a Home dashboard.
export const analyticsSource = (project: ProjectDetail): AnalyticsSource =>
  project.merged
    ? { projectIds: project.merged.projects.map((p) => p.project.id) }
    : { projectKey: project.project.ref };
