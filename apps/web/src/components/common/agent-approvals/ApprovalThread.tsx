'use client';

import type { ReactNode } from 'react';
import { Check, CircleSlash, TriangleAlert, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import AgentTile from '@/components/common/agent-chat/AgentTile';
import RequestEvent from '@/components/common/requests/RequestEvent';
import RequestMessage from '@/components/common/requests/RequestMessage';
import { failureText } from '@/utils/agentApproval';
import ApprovalSubject from './ApprovalSubject';

const b = (chunks: ReactNode) => <b>{chunks}</b>;

export default function ApprovalThread({ approval }: { approval: AgentApproval }) {
  const t = useTranslations('approvals.thread');
  const { agent, status, requestedBy, decidedBy, decidedAt, comment, failed, result } = approval;
  const name = decidedBy?.name ?? '';

  return (
    <div className="mt-6 flex flex-col gap-5">
      <RequestMessage
        name={agent.name}
        mark={<AgentTile image={agent.image} className="size-7" />}
        via={requestedBy ? t('worksFor', { name: requestedBy.name }) : undefined}
        at={approval.createdAt}
      >
        <div className="mt-2">
          <ApprovalSubject approval={approval} />
        </div>
      </RequestMessage>
      {decidedAt && status === 'canceled' && (
        <RequestEvent icon={CircleSlash} at={decidedAt}>
          {t('canceled')}
        </RequestEvent>
      )}
      {decidedAt && status !== 'canceled' && (
        <RequestEvent
          icon={status === 'approved' ? Check : X}
          danger={status === 'rejected'}
          at={decidedAt}
        >
          {t.rich(status === 'approved' ? 'approved' : 'rejected', { name, b })}
        </RequestEvent>
      )}
      {decidedAt && comment && (
        <RequestMessage name={name} image={decidedBy?.image} at={decidedAt}>
          <p className="whitespace-pre-wrap">{comment}</p>
        </RequestMessage>
      )}
      {decidedAt && failed && (
        <div>
          <RequestEvent icon={TriangleAlert} danger at={decidedAt}>
            {t('failed')}
          </RequestEvent>
          {result && (
            <p
              dir="auto"
              className="ms-10 mt-1 max-h-96 overflow-y-auto text-sm break-words whitespace-pre-wrap"
            >
              {failureText(result)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
