import { useTranslations } from 'next-intl';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import SettingsRow from '@/components/common/page/SettingsRow';
import AutosaveInput from '@/components/common/fields/AutosaveInput';
import OnOffStatus from '@/components/common/fields/OnOffStatus';
import type { EstimatesForm } from '../../hooks/useEstimatesForm';
import { parseLimitHours } from '../../utils/dailyLimit';
import SettingsConfigurationToggle from './SettingsConfigurationToggle';

// The Estimates block of the Configuration page: which kinds of estimate the
// issues of this project carry, and whether its members log the time they spend.
// All off unless turned on here; a team can log time without estimating first, so
// the third switch stands on its own. The daily limit shows while it is on.
export default function SettingsEstimates({ form }: { form: EstimatesForm }) {
  const t = useTranslations('settings.configuration');

  return (
    <SettingsSection title={t('estimates')} description={t('estimatesHint')}>
      <SettingsCard className="divide-y divide-border/60">
        <SettingsRow
          title={t('pointsEstimate')}
          description={t('pointsEstimateHint')}
          control={
            <SettingsConfigurationToggle
              checked={form.points}
              editable={form.editable}
              onCheckedChange={form.setPoints}
            />
          }
        />
        <SettingsRow
          title={t('timeEstimate')}
          description={t('timeEstimateHint')}
          control={
            <SettingsConfigurationToggle
              checked={form.time}
              editable={form.editable}
              onCheckedChange={form.setTime}
            />
          }
        />
        <SettingsRow
          title={t('timeLogging')}
          description={t('timeLoggingHint')}
          control={
            <SettingsConfigurationToggle
              checked={form.logging}
              editable={form.editable}
              onCheckedChange={form.setLogging}
            />
          }
        />
        {form.logging && (
          <SettingsRow
            title={t('dailyLimit')}
            description={t('dailyLimitHint')}
            control={
              form.editable ? (
                <div className="flex shrink-0 items-center gap-3">
                  <AutosaveInput
                    inputMode="decimal"
                    aria-label={t('dailyLimit')}
                    value={form.dailyLimit}
                    valid={(draft) => parseLimitHours(draft) !== undefined}
                    onSave={form.saveDailyLimit}
                    className="h-8 w-20"
                  />
                  <span className="text-xs text-muted-foreground">{t('hours')}</span>
                </div>
              ) : (
                <OnOffStatus on={!!form.dailyLimit}>
                  {form.dailyLimit
                    ? t('hourCount', { count: Number(form.dailyLimit) })
                    : t('noLimit')}
                </OnOffStatus>
              )
            }
          />
        )}
      </SettingsCard>
    </SettingsSection>
  );
}
