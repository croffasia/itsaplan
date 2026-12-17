import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useRunningRunListQuery } from '@/services/runnerQueue.service';
import { splitProjectRef } from '@/utils/paths';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';

// The Running now group of the AI Team panel: the agents working now and the issue of each run.
// A run opens in the agents panel, which on a project page holds that project's runs alone, so
// there the group lists only them.
export default function SidebarRunningRuns() {
  const t = useTranslations('nav');
  const { onOpenRuns } = useShell();
  const runs = useRunningRunListQuery(useShellRoute().projectKey).data ?? [];
  if (runs.length === 0) return null;

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t('runningNow')}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {runs.map((run) => (
            <SidebarMenuItem key={run.id}>
              <SidebarMenuButton onClick={() => onOpenRuns(run.id)} tooltip={`@${run.username}`}>
                <span
                  aria-hidden
                  className="mx-1 size-2 shrink-0 rounded-full bg-emerald-500 motion-safe:animate-pulse"
                />
                <span dir="ltr" className="truncate">
                  @{run.username}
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
