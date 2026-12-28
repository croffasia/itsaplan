import { Lock, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import ChoiceMenu from './ChoiceMenu';

// Who sees a board or a Home dashboard: its owner alone, or the workspace.
export default function ProjectSourcesAccess({
  shared,
  onChange,
}: {
  shared: boolean;
  onChange: (shared: boolean) => void;
}) {
  const t = useTranslations('common.projectSources');
  return (
    <ChoiceMenu
      value={shared ? 'workspace' : 'me'}
      options={[
        { value: 'me', label: t('onlyMe') },
        { value: 'workspace', label: t('workspace') },
      ]}
      onChange={(value) => onChange(value === 'workspace')}
    >
      <Button variant="ghost" size="sm" className="text-muted-foreground">
        {shared ? <Users /> : <Lock />}
        {shared ? t('workspace') : t('onlyMe')}
      </Button>
    </ChoiceMenu>
  );
}
