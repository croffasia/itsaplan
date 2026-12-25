'use client';

import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import RequestFacts from '@/components/common/requests/RequestFacts';
import { approvalContent, argumentLabel, isBlank } from '@/utils/agentApproval';
import AgentChatToolDisclosure from '../agent-chat/AgentChatToolDisclosure';
import ApprovalArgument from './ApprovalArgument';
import ApprovalChange from './ApprovalChange';
import ApprovalText from './ApprovalText';

export default function ApprovalArguments({ approval }: { approval: AgentApproval }) {
  const t = useTranslations('approvals.card');
  const { facts, texts } = approvalContent(approval);
  const { before = {}, beforeRefs = {} } = approval.subject ?? {};
  // A tool of an integration sends its text to another service.
  const isOurs = approval.subject !== null;
  return (
    <div className="flex flex-col gap-3">
      {facts.length > 0 && (
        <RequestFacts
          rows={facts.map(([key, value]) => ({
            label: argumentLabel(key),
            value: (
              <ApprovalChange
                from={
                  key in before && !isBlank(before[key]) ? (
                    <ApprovalArgument argument={key} value={before[key]} name={beforeRefs[key]} />
                  ) : null
                }
                to={<ApprovalArgument argument={key} value={value} name={approval.refs[key]} />}
              />
            ),
          }))}
        />
      )}
      {texts.map(({ key, text, named }) => (
        <div key={key}>
          {named && (
            <p className="mb-1 text-xs font-medium text-muted-foreground">{argumentLabel(key)}</p>
          )}
          <ApprovalText text={text} formatted={isOurs} />
          {typeof before[key] === 'string' && before[key] !== '' && (
            <AgentChatToolDisclosure label={t('previous')} code={false}>
              <div className="text-muted-foreground">
                <ApprovalText text={before[key]} formatted />
              </div>
            </AgentChatToolDisclosure>
          )}
        </div>
      ))}
      {approval.isCut && <p className="text-xs text-muted-foreground">{t('cut')}</p>}
    </div>
  );
}
