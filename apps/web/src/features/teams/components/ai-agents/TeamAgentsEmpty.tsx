import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import AgentsEmpty from '@/components/common/agent-chat/AgentsEmpty';
import { Button } from '@/components/ui/button';

// The agents of a team that has none, in its settings.
export default function TeamAgentsEmpty({
  canCreate,
  onCreate,
}: {
  canCreate: boolean;
  onCreate: () => void;
}) {
  const t = useTranslations('teams.agents');
  const tChat = useTranslations('aiChat');
  return (
    <AgentsEmpty>
      {canCreate ? (
        <Button size="sm" className="h-8 gap-1.5" onClick={onCreate}>
          <Plus className="size-3.5" />
          {tChat('createAgent')}
        </Button>
      ) : (
        <p className="text-muted-foreground">{t('emptyAsk')}</p>
      )}
    </AgentsEmpty>
  );
}
