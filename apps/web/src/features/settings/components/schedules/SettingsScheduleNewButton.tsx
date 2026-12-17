import { PlusIcon } from '@animateicons/react/lucide/plus-icon';
import { useTranslations } from 'next-intl';
import IconActionButton from '@/components/common/IconActionButton';

export function SettingsScheduleNewButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations('settings.schedules');
  return (
    <IconActionButton icon={PlusIcon} size="sm" className="h-8 gap-1.5" onClick={onClick}>
      {t('newTitle')}
    </IconActionButton>
  );
}
