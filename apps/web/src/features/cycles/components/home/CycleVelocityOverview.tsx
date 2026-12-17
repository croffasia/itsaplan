'use client';

import { useTranslations } from 'next-intl';
import { useWorkspaceCycleVelocityQuery } from '@/services/cycles.service';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/common/page/EmptyState';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import CycleVelocityOwnerRow from './CycleVelocityOwnerRow';

// How many finished cycles each row reads.
const LAST_CYCLES = 6;

const FIGURE_W = 170;
const BARS_W = 140;
const NAME_MIN_W = 320;

// The velocity of every project with its own cycles and every team with team cycles under
// Home, a row each, by team, a project with its team before it, with the same averages a
// project's Velocity tab shows.
export default function CycleVelocityOverview({
  source,
}: {
  source: { workspaceId: number; projectIds: number[] | null };
}) {
  const t = useTranslations('cycles');
  const query = useWorkspaceCycleVelocityQuery(source.workspaceId, source.projectIds);

  if (query.isLoading) return <ListSkeleton className="px-(--page-x) py-6" rowClassName="h-12" />;
  if (!query.data) {
    return (
      <p className="px-(--page-x) py-8 text-sm text-muted-foreground">{t('report.loadFailed')}</p>
    );
  }
  if (query.data.owners.length === 0) {
    return (
      <EmptyState title={t('velocity.emptyTitle')} description={t('velocity.emptyDescription')} />
    );
  }
  const head = (label: string, end = true) => (
    <TableHead
      className={`px-3 text-xs font-medium text-muted-foreground ${end ? 'text-end' : ''}`}
    >
      {label}
    </TableHead>
  );

  return (
    <div className="min-w-0 flex-1 overflow-auto pt-3 pb-4">
      <Table
        className="table-fixed [&_tr>:first-child]:ps-(--page-x) [&_tr>:last-child]:pe-(--page-x)"
        style={{ minWidth: NAME_MIN_W + 4 * FIGURE_W + BARS_W }}
      >
        <colgroup>
          <col />
          {[0, 1, 2, 3].map((i) => (
            <col key={i} style={{ width: FIGURE_W }} />
          ))}
          <col style={{ width: BARS_W }} />
        </colgroup>
        <TableHeader>
          <TableRow className="border-t hover:bg-transparent">
            {head(t('columns.name'), false)}
            {head(t('velocity.donePerCycle'))}
            {head(t('velocity.plannedPerCycle'))}
            {head(t('velocity.doneOfPlanned'))}
            {head(t('velocity.movedPerCycle'))}
            {head(t('velocity.lastCycles', { count: LAST_CYCLES }))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {query.data.owners.map((owner) => (
            <CycleVelocityOwnerRow
              key={owner.projectId != null ? `p${owner.projectId}` : `t${owner.teamId}`}
              owner={owner}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
