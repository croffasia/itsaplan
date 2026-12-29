import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import SettingsSchedulesEmptyArt from './SettingsSchedulesEmptyArt';

// What a schedule is, in place of a list that has none. `children` holds the action, or says who
// creates schedules.
export default function SettingsSchedulesEmpty({ children }: { children: ReactNode }) {
  const t = useTranslations('settings.schedules');
  return (
    <EmptyState
      art={<SettingsSchedulesEmptyArt />}
      title={t('empty')}
      description={t('emptyHint')}
      docs="schedules"
    >
      {children}
    </EmptyState>
  );
}
