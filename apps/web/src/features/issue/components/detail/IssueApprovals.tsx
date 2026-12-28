'use client';

import { useTranslations } from 'next-intl';
import { useApprovalsQuery } from '@/services/agentApprovals.service';
import PageApprovals from '@/components/common/agent-approvals/PageApprovals';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { openableApprovals } from '@/utils/agentApproval';
import IssueSection from './IssueSection';
import IssueSectionHeading from './IssueSectionHeading';

export default function IssueApprovals({ issueId }: { issueId: number }) {
  const t = useTranslations('approvals');
  const { open, toggle } = usePersistedOpen('issue-approvals-open');
  const list = useApprovalsQuery({ issueId });
  const items = openableApprovals(list.data);
  const waiting = items.filter((one) => one.status === 'pending').length;

  if (items.length === 0) return null;
  return (
    <IssueSection collapsed={!open}>
      <IssueSectionHeading
        label={t('issueTitle')}
        tally={waiting > 0 ? String(waiting) : undefined}
        open={open}
        onToggle={toggle}
      />
      {open && <PageApprovals page={{ kind: 'issue', id: issueId }} list={list} />}
    </IssueSection>
  );
}
