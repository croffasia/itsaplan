'use client';

import { useTranslations } from 'next-intl';
import SectionPreviewPage from '@/components/common/page/SectionPreviewPage';
import SettingsFormsRequestsPreviewQueue from './SettingsFormsRequestsPreviewQueue';

// The requests of the workspace's projects under Home, laid out as the queue Pro gives there.
export default function SettingsFormsRequestsPreview() {
  const tNav = useTranslations('nav');
  const t = useTranslations('sections.previews.requests');

  return (
    <SectionPreviewPage feature="forms" title={tNav('allRequests')} description={t('description')}>
      <SettingsFormsRequestsPreviewQueue />
    </SectionPreviewPage>
  );
}
