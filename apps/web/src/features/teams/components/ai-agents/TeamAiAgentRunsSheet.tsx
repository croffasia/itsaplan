import type { AiAgent } from '@/lib/api/endpoints/agents';
import { useTranslations } from 'next-intl';
import SheetBar, { SHEET_CLASS } from '@/components/common/overlay/SheetBar';
import { cn } from '@/lib/utils';
import { Sheet, SheetContent, SheetDescription } from '@/components/ui/sheet';
import TeamAiAgentRunsList from './TeamAiAgentRunsList';

export function TeamAiAgentRunsSheet({
  agent,
  onClose,
}: {
  agent: AiAgent | null;
  onClose: () => void;
}) {
  const t = useTranslations('teams.agents');
  return (
    <Sheet open={agent != null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className={cn(SHEET_CLASS, 'w-full sm:max-w-xl')}>
        <SheetBar title={t('runHistory')} />
        <SheetDescription className="truncate border-b px-6 py-3">
          {agent && t('runsSubtitle', { username: agent.username })}
        </SheetDescription>
        {agent && <TeamAiAgentRunsList agentId={agent.id} external={agent.kind === 'external'} />}
      </SheetContent>
    </Sheet>
  );
}
