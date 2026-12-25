'use client';

import { useState } from 'react';
import { CircleDashed } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import { useApprovalAssigneesQuery, useAssignApproval } from '@/services/agentApprovals.service';
import Avatar from '@/components/common/Avatar';
import { Pill } from '@/components/common/fields/Pill';
import PopoverPick from '@/components/common/fields/PopoverPick';

// The person who decides on a request. Whoever may decide can give it to someone else.
export default function ApprovalAssignee({ approval }: { approval: AgentApproval }) {
  const t = useTranslations('approvals');
  const tFields = useTranslations('issue.fieldSelects');
  const [open, setOpen] = useState(false);
  const { assignee, canDecide } = approval;
  const people = useApprovalAssigneesQuery(approval.id, canDecide && open).data ?? [];
  const assign = useAssignApproval(approval.id);

  return (
    <PopoverPick
      readOnly={!canDecide}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Pill active={!!assignee}>
          {assignee ? (
            <Avatar name={assignee.name} image={assignee.image} className="size-4 text-[8px]" />
          ) : (
            <CircleDashed />
          )}
          <span className="truncate">{assignee?.name ?? t('nobody')}</span>
        </Pill>
      }
      inputPlaceholder={t('giveTo')}
      emptyText={tFields('noMembers')}
      items={people.map((one) => ({
        key: one.id,
        search: one.name,
        icon: <Avatar name={one.name} image={one.image} className="size-4 text-[8px]" />,
        label: one.name,
        selected: one.id === assignee?.id,
        onSelect: () => {
          if (one.id === assignee?.id) return;
          assign.mutate(one.id, {
            onSuccess: () => toast.success(t('toast.assigned', { name: one.name })),
          });
        },
      }))}
    />
  );
}
