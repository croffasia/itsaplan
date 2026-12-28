'use client';

import { ShieldQuestionMark } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import { useApprovalsQuery } from '@/services/agentApprovals.service';
import { qk } from '@/services/queryKeys';
import ApprovalCardList from '@/components/common/agent-approvals/ApprovalCardList';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { openableApprovals } from '@/utils/agentApproval';

export default function NoteBoardApprovals({
  projectKey,
  boardId,
  onOpen,
}: {
  projectKey: string;
  boardId: number;
  // Saves what the person changed on the canvas, so the agent's change comes after it.
  onOpen: () => void;
}) {
  const t = useTranslations('approvals');
  const qc = useQueryClient();
  const { data } = useApprovalsQuery({ noteBoardId: boardId, state: 'open' });
  const waiting = openableApprovals(data);
  // An open canvas keeps its own copy and would save it over what the agent has just changed.
  const reopen = ({ status, failed }: AgentApproval) => {
    if (!failed) toast.success(t(status === 'approved' ? 'status.approved' : 'status.rejected'));
    if (status === 'approved')
      void qc.resetQueries({ queryKey: qk.noteBoard(projectKey, boardId) });
  };
  if (waiting.length === 0) return null;
  return (
    // Without `modal` a click on the canvas does not reach the popover to close it.
    <Popover modal onOpenChange={(open) => open && onOpen()}>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="sm">
          <ShieldQuestionMark />
          {t('issueTitle')}
          <span className="text-muted-foreground tabular-nums">{waiting.length}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-(--radix-popover-content-available-height) w-md max-w-[calc(100vw-2rem)] overflow-y-auto p-2"
      >
        <ApprovalCardList
          approvals={waiting}
          className="*:bg-transparent *:shadow-none"
          onDecided={reopen}
        />
      </PopoverContent>
    </Popover>
  );
}
