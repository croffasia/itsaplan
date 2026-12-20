'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Cycle, CycleGroupsParams } from '@/lib/api/endpoints/cycles';
import { useCycleGroupsQuery, type CyclesSource } from '@/services/cycles.service';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common/page/EmptyState';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useCycleGroupsRows } from '../../hooks/useCycleGroupsRows';
import TransferIssuesDialog from '../TransferIssuesDialog';
import CycleActiveCard from './CycleActiveCard';
import CyclesTable from './CyclesTable';

// How many cycles a group lists before "Show more".
const PARAMS: CycleGroupsParams = { pageSize: 25 };

// The cycles of a project, or of the workspace under Home, in the groups that hold any: what
// runs, what is next, what is over. A project runs one cycle at a time and shows it as a card
// above the others; Home lists every running cycle in the table. An empty list offers a new
// cycle when `onCreate` is set.
//
// The transfer dialog is held here rather than in the row that asked for it: a cycle
// finished from its menu moves to another group, and the row it was on is gone by the time
// the dialog would open.
export default function CyclesList({
  source,
  onCreate,
}: {
  source: CyclesSource;
  onCreate?: () => void;
}) {
  const t = useTranslations('cycles');
  const [transferring, setTransferring] = useState<{
    cycle: Cycle;
    landOnProgress?: boolean;
  } | null>(null);
  const home = !('projectKey' in source);
  const query = useCycleGroupsQuery(source, PARAMS);
  const all = query.data ?? [];
  const active = home ? [] : (all.find((group) => group.key === 'active')?.items ?? []);
  const groups = all.filter((group) => group.total > 0 && (home || group.key !== 'active'));
  const rows = useCycleGroupsRows(source, PARAMS, groups);
  const onTransfer = (cycle: Cycle, landOnProgress?: boolean) =>
    setTransferring({ cycle, landOnProgress });

  if (query.isPending) return <ListSkeleton className="px-(--page-x) py-6" rowClassName="h-12" />;
  if (all.every((group) => group.total === 0)) {
    return (
      <EmptyState title={t('emptyTitle')} description={t('emptyDescription')}>
        {onCreate && (
          <Button size="sm" onClick={onCreate}>
            {t('newCycle')}
          </Button>
        )}
      </EmptyState>
    );
  }

  return (
    <div className="min-w-0 flex-1 overflow-auto pt-3 pb-4">
      {active.map((cycle) => (
        <CycleActiveCard key={cycle.id} cycle={cycle} source={source} />
      ))}
      {groups.length > 0 && (
        <CyclesTable groups={groups} rows={rows} source={source} onTransfer={onTransfer} />
      )}

      {transferring && (
        <TransferIssuesDialog
          cycle={transferring.cycle}
          source={source}
          onClose={() => setTransferring(null)}
          landOnProgress={transferring.landOnProgress}
        />
      )}
    </div>
  );
}
