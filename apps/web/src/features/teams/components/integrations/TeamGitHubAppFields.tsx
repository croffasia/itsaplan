import type { Dispatch, SetStateAction } from 'react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import TeamGitHubAppKeyField from './TeamGitHubAppKeyField';

export interface GithubAppFieldsValue {
  appId: string;
  installationId: string;
  privateKey: string;
}

export default function TeamGitHubAppFields({
  value,
  onChange,
}: {
  value: GithubAppFieldsValue;
  onChange: Dispatch<SetStateAction<GithubAppFieldsValue>>;
}) {
  const t = useTranslations('settings.git');
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="github-app-id">{t('nativeAppId')}</Label>
        <Input
          id="github-app-id"
          autoComplete="off"
          value={value.appId}
          onChange={(event) => onChange((current) => ({ ...current, appId: event.target.value }))}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="github-app-installation">{t('nativeInstallationId')}</Label>
        <Input
          id="github-app-installation"
          inputMode="numeric"
          autoComplete="off"
          value={value.installationId}
          onChange={(event) =>
            onChange((current) => ({ ...current, installationId: event.target.value }))
          }
          required
        />
        <p className="text-xs text-muted-foreground">{t('nativeInstallationIdHint')}</p>
      </div>
      <TeamGitHubAppKeyField
        id="github-app-key"
        value={value.privateKey}
        onChange={(privateKey) => onChange((current) => ({ ...current, privateKey }))}
      />
    </>
  );
}
