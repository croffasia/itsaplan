import { useDashboardWidgets } from '@/cloud';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { offeredKinds } from '@/utils/dashboardWidgetKinds';
import { CORE_WIDGETS } from '../utils/coreWidgets';

// The kinds of widget this build has, by type, and those the add panel offers on the
// dashboard of `project`.
export function useWidgetKinds(project: ProjectDetail) {
  const kinds = useDashboardWidgets(CORE_WIDGETS, project);
  return {
    byType: new Map(kinds.map((kind) => [kind.type, kind])),
    offered: offeredKinds(kinds, project),
  };
}
