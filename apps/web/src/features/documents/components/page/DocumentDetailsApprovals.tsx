'use client';

import { useTranslations } from 'next-intl';
import { useApprovalsQuery, usePageApprovalCountsQuery } from '@/services/agentApprovals.service';
import PageApprovals from '@/components/common/agent-approvals/PageApprovals';
import DocumentDetailsSection from './DocumentDetailsSection';

export default function DocumentDetailsApprovals({ documentId }: { documentId: number }) {
  const t = useTranslations('approvals');
  const list = useApprovalsQuery({ documentId });
  const { data: counts } = usePageApprovalCountsQuery({ documentId });
  if (!counts?.total) return null;
  return (
    <DocumentDetailsSection id="approvals" title={t('issueTitle')}>
      <PageApprovals page={{ kind: 'document', id: documentId }} list={list} />
    </DocumentDetailsSection>
  );
}
