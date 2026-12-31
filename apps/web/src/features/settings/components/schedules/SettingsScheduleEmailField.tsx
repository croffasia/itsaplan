import { useTranslations } from 'next-intl';
import type { IntegrationOption } from '@/lib/api/endpoints/integrations';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SettingsScheduleField } from './SettingsScheduleField';
import { emailProviderKey } from '../../utils/emailSchedule';

export function SettingsScheduleEmailField({
  integrations,
  loading,
  credentialId,
  onChange,
}: {
  integrations: IntegrationOption[];
  loading: boolean;
  credentialId: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('settings.schedules');
  const providerName = (key: string) => t(emailProviderKey(key));

  return (
    <div className="space-y-1.5">
      <SettingsScheduleField htmlFor="schedule-email-integration" label={t('emailIntegration')}>
        {!loading && integrations.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
            {t('noEmailIntegrations')}
          </p>
        ) : (
          <Select value={credentialId} onValueChange={onChange} disabled={loading}>
            <SelectTrigger id="schedule-email-integration" className="w-full" aria-required="true">
              <SelectValue placeholder={t('selectEmailIntegration')} />
            </SelectTrigger>
            <SelectContent>
              {integrations.map((option) => (
                <SelectItem key={option.id} value={String(option.id)}>
                  {option.label ? (
                    <>
                      {option.label}
                      <span className="text-xs text-muted-foreground">
                        {providerName(option.integrationKey)}
                      </span>
                    </>
                  ) : (
                    providerName(option.integrationKey)
                  )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </SettingsScheduleField>
      <p className="text-xs text-muted-foreground">{t('emailHint')}</p>
    </div>
  );
}
