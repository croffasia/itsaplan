import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WidgetInstance } from '@/utils/dashboardWidgets';
import { noCycleTimeReason } from '@/utils/cycleReport';
import CycleBurnup from '@/components/common/cycle-report/CycleBurnup';
import CycleBreakdown from '@/components/common/cycle-report/CycleBreakdown';
import CycleTimeInColumns from '@/components/common/cycle-report/CycleTimeInColumns';
import { analyticsSource } from '../utils/analyticsSource';
import StatWidget from './widgets/StatWidget';
import BreakdownWidget from './widgets/BreakdownWidget';
import ThroughputWidget from './widgets/ThroughputWidget';
import BurnupWidget from './widgets/BurnupWidget';
import PulseWidget from './widgets/PulseWidget';
import RecentIssuesWidget from './widgets/RecentIssuesWidget';
import ActivityFeedWidget from './widgets/ActivityFeedWidget';
import AgentRunsWidget from './widgets/AgentRunsWidget';
import AgentHealthWidget from './widgets/AgentHealthWidget';
import WebhookHealthWidget from './widgets/WebhookHealthWidget';
import AgentWorkloadWidget from './widgets/AgentWorkloadWidget';
import ActiveCycleWidget from './widgets/ActiveCycleWidget';
import CycleProjectWidget from './widgets/CycleProjectWidget';
import CycleReportWidget from './widgets/CycleReportWidget';
import VelocityWidget from './widgets/VelocityWidget';
import WidgetEmpty from './widgets/WidgetEmpty';

// The widget body for a given type. Each widget reads its own config and analytics
// query and renders a static view; its config is edited through WidgetSettings. A
// widget on the current cycle always follows whichever cycle is active now, in one
// project: on a Home dashboard, whose `project` is several merged, the one it is set to.
export default function WidgetBody({
  widget,
  project,
}: {
  widget: WidgetInstance;
  project: ProjectDetail;
}) {
  const t = useTranslations('cycles.report');
  const config = widget.config ?? {};
  const source = analyticsSource(project);
  const activeCycle = (body: (cycle: Cycle, own: ProjectDetail) => ReactNode) => (
    <CycleProjectWidget project={project} projectId={config.projectId}>
      {(own) => <ActiveCycleWidget project={own}>{(cycle) => body(cycle, own)}</ActiveCycleWidget>}
    </CycleProjectWidget>
  );
  switch (widget.type) {
    case 'stat':
      return <StatWidget config={config} />;
    case 'breakdown':
      return config.currentCycle ? (
        activeCycle((cycle, own) => (
          <BreakdownWidget source={analyticsSource(own)} config={config} cycle={cycle} />
        ))
      ) : (
        <BreakdownWidget source={source} config={config} />
      );
    case 'throughput':
      return <ThroughputWidget source={source} config={config} />;
    case 'burnup':
      return config.currentCycle ? (
        activeCycle((cycle, own) => (
          <CycleReportWidget cycle={cycle}>
            {(report) => (
              <CycleBurnup project={own} cycle={cycle} report={report} hideHeading fill />
            )}
          </CycleReportWidget>
        ))
      ) : (
        <BurnupWidget source={source} config={config} />
      );
    case 'pulse':
      return <PulseWidget source={source} config={config} />;
    case 'recent_issues':
      return <RecentIssuesWidget config={config} />;
    case 'activity_feed':
      return <ActivityFeedWidget source={source} project={project} config={config} />;
    case 'agent_runs':
      return <AgentRunsWidget source={source} project={project} config={config} />;
    case 'agent_health':
      return <AgentHealthWidget source={source} config={config} />;
    case 'webhook_health':
      return <WebhookHealthWidget source={source} config={config} />;
    case 'agent_workload':
      return <AgentWorkloadWidget source={source} />;
    case 'velocity':
      return (
        <CycleProjectWidget project={project} projectId={config.projectId}>
          {(own) => <VelocityWidget project={own} />}
        </CycleProjectWidget>
      );
    case 'cycle_people':
      return activeCycle((cycle, own) => (
        <CycleReportWidget cycle={cycle}>
          {(report) => <CycleBreakdown project={own} cycle={cycle} report={report} hideHeading />}
        </CycleReportWidget>
      ));
    case 'cycle_time':
      return activeCycle((cycle, own) => (
        <CycleReportWidget cycle={cycle}>
          {(report) =>
            report.timeInColumns.cycleTimeDays == null ? (
              <WidgetEmpty>{t(noCycleTimeReason(report))}</WidgetEmpty>
            ) : (
              <CycleTimeInColumns project={own} report={report} hideHeading />
            )
          }
        </CycleReportWidget>
      ));
    default:
      return null;
  }
}
