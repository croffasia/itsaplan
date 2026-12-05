import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WidgetInstance } from '@/utils/dashboardWidgets';
import { noCycleTimeReason } from '@/utils/cycleReport';
import CycleBurnup from '@/components/common/cycle-report/CycleBurnup';
import CycleBreakdown from '@/components/common/cycle-report/CycleBreakdown';
import CycleTimeInColumns from '@/components/common/cycle-report/CycleTimeInColumns';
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
import CycleReportWidget from './widgets/CycleReportWidget';
import VelocityWidget from './widgets/VelocityWidget';
import WidgetEmpty from './widgets/WidgetEmpty';

// The widget body for a given type. Each widget reads its own config and analytics
// query and renders a static view; its config is edited through WidgetSettings. A
// widget on the current cycle always follows whichever cycle is active now.
export default function WidgetBody({
  widget,
  projectKey,
  project,
}: {
  widget: WidgetInstance;
  projectKey: string;
  project: ProjectDetail;
}) {
  const t = useTranslations('cycles.report');
  const config = widget.config ?? {};
  const activeCycle = (body: (cycle: Cycle) => ReactNode) => (
    <ActiveCycleWidget projectKey={projectKey} project={project}>
      {body}
    </ActiveCycleWidget>
  );
  switch (widget.type) {
    case 'stat':
      return <StatWidget config={config} />;
    case 'breakdown':
      return config.currentCycle ? (
        activeCycle((cycle) => (
          <BreakdownWidget projectKey={projectKey} config={config} cycle={cycle} />
        ))
      ) : (
        <BreakdownWidget projectKey={projectKey} config={config} />
      );
    case 'throughput':
      return <ThroughputWidget projectKey={projectKey} config={config} />;
    case 'burnup':
      return config.currentCycle ? (
        activeCycle((cycle) => (
          <CycleReportWidget cycle={cycle}>
            {(report) => (
              <CycleBurnup project={project} cycle={cycle} report={report} hideHeading fill />
            )}
          </CycleReportWidget>
        ))
      ) : (
        <BurnupWidget projectKey={projectKey} config={config} />
      );
    case 'pulse':
      return <PulseWidget projectKey={projectKey} config={config} />;
    case 'recent_issues':
      return <RecentIssuesWidget projectKey={projectKey} config={config} />;
    case 'activity_feed':
      return <ActivityFeedWidget projectKey={projectKey} project={project} config={config} />;
    case 'agent_runs':
      return <AgentRunsWidget projectKey={projectKey} config={config} />;
    case 'agent_health':
      return <AgentHealthWidget projectKey={projectKey} config={config} />;
    case 'webhook_health':
      return <WebhookHealthWidget projectKey={projectKey} config={config} />;
    case 'agent_workload':
      return <AgentWorkloadWidget projectKey={projectKey} />;
    case 'velocity':
      return <VelocityWidget projectKey={projectKey} project={project} />;
    case 'cycle_people':
      return activeCycle((cycle) => (
        <CycleReportWidget cycle={cycle}>
          {(report) => (
            <CycleBreakdown project={project} cycle={cycle} report={report} hideHeading />
          )}
        </CycleReportWidget>
      ));
    case 'cycle_time':
      return activeCycle((cycle) => (
        <CycleReportWidget cycle={cycle}>
          {(report) =>
            report.timeInColumns.cycleTimeDays == null ? (
              <WidgetEmpty>{t(noCycleTimeReason(report))}</WidgetEmpty>
            ) : (
              <CycleTimeInColumns project={project} cycle={cycle} report={report} hideHeading />
            )
          }
        </CycleReportWidget>
      ));
    default:
      return null;
  }
}
