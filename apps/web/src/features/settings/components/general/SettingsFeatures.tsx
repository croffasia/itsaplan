import { useTranslations } from 'next-intl';
import type { ProjectFeatures } from '@/lib/api/endpoints/settings';
import { useFeatureLabel } from '@/hooks/useFeatureLabel';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import SettingsRow from '@/components/common/page/SettingsRow';
import OnOffStatus from '@/components/common/fields/OnOffStatus';
import { Switch } from '@/components/ui/switch';
import type { FeatureTogglesForm } from '../../hooks/useFeatureToggles';

// The navigation sections in the order the sidebar lists them, then the sections
// of an issue.
const FEATURES = [
  'dashboards',
  'initiatives',
  'cycles',
  'documents',
  'notes',
  'subtasks',
  'checklists',
  'issueStats',
] as const satisfies (keyof ProjectFeatures)[];

// The Features block of the General page. Each switch saves on its own. A reader gets
// each section's state and one line on who can change them (apps/web/AGENTS.md).
export default function SettingsFeatures({ form }: { form: FeatureTogglesForm }) {
  const t = useTranslations('settings.general');
  const featureLabel = useFeatureLabel();

  return (
    <SettingsSection title={t('features')} description={t('featuresHint')}>
      <SettingsCard className="divide-y divide-border/60">
        {FEATURES.filter((feature) => form.available.includes(feature)).map((feature) => (
          <SettingsRow
            key={feature}
            title={featureLabel(feature)}
            description={t(`featureHints.${feature}`)}
            control={
              form.editable ? (
                <Switch
                  checked={form.features[feature]}
                  disabled={form.saving}
                  onCheckedChange={(enabled) => void form.toggle(feature, enabled)}
                />
              ) : (
                <OnOffStatus on={form.features[feature]}>
                  {t(form.features[feature] ? 'statusOn' : 'statusOff')}
                </OnOffStatus>
              )
            }
          />
        ))}
      </SettingsCard>
      {!form.editable && <p className="text-xs text-muted-foreground">{t('featuresAdminOnly')}</p>}
    </SettingsSection>
  );
}
