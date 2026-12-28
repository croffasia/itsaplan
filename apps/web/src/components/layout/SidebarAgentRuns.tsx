import { HistoryIcon } from '@animateicons/react/lucide/history-icon';
import { useIconHover } from '@animateicons/react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useHasAgents } from '@/hooks/useHasAgents';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useRunListQuery } from '@/services/runnerQueue.service';
import { AI_TEAM_SPACE } from '@/utils/homeSections';
import { SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import SidebarAgentRunItem from '@/components/layout/SidebarAgentRunItem';
import SidebarFoldingGroup from '@/components/layout/SidebarFoldingGroup';
import { useProjectGroupOpen } from './hooks/useProjectGroupOpen';

const RUNNING_SIZE = 5;
const RECENT_SIZE = 3;

// The Agent sessions group of the AI Team panel. A run opens in the agents panel, which on a
// project page holds that project's runs alone, so there the group lists only them. A caller who
// may not read the runs gets no group, nor does a workspace with no agent and no run.
export default function SidebarAgentRuns() {
  const t = useTranslations('nav');
  const { onOpenRuns } = useShell();
  const { ref, triggerProps } = useIconHover();
  const { projectKey } = useShellRoute();
  const fold = useProjectGroupOpen(`${AI_TEAM_SPACE}-agent-runs`);
  const active = useRunListQuery(projectKey, 'active', RUNNING_SIZE).data;
  const finished = useRunListQuery(projectKey, 'finished', RECENT_SIZE).data;
  const none = active?.length === 0 && finished?.length === 0;
  const hasAgents = useHasAgents(none);
  if (!active || !finished || (none && !hasAgents)) return null;
  // A waiting run has no work to show yet.
  const running = active.filter((run) => run.executionState === 'running');
  // The two lists refetch apart, so a run that just ended can be in both for a moment.
  const ended = finished.filter((run) => !running.some((other) => other.id === run.id));
  const runs = [...running, ...ended];

  return (
    <SidebarFoldingGroup label={t('agentRuns')} className="py-0" {...fold}>
      {runs.map((run) => (
        <SidebarAgentRunItem key={run.id} run={run} />
      ))}
      <SidebarMenuItem>
        <SidebarMenuButton
          onClick={() => onOpenRuns(null)}
          tooltip={t('allRuns')}
          {...triggerProps}
        >
          <HistoryIcon ref={ref} size={16} className="shrink-0" />
          <span>{t('allRuns')}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarFoldingGroup>
  );
}
