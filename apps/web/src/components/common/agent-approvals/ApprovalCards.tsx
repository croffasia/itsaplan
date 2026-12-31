'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useApprovalsByIdQuery } from '@/services/agentApprovals.service';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { approvalLine } from '@/utils/agentApproval';
import ApprovalCard from './ApprovalCard';

// The requests of one answer in a chat. The agent goes on once all of them are decided: at once
// after a decision made here, and with a button after one made elsewhere. `isLast` says that
// nothing was written in the chat since. Without `onSend` the chat takes no message.
export default function ApprovalCards({
  ids,
  isLast,
  onSend,
}: {
  ids: number[];
  isLast: boolean;
  onSend?: (text: string) => void;
}) {
  const t = useTranslations('approvals.chat');
  const queries = useApprovalsByIdQuery(ids);
  const approvals = queries.flatMap((query) => query.data ?? []);
  const [decidedHere, setDecidedHere] = useState(false);
  const reported = useRef(false);
  const goesOn =
    onSend !== undefined &&
    isLast &&
    approvals.length === ids.length &&
    approvals.some(({ status }) => status !== 'canceled') &&
    approvals.every(
      ({ status, result, isCutOff }) =>
        status !== 'pending' && (status !== 'approved' || result !== null || isCutOff),
    );
  const report = () => {
    reported.current = true;
    onSend?.(
      approvals
        .filter((one) => one.status !== 'canceled')
        .map((one) =>
          t(one.status === 'approved' ? 'approved' : 'rejected', {
            id: one.id,
            action: approvalLine(one),
          }),
        )
        .join('\n'),
    );
  };

  useEffect(() => {
    if (decidedHere && goesOn && !reported.current) report();
  });

  return (
    <div className="flex w-full flex-col gap-2">
      {/* The chat opens scrolled to its end, so a card holds its place while it loads. */}
      {queries.map(({ data, isLoading }, at) =>
        data ? (
          <ApprovalCard key={ids[at]} approval={data} onDecided={() => setDecidedHere(true)} />
        ) : (
          isLoading && <Skeleton key={ids[at]} className="h-26 w-full rounded-xl" />
        ),
      )}
      {goesOn && (
        <Button variant="ghost" size="sm" className="self-start" onClick={report}>
          {t('continue')}
          <ArrowRight className="rtl:rotate-180" />
        </Button>
      )}
    </div>
  );
}
