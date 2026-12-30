import { useTranslations } from 'next-intl';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import SettingsRow from '@/components/common/page/SettingsRow';
import type { ChecklistSettingsForm } from '../../hooks/useChecklistSettingsForm';
import SettingsConfigurationToggle from './SettingsConfigurationToggle';

export default function SettingsChecklists({ form }: { form: ChecklistSettingsForm }) {
  const t = useTranslations('settings.configuration');

  return (
    <SettingsSection title={t('checklists')} description={t('checklistsHint')}>
      <SettingsCard>
        <SettingsRow
          title={t('requireClosedChecklists')}
          description={t('requireClosedChecklistsHint')}
          control={
            <SettingsConfigurationToggle
              checked={form.requireClosed}
              editable={form.editable}
              onCheckedChange={form.setRequireClosed}
            />
          }
        />
      </SettingsCard>
    </SettingsSection>
  );
}
