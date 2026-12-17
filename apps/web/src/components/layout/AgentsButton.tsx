import { MessagesSquare } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { usePermissions } from '@/hooks/usePermissions';
import { useRunningRuns } from '@/hooks/useRunningRuns';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import WorkingCount from '@/components/common/WorkingCount';

// The header's way to the project's agents, with how many of their runs work now. On the
// home page (`home`) it is shown to whoever may chat with an agent in some project.
export default function AgentsButton({
  open,
  home,
  onToggle,
}: {
  open: boolean;
  home: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('nav');
  const { can } = usePermissions();
  // On the home pages the shell's project is the one the inbox focused, not the page's.
  const { project } = useShell();
  const running = useRunningRuns(home ? null : project, home);

  if (!home && !can('ai_agents', 'read')) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={open ? 'default' : 'outline'}
          className={cn(
            'h-8 min-w-8 gap-1.5 px-1.5 has-[>svg]:px-1.5',
            !open && 'text-muted-foreground',
          )}
          aria-pressed={open}
          onClick={onToggle}
        >
          <MessagesSquare />
          <span className="sr-only">{t('agentsPanel')}</span>
          <WorkingCount
            count={running}
            label={t('runningRuns', { count: running })}
            className="border-s border-current/25 ps-2 pe-0.5"
          />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{t('agentsPanel')}</TooltipContent>
    </Tooltip>
  );
}
