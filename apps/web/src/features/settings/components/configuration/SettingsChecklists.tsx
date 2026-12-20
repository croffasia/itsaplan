import { useTranslations } from 'next-intl';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import SettingsRow from '@/components/common/page/SettingsRow';
import OnOffStatus from '@/components/common/fields/OnOffStatus';
import { Switch } from '@/components/ui/switch';
import type { ChecklistSettingsForm } from '../../hooks/useChecklistSettingsForm';

export default function SettingsChecklists({ form }: { form: ChecklistSettingsForm }) {
  const t = useTranslations('settings.configuration');

  return (
    <SettingsSection title={t('checklists')} description={t('checklistsHint')}>
      <SettingsCard>
        <SettingsRow
          title={t('requireClosedChecklists')}
          description={t('requireClosedChecklistsHint')}
          control={
            form.editable ? (
              <Switch checked={form.requireClosed} onCheckedChange={form.setRequireClosed} />
            ) : (
              <OnOffStatus on={form.requireClosed}>
                {t(form.requireClosed ? 'statusOn' : 'statusOff')}
              </OnOffStatus>
            )
          }
        />
      </SettingsCard>
    </SettingsSection>
  );
}
