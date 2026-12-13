import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { useInboxUnread } from '@/hooks/useInboxUnread';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { workspaceInitial, workspaceRowClass, workspaceTileStyle } from './utils/workspaceTile';

// A workspace of the list. One the page is not in shows the unread count of
// `unreadProjectIds`, its projects; the one it is in has its own in the sidebar.
export default function ProjectSwitcherNavWorkspace({
  workspace,
  active,
  unreadProjectIds,
  onPick,
}: {
  workspace: WorkspaceSummary;
  active: boolean;
  unreadProjectIds?: number[];
  onPick: () => void;
}) {
  const tw = useTranslations('teams.workspace');
  const t = useTranslations('nav.projectPicker');
  const unread = useInboxUnread(unreadProjectIds ?? []).data ?? 0;

  return (
    <Button
      variant="ghost"
      aria-current={active || undefined}
      onClick={onPick}
      className={cn(workspaceRowClass, !active && 'text-muted-foreground')}
    >
      <span
        aria-hidden
        className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-semibold text-muted-foreground"
        style={workspaceTileStyle(workspace.color)}
      >
        {workspaceInitial(workspace.name)}
      </span>
      <span
        dir="auto"
        className={cn('min-w-0 flex-1 truncate text-start', active && 'font-semibold')}
      >
        {workspace.name}
      </span>
      {workspace.locked && (
        <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label={tw('locked.badge')} />
      )}
      {unread > 0 ? (
        <span
          className="shrink-0 rounded-full bg-primary px-1.5 text-[11px] leading-[18px] font-medium text-primary-foreground tabular-nums"
          aria-label={t('unread', { count: unread })}
        >
          {unread}
        </span>
      ) : (
        active &&
        workspace.role && (
          <span className="shrink-0 text-xs text-muted-foreground">
            {tw(`roles.${workspace.role}`)}
          </span>
        )
      )}
    </Button>
  );
}
