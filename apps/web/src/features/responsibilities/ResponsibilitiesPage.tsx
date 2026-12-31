'use client';

import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import ResponsibilitiesView from './components/ResponsibilitiesView';

export default function ResponsibilitiesPage() {
  const workspace = useCurrentWorkspace();
  const t = useTranslations('responsibilities');
  useDocumentTitle(t('title'), 'section');
  return workspace && !workspace.locked ? (
    <ResponsibilitiesView key={workspace.id} workspaceId={workspace.id} />
  ) : null;
}
