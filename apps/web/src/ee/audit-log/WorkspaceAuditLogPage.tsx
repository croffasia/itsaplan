'use client';

import { useTranslations } from 'next-intl';
import SectionPageView from '@/components/common/page/SectionPageView';
import AuditLogTable from './AuditLogTable';

export default function WorkspaceAuditLogPage({ workspaceId }: { workspaceId: number }) {
  const t = useTranslations('sections.previews.auditLog');
  return (
    <SectionPageView title={t('title')} description={t('description')} wide>
      <AuditLogTable path={`/workspaces/${workspaceId}/audit-log`} />
    </SectionPageView>
  );
}
