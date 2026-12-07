import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import { Button } from '@/components/ui/button';

export default function ProjectSwitcherTeamEmpty({ onCreate }: { onCreate: (() => void) | null }) {
  const t = useTranslations('nav');

  return (
    <EmptyState
      title={t('noProjects')}
      description={t(
        onCreate ? 'projectPicker.teamEmptyHint' : 'projectPicker.teamEmptyReadOnlyHint',
      )}
    >
      {onCreate && (
        <Button size="sm" onClick={onCreate}>
          <Plus />
          {t('projectPicker.createProject')}
        </Button>
      )}
    </EmptyState>
  );
}
