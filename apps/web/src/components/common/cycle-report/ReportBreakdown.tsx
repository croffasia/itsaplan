'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ScopeReport } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { uuid } from '@/utils/uuid';
import { storeBoardFilters } from '@/hooks/useLocalBoardSettings';
import { useCycleBreakdownRows, type CycleBreakdownItem } from '@/hooks/useCycleBreakdownRows';
import useCycleWorkload from '@/hooks/useCycleWorkload';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import CycleBreakdownRow from './CycleBreakdownRow';
import CycleReportHeading from './CycleReportHeading';
import CycleStatRow from './CycleStatRow';

type By = 'people' | 'labels';

// The board that shows a report's issues: where its filters are kept and its page.
interface ReportIssuesBoard {
  storeKey: string;
  id: number;
  path: string;
}

// A report's scope split by assignee or by label. A row sets the filter of `board` to its
// person or label and opens it. Each person gets their story points, time estimate and
// logged time, as the project keeps them, under a panel of the scope's totals.
// `hideHeading` leaves out the People heading a project without labels gets, for a frame
// that has its own title; the People and Labels tabs stay.
export default function ReportBreakdown({
  project,
  report,
  board,
  hideHeading,
}: {
  project: ProjectDetail;
  report: ScopeReport;
  board: ReportIssuesBoard;
  hideHeading?: boolean;
}) {
  const t = useTranslations('cycles.report');
  const router = useRouter();
  const [by, setBy] = useState<By>('people');
  const lists = useCycleBreakdownRows(project, report);
  const workload = useCycleWorkload(project, report);
  if (lists.people.length === 0 && lists.labels.length === 0) return null;
  const shown = lists.labels.length === 0 ? 'people' : by;

  const showIssues = (row: CycleBreakdownItem) => {
    storeBoardFilters(board.storeKey, board.id, {
      conditions: [{ id: uuid(), field: row.field, op: 'is', values: [row.value] }],
    });
    router.push(board.path);
  };

  return (
    <section>
      {lists.labels.length === 0 ? (
        !hideHeading && (
          <div className="px-2">
            <CycleReportHeading>{t('people')}</CycleReportHeading>
          </div>
        )
      ) : (
        <Tabs value={shown} onValueChange={(next) => setBy(next as By)} className="mb-2">
          <TabsList variant="line" className="ps-2">
            <TabsTrigger value="people">{t('people')}</TabsTrigger>
            <TabsTrigger value="labels">{t('labels')}</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      {shown === 'people' && workload.total.length > 0 && (
        <div className="mb-2">
          <CycleStatRow
            small
            inset="px-3"
            stats={workload.total.map((figure) => ({
              key: figure.key,
              label: figure.label,
              value: figure.value,
              warn: figure.over.length > 0,
            }))}
          />
        </div>
      )}
      {lists[shown].map((row) => (
        <CycleBreakdownRow
          key={row.key}
          icon={row.icon}
          name={row.name}
          completed={row.completed.issues}
          total={row.total.issues}
          figures={
            row.field === 'assignee'
              ? (workload.people.get(row.value as string | null) ?? [])
              : undefined
          }
          muted={row.field === 'assignee' && row.value === null}
          onSelect={() => showIssues(row)}
        />
      ))}
    </section>
  );
}
