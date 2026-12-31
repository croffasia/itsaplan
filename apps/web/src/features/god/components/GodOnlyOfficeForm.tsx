'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { InstanceOnlyOfficeSettings } from '@/lib/api/endpoints/god';
import SettingsCard from '@/components/common/page/SettingsCard';
import EnabledSwitch from '@/components/common/inputs/EnabledSwitch';
import SecretInput from '@/components/common/inputs/SecretInput';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import GodSectionPage from './GodSectionPage';
import { useUpdateInstanceOnlyOfficeSettings } from '../services/god.service';

export default function GodOnlyOfficeForm({ settings }: { settings: InstanceOnlyOfficeSettings }) {
  const t = useTranslations('god.onlyoffice');
  const tCommon = useTranslations('common');
  const update = useUpdateInstanceOnlyOfficeSettings();
  const [enabled, setEnabled] = useState(settings.enabled);
  const [documentServerUrl, setDocumentServerUrl] = useState(settings.documentServerUrl);
  const [jwtSecret, setJwtSecret] = useState('');
  const [jwtHeader, setJwtHeader] = useState(settings.jwtHeader);
  const [callbackBaseUrl, setCallbackBaseUrl] = useState(settings.callbackBaseUrl);

  const hasSecret = settings.hasJwtSecret || jwtSecret.length > 0;
  const dirty =
    enabled !== settings.enabled ||
    documentServerUrl !== settings.documentServerUrl ||
    jwtHeader !== settings.jwtHeader ||
    callbackBaseUrl !== settings.callbackBaseUrl ||
    jwtSecret.length > 0;

  async function save() {
    try {
      await update.mutateAsync({
        enabled: enabled && hasSecret && documentServerUrl.trim().length > 0,
        documentServerUrl: documentServerUrl.trim(),
        jwtHeader: jwtHeader.trim(),
        callbackBaseUrl: callbackBaseUrl.trim(),
        ...(jwtSecret.length > 0 ? { jwtSecret } : {}),
      });
      setJwtSecret('');
      toast.success(t('saved'));
    } catch {
      // The failure already surfaced through the global mutation error toast.
    }
  }

  return (
    <GodSectionPage
      slug="onlyoffice"
      actions={
        <Button size="sm" onClick={() => void save()} disabled={!dirty || update.isPending}>
          {update.isPending ? tCommon('saving') : tCommon('save')}
        </Button>
      }
    >
      <SettingsSection
        title={t('server')}
        description={t(hasSecret && documentServerUrl ? 'serverConfigured' : 'serverMissing')}
        action={
          <EnabledSwitch
            checked={enabled}
            onChange={setEnabled}
            disabled={update.isPending || !hasSecret || documentServerUrl.trim().length === 0}
          />
        }
      >
        <SettingsCard className="space-y-6 p-4">
          <div className="space-y-1.5 sm:max-w-lg">
            <Label htmlFor="onlyoffice-url">{t('documentServerUrl')}</Label>
            <Input
              id="onlyoffice-url"
              value={documentServerUrl}
              onChange={(event) => setDocumentServerUrl(event.target.value)}
              placeholder="http://192.168.0.22:59082"
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">{t('documentServerUrlHint')}</p>
          </div>

          <div className="space-y-1.5 sm:max-w-lg">
            <Label htmlFor="onlyoffice-jwt">{t('jwtSecret')}</Label>
            <SecretInput
              id="onlyoffice-jwt"
              value={jwtSecret}
              onChange={setJwtSecret}
              hasStored={settings.hasJwtSecret}
              placeholder={t('jwtSecretPlaceholder')}
            />
            <p className="text-xs text-muted-foreground">{t('jwtSecretHint')}</p>
          </div>

          <div className="space-y-1.5 sm:max-w-lg">
            <Label htmlFor="onlyoffice-jwt-header">{t('jwtHeader')}</Label>
            <Input
              id="onlyoffice-jwt-header"
              value={jwtHeader}
              onChange={(event) => setJwtHeader(event.target.value)}
              placeholder="Authorization"
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">{t('jwtHeaderHint')}</p>
          </div>

          <div className="space-y-1.5 sm:max-w-lg">
            <Label htmlFor="onlyoffice-callback">{t('callbackBaseUrl')}</Label>
            <Input
              id="onlyoffice-callback"
              value={callbackBaseUrl}
              onChange={(event) => setCallbackBaseUrl(event.target.value)}
              placeholder={t('callbackBaseUrlPlaceholder')}
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">{t('callbackBaseUrlHint')}</p>
          </div>

          <p className="border-t border-border/60 pt-4 text-xs text-muted-foreground">
            {t('tlsHint')}
          </p>
        </SettingsCard>
      </SettingsSection>
    </GodSectionPage>
  );
}
