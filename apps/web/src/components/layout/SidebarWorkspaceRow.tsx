import { useTranslations } from 'next-intl';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { useWorkspaceWaiting } from '@/cloud';
import { useInboxUnread } from '@/hooks/useInboxUnread';
import { cn } from '@/lib/utils';
import { countBadge } from '@/utils/countBadge';
import { Button } from '@/components/ui/button';
import WorkspaceMark from '@/components/common/WorkspaceMark';
import { workspaceRowClass } from './utils/workspaceTile';

// A workspace of the workspace menu. A `counted` one shows its unread count with what else waits
// in it (`useWorkspaceWaiting`); the one the page is in has its own in the sidebar.
export default function SidebarWorkspaceRow({
  workspace,
  active,
  counted,
  onPick,
}: {
  workspace: WorkspaceSummary;
  active: boolean;
  counted: boolean;
  onPick: () => void;
}) {
  const tw = useTranslations('teams.workspace');
  const t = useTranslations('nav.projectPicker');
  const unread =
    (useInboxUnread(counted ? { workspaceId: workspace.id } : null).data ?? 0) +
    useWorkspaceWaiting(counted ? workspace.slug : null);

  return (
    <Button
      variant="ghost"
      aria-current={active || undefined}
      onClick={onPick}
      className={cn(workspaceRowClass, !active && 'text-muted-foreground')}
    >
      <WorkspaceMark
        name={workspace.name}
        color={workspace.color}
        image={workspace.image}
        locked={workspace.locked}
        className="size-6 text-xs"
      />
      <span
        dir="auto"
        className={cn('min-w-0 flex-1 truncate text-start', active && 'font-semibold')}
      >
        {workspace.name}
      </span>
      {workspace.locked && <span className="sr-only">{tw('locked.badge')}</span>}
      {unread > 0 ? (
        <span
          className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary px-0.5 text-[10px] font-semibold text-primary-foreground tabular-nums"
          aria-label={t('waiting', { count: unread })}
        >
          {countBadge(unread)}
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
