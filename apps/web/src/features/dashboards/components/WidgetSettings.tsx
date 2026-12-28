import type { WidgetConfig, WidgetInstance, WidgetType } from '@/utils/dashboardWidgets';
import StatWidgetSettings from './widgets/StatWidgetSettings';
import BreakdownWidgetSettings from './widgets/BreakdownWidgetSettings';
import ThroughputWidgetSettings from './widgets/ThroughputWidgetSettings';
import BurnupWidgetSettings from './widgets/BurnupWidgetSettings';
import PulseWidgetSettings from './widgets/PulseWidgetSettings';
import RecentIssuesWidgetSettings from './widgets/RecentIssuesWidgetSettings';
import ActivityFeedWidgetSettings from './widgets/ActivityFeedWidgetSettings';
import AgentRunsWidgetSettings from './widgets/AgentRunsWidgetSettings';
import CycleProjectSelect from './widgets/CycleProjectSelect';
import WidgetDaysSettings from './widgets/WidgetDaysSettings';

const CYCLE_WIDGETS: WidgetType[] = ['velocity', 'cycle_people', 'cycle_time'];

// Whether the header shows its settings button, so the popover is never empty. A cycle widget
// only takes the project it shows, on a Home dashboard, which counts `several`.
export function hasWidgetSettings(type: WidgetType, several: boolean): boolean {
  if (CYCLE_WIDGETS.includes(type)) return several;
  return type !== 'agent_workload';
}

// The settings controls for a given type, shown in the widget's header popover
// while editing. Config changes flow back through onConfigChange (merged into the
// widget).
export default function WidgetSettings({
  widget,
  onConfigChange,
}: {
  widget: WidgetInstance;
  onConfigChange: (config: WidgetConfig) => void;
}) {
  const config = widget.config ?? {};
  switch (widget.type) {
    case 'stat':
      return <StatWidgetSettings config={config} onConfigChange={onConfigChange} />;
    case 'breakdown':
      return <BreakdownWidgetSettings config={config} onConfigChange={onConfigChange} />;
    case 'throughput':
      return <ThroughputWidgetSettings config={config} onConfigChange={onConfigChange} />;
    case 'burnup':
      return <BurnupWidgetSettings config={config} onConfigChange={onConfigChange} />;
    case 'pulse':
      return <PulseWidgetSettings config={config} onConfigChange={onConfigChange} />;
    case 'recent_issues':
      return <RecentIssuesWidgetSettings config={config} onConfigChange={onConfigChange} />;
    case 'activity_feed':
      return <ActivityFeedWidgetSettings config={config} onConfigChange={onConfigChange} />;
    case 'agent_runs':
      return <AgentRunsWidgetSettings config={config} onConfigChange={onConfigChange} />;
    case 'agent_health':
    case 'webhook_health':
      return <WidgetDaysSettings config={config} onConfigChange={onConfigChange} />;
    case 'velocity':
    case 'cycle_people':
    case 'cycle_time':
      return <CycleProjectSelect config={config} onConfigChange={onConfigChange} />;
    default:
      return null;
  }
}
