import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import { cn } from '@/lib/utils';
import ApprovalCard from './ApprovalCard';

export default function ApprovalCardList({
  approvals = [],
  className,
  onDecided,
}: {
  approvals?: AgentApproval[];
  className?: string;
  onDecided?: (approval: AgentApproval) => void;
}) {
  if (approvals.length === 0) return null;
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {approvals.map((approval) => (
        <ApprovalCard key={approval.id} approval={approval} onDecided={onDecided} />
      ))}
    </div>
  );
}
