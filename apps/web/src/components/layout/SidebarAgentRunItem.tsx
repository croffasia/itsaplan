import { useTranslations } from 'next-intl';
import type { RunnerQueueRun } from '@/lib/api/endpoints/runnerQueue';
import { useShell } from '@/context/shellContext';
import { useSidebarFlyoutSide } from '@/hooks/useSidebarSide';
import { splitProjectRef } from '@/utils/paths';
import { SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import AgentMark from '@/components/common/agent-chat/AgentMark';
import AgentRunStateIcon from '@/components/common/agent-runs/AgentRunStateIcon';

export default function SidebarAgentRunItem({ run }: { run: RunnerQueueRun }) {
  const t = useTranslations('issue.agentRuns');
  const { onOpenRuns } = useShell();
  const side = useSidebarFlyoutSide();
  const folded = useSidebar().state === 'collapsed';
  const running = run.executionState === 'running';

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        onClick={() => onOpenRuns(run.id)}
        tooltip={{
          children: folded ? `${run.agentName} @${run.username}` : `@${run.username}`,
          dir: 'ltr',
          side,
          hidden: false,
        }}
      >
        <span aria-hidden className="relative flex shrink-0">
          <AgentMark name={run.agentName} image={run.agentImage} className="size-5 text-[10px]" />
          {running && (
            <span className="absolute -end-0.5 -bottom-0.5 size-2 rounded-full bg-emerald-500 ring-2 ring-sidebar motion-safe:animate-pulse" />
          )}
        </span>
        <span dir="auto" className="truncate">
          {run.agentName}
        </span>
        <span className="sr-only">{t(run.executionState)}</span>
        <span className="ms-auto flex shrink-0 items-center gap-1.5">
          {run.sequenceNumber != null && (
            <span
              dir="ltr"
              className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase"
            >
              {splitProjectRef(run.projectRef).key}-{run.sequenceNumber}
            </span>
          )}
          {!running && <AgentRunStateIcon run={run} className="size-3.5" />}
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
