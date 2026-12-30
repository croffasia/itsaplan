import { useTranslations } from 'next-intl';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import SettingsRow from '@/components/common/page/SettingsRow';
import SettingsConfigurationToggle from './SettingsConfigurationToggle';
import type { SubtaskAutomationForm } from '../../hooks/useSubtaskAutomationForm';

// The Subtasks block of the Configuration page: the two automations that keep a
// parent and its subtasks closed together. Both off unless turned on here.
export default function SettingsSubtaskAutomation({ form }: { form: SubtaskAutomationForm }) {
  const t = useTranslations('settings.configuration');

  return (
    <SettingsSection title={t('subtasks')} description={t('subtasksHint')}>
      <SettingsCard className="divide-y divide-border/60">
        <SettingsRow
          title={t('completeParent')}
          description={t('completeParentHint')}
          control={
            <SettingsConfigurationToggle
              checked={form.completeParent}
              editable={form.editable}
              disabled={!form.ready}
              onCheckedChange={form.setCompleteParent}
            />
          }
        />
        <SettingsRow
          title={t('closeSubtasks')}
          description={t('closeSubtasksHint')}
          control={
            <SettingsConfigurationToggle
              checked={form.closeSubtasks}
              editable={form.editable}
              disabled={!form.ready}
              onCheckedChange={form.setCloseSubtasks}
            />
          }
        />
      </SettingsCard>
    </SettingsSection>
  );
}
