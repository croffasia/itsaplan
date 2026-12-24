'use client';

import { useState } from 'react';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import type { CyclesSource } from '@/services/cycles.service';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { CYCLE_GROUPS_PARAMS, useCycleGroups } from '../../hooks/useCycleGroups';
import { useCycleGroupsRows } from '../../hooks/useCycleGroupsRows';
import CyclesEmpty from '../CyclesEmpty';
import TransferIssuesDialog from '../TransferIssuesDialog';
import CycleActiveCard from './CycleActiveCard';
import CyclesTable from './CyclesTable';

// The cycles of a project, or of the workspace under Home, in the groups that hold any: what
// runs, what is next, what is over. A project runs one cycle at a time and shows it as a card
// above the others; Home lists every running cycle in the table.
//
// The transfer dialog is held here rather than in the row that asked for it: a cycle
// finished from its menu moves to another group, and the row it was on is gone by the time
// the dialog would open.
export default function CyclesList({ source }: { source: CyclesSource }) {
  const [transferring, setTransferring] = useState<{
    cycle: Cycle;
    landOnProgress?: boolean;
  } | null>(null);
  const home = !('projectKey' in source);
  const { groups: all, isPending, failed, retry, empty } = useCycleGroups(source);
  const active = home ? [] : (all.find((group) => group.key === 'active')?.items ?? []);
  const groups = all.filter((group) => group.total > 0 && (home || group.key !== 'active'));
  const rows = useCycleGroupsRows(source, CYCLE_GROUPS_PARAMS, groups);
  const onTransfer = (cycle: Cycle, landOnProgress?: boolean) =>
    setTransferring({ cycle, landOnProgress });

  if (isPending) return <ListSkeleton className="px-(--page-x) py-6" rowClassName="h-12" />;
  if (failed) return <LoadFailed onRetry={retry} />;
  if (empty) return <CyclesEmpty />;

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
