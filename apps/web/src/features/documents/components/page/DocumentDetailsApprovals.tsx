'use client';

import { useTranslations } from 'next-intl';
import { useApprovalsQuery } from '@/services/agentApprovals.service';
import PageApprovals from '@/components/common/agent-approvals/PageApprovals';
import { openableApprovals } from '@/utils/agentApproval';
import DocumentDetailsSection from './DocumentDetailsSection';

export default function DocumentDetailsApprovals({ documentId }: { documentId: number }) {
  const t = useTranslations('approvals');
  const list = useApprovalsQuery({ documentId });
  if (openableApprovals(list.data).length === 0) return null;
  return (
    <DocumentDetailsSection id="approvals" title={t('issueTitle')}>
      <PageApprovals page={{ kind: 'document', id: documentId }} list={list} />
    </DocumentDetailsSection>
  );
}
