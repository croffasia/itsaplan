import type { ReactNode } from 'react';
import { Plus, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePermissions } from '@/hooks/usePermissions';
import { useHotkeyLabel } from '@/context/useHotkeys';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import AgentsButton from '@/components/layout/AgentsButton';
import InterfaceMenu from '@/components/layout/InterfaceMenu';
import UserMenu from '@/components/layout/UserMenu';

// The slim header inside the sidebar inset, shared by the project view and the
// settings pages.
export default function AppHeader({
  title,
  hasProject,
  showAgents,
  onOpenCommand,
  onNewIssue,
  panelOpen,
  onTogglePanel,
}: {
  title: ReactNode;
  hasProject: boolean;
  showAgents: boolean;
  onOpenCommand: () => void;
  onNewIssue: () => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
}) {
  const t = useTranslations('nav');
  const { can } = usePermissions();
  const paletteKey = useHotkeyLabel('palette.toggle');
  const newIssueKey = useHotkeyLabel('issue.new');
  const canCreateIssue = hasProject && can('work_items', 'create');
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-divider px-2 sm:px-4">
      <SidebarTrigger className="text-muted-foreground" />
      <Separator orientation="vertical" className="me-1 h-4" />
      <div className="min-w-0 truncate text-sm font-medium">{title}</div>

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onOpenCommand}
            aria-label={t('searchHint', { key: paletteKey ?? '' })}
            className="ms-auto flex size-8 shrink-0 items-center justify-center rounded-md border text-sm text-subtle-foreground transition-colors hover:bg-accent sm:w-auto sm:max-w-xs sm:min-w-0 sm:flex-1 sm:shrink sm:justify-start sm:gap-2 sm:px-3"
          >
            <Search className="size-4 shrink-0" />
            <span className="hidden truncate sm:inline">{t('search')}</span>
            <kbd
              dir="ltr"
              className="ms-auto hidden rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] sm:inline"
            >
              {paletteKey}
            </kbd>
          </button>
        </TooltipTrigger>
        <TooltipContent>{t('searchHint', { key: paletteKey ?? '' })}</TooltipContent>
      </Tooltip>

      {canCreateIssue && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="size-8 shrink-0 text-muted-foreground"
              aria-label={t('newIssueHint', { key: newIssueKey ?? '' })}
              onClick={onNewIssue}
            >
              <Plus />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('newIssueHint', { key: newIssueKey ?? '' })}</TooltipContent>
        </Tooltip>
      )}

      {showAgents && <AgentsButton open={panelOpen} home={!hasProject} onToggle={onTogglePanel} />}

      <InterfaceMenu />
      <UserMenu />
    </header>
  );
}
