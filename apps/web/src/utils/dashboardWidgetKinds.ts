import type { ComponentType, ReactNode } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { ProFeature, ProPlan } from '@/utils/app';
import { projectFeatures } from '@/utils/projectFeatures';
import type {
  WidgetConfig,
  WidgetDefaults,
  WidgetInstance,
  WidgetType,
} from '@/utils/dashboardWidgets';

export interface WidgetBodyProps {
  widget: WidgetInstance;
  // The dashboard's project; on a Home dashboard, its projects merged into one.
  project: ProjectDetail;
  // Given in edit mode, to a body that changes its own settings in place.
  onConfigChange?: (config: WidgetConfig) => void;
}

export interface WidgetSettingsProps extends WidgetBodyProps {
  onConfigChange: (config: WidgetConfig) => void;
}

// One kind of widget a dashboard offers. Its label and description are messages under
// `dashboards.widgets.<type>`, its group's name under `dashboards.widgetGroups.<group>`. The
// hosted build and Pro add kinds of their own through useDashboardWidgets in `@/cloud`.
export interface WidgetKind extends WidgetDefaults {
  type: WidgetType;
  // `issues`, `cycles`, `initiatives`, `reports`, `agents`, `other`, or a group of the
  // build's own, listed after those.
  group: string;
  // A small drawing of what it shows, for the add panel.
  preview: ReactNode;
  // Left out of a locked kind. A chart that fills the body marks its ChartContainer `data-fill`,
  // so it has a height of its own in a widget whose height follows its content.
  Body?: ComponentType<WidgetBodyProps>;
  Settings?: ComponentType<WidgetSettingsProps>;
  // Whether the header offers the settings; by default whenever there are some.
  hasSettings?: (project: ProjectDetail) => boolean;
  // Offered on a project's dashboards only, or on Home ones only; on both when left out.
  where?: 'project' | 'home';
  // The project section it reads, offered only where that is on.
  needs?: 'cycles' | 'initiatives';
  // Shown in the add panel with the plans that have it, and taken by no dashboard. A saved
  // widget of it says so in place of its body. `lockedPlan` is the plan, when it is above the
  // feature's.
  locked?: ProFeature;
  lockedPlan?: ProPlan;
}

// The order of the add panel's sections. A group not listed comes after them.
export const WIDGET_GROUP_ORDER = ['issues', 'cycles', 'initiatives', 'reports', 'agents', 'other'];

// The kinds the add panel offers on the dashboard of `project`: on a project's or a Home one,
// where the section each reads is on.
export function offeredKinds(kinds: WidgetKind[], project: ProjectDetail): WidgetKind[] {
  const home = project.merged != null;
  const features = projectFeatures(project.project, home);
  return kinds.filter(
    (kind) =>
      (kind.where == null || (kind.where === 'home') === home) &&
      (kind.needs == null || features[kind.needs]),
  );
}
