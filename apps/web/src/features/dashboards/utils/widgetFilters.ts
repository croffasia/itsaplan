import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { DashboardLayout } from '@/utils/dashboardWidgets';
import type { FilterSet } from '@/utils/filters';

// The layout with the filter of each widget changed by `change`, one of sameNameFilters.
export function mapWidgetFilters(
  layout: DashboardLayout,
  project: ProjectDetail | null,
  change: (filters: FilterSet, project: ProjectDetail | null) => FilterSet,
): DashboardLayout {
  return layout.map((widget) =>
    widget.config?.filters
      ? { ...widget, config: { ...widget.config, filters: change(widget.config.filters, project) } }
      : widget,
  );
}
