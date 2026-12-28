'use client';

import { useTranslations } from 'next-intl';
import type { ApprovalCounts } from '@/lib/api/endpoints/agentApprovals';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { APPROVAL_TABS, type ApprovalTab } from '@/utils/agentApproval';

export default function ApprovalQueueTabs({
  tab,
  counts,
  onTab,
}: {
  tab: ApprovalTab;
  counts: ApprovalCounts | undefined;
  onTab: (tab: ApprovalTab) => void;
}) {
  const t = useTranslations('approvals.queue');
  const tally: Partial<Record<ApprovalTab, number>> = { mine: counts?.mine, open: counts?.all };
  return (
    <Tabs value={tab} onValueChange={(value) => onTab(value as ApprovalTab)} className="mt-2">
      <TabsList variant="line" className="h-8 w-full justify-start gap-1.5 overflow-x-auto">
        {APPROVAL_TABS.map((one) => (
          <TabsTrigger key={one} value={one} className="flex-none text-[13px]">
            {t(`tabs.${one}`)}
            {!!tally[one] && (
              <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                {tally[one]}
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
