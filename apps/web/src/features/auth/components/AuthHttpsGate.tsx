'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useAuthConfig } from '@/services/authConfig.service';
import { HTTPS_GUIDE_URL } from '@/utils/app';
import AuthMessagePanel from './AuthMessagePanel';

// Over plain HTTP the api accepts a sign-in and the browser drops its cookie, so the form
// would wait for a session that never comes.
export default function AuthHttpsGate({ children }: { children: ReactNode }) {
  const t = useTranslations('auth.https');
  const httpsRequired = useAuthConfig()?.httpsRequired;

  if (!httpsRequired || window.isSecureContext) return children;
  return (
    <AuthMessagePanel
      title={t('title')}
      description={t('description')}
      footer={
        <a href={HTTPS_GUIDE_URL} target="_blank" rel="noreferrer">
          {t('guide')}
        </a>
      }
    />
  );
}
