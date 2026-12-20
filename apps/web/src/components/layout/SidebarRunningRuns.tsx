import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useSidebarFlyoutSide } from '@/hooks/useSidebarSide';
import { useRunningRunListQuery } from '@/services/runnerQueue.service';
import { splitProjectRef } from '@/utils/paths';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import AgentMark from '@/components/common/agent-chat/AgentMark';

// The Running now group of the AI Team panel: the agents working now and the issue of each run.
// A run opens in the agents panel, which on a project page holds that project's runs alone, so
// there the group lists only them.
export default function SidebarRunningRuns() {
  const t = useTranslations('nav');
  const { onOpenRuns } = useShell();
  const side = useSidebarFlyoutSide();
  const folded = useSidebar().state === 'collapsed';
  const runs = useRunningRunListQuery(useShellRoute().projectKey).data ?? [];
  if (runs.length === 0) return null;

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t('runningNow')}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {runs.map((run) => (
            <SidebarMenuItem key={run.id}>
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
                  <AgentMark
                    name={run.agentName}
                    image={run.agentImage}
                    className="size-5 text-[10px]"
                  />
                  <span className="absolute -end-0.5 -bottom-0.5 size-2 rounded-full bg-emerald-500 ring-2 ring-sidebar motion-safe:animate-pulse" />
                </span>
                <span dir="auto" className="truncate">
                  {run.agentName}
                </span>
                {run.sequenceNumber != null && (
                  <span
                    dir="ltr"
                    className="ms-auto shrink-0 font-mono text-[10px] tracking-wider text-muted-foreground uppercase"
                  >
                    {splitProjectRef(run.projectRef).key}-{run.sequenceNumber}
                  </span>
                )}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
