'use client';

import { useTranslations } from 'next-intl';
import type { GitProviderConnection } from '@/lib/api/endpoints/git';
import { GIT_PROVIDER_CONFIG } from '@/utils/gitProviderConfig';

export function useGitConnectionLabel() {
  const t = useTranslations('settings.git');
  return (connection: Pick<GitProviderConnection, 'provider' | 'authType'>) =>
    connection.authType === 'github_app'
      ? t('nativeGithubApp')
      : GIT_PROVIDER_CONFIG[connection.provider].label;
}
