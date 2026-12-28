'use client';

import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WidgetKind } from '@/utils/dashboardWidgetKinds';
import { WIDGET_PREVIEWS, type LockedWidgetType } from '@/features/dashboards/utils/widgetPreviews';

const locked = (
  type: LockedWidgetType,
  group: string,
  w: number,
  h: number,
  only: Pick<WidgetKind, 'where' | 'needs' | 'lockedPlan'> = {},
): WidgetKind => ({
  type,
  group,
  w,
  h,
  minH: h,
  config: {},
  preview: WIDGET_PREVIEWS[type],
  ...only,
  locked: 'dashboard-widgets',
});

// The report widgets Pro adds, listed locked.
const PREVIEWS: WidgetKind[] = [
  locked('report_figures', 'reports', 12, 3),
  locked('report_compare', 'reports', 12, 7, { where: 'home' }),
  locked('report_flow', 'reports', 6, 7),
  locked('report_cycle_time', 'reports', 6, 7),
  locked('report_stuck', 'reports', 6, 7),
  locked('report_time', 'reports', 6, 7),
  locked('report_table', 'reports', 6, 7),
  locked('report_forecast', 'reports', 6, 7, { lockedPlan: 'pro' }),
  locked('roadmap', 'initiatives', 12, 8, { needs: 'initiatives', lockedPlan: 'pro' }),
];

// A self-hosted instance offers the core's widgets, and the report widgets of Pro locked. The
// hosted build and Pro return them with kinds of their own; `project` is the dashboard's.
export default function useDashboardWidgets(
  core: WidgetKind[],
  _project: ProjectDetail,
): WidgetKind[] {
  return [...core, ...PREVIEWS];
}
