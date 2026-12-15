import { useTranslations } from 'next-intl';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import { useDeleteAiAgent } from '@/services/aiAgents.service';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { useAgentSection } from '../../context/agentSection';

// Asks before an agent of the section's team is deleted, and deletes it.
export function TeamAiAgentDeleteDialog({
  agent,
  onClose,
}: {
  agent: AiAgent;
  onClose: () => void;
}) {
  const t = useTranslations('teams.agents');
  const deleteAgent = useDeleteAiAgent(useAgentSection().teamId);

  return (
    <ConfirmDialog
      title={t('deleteTitle')}
      confirmLabel={t('delete')}
      onClose={onClose}
      onConfirm={async () => {
        await deleteAgent.mutateAsync(agent.id);
        onClose();
      }}
    >
      <p className="text-sm text-muted-foreground">
        {t.rich('deleteMessage', {
          name: agent.name,
          v: (chunks) => <span className="font-medium">{chunks}</span>,
        })}
      </p>
    </ConfirmDialog>
  );
}
