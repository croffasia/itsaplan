'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CycleReport } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { withLoneMatchCleared, type FilterSet, type FilterValue } from '@/utils/filters';
import { uuid } from '@/utils/uuid';
import { useCycleBreakdownRows, type CycleBreakdownItem } from '@/hooks/useCycleBreakdownRows';
import useCycleWorkload from '@/hooks/useCycleWorkload';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import CycleReportHeading from '@/components/common/cycle-report/CycleReportHeading';
import CycleSidebarRow from './CycleSidebarRow';

type By = 'people' | 'labels';

// The cycle's scope split by assignee or by label. A row filters the board beside it to
// its person or label, in place of a filter on the same field; a second click removes
// that filter. The board's other filters stay.
export default function CycleSidebarBreakdown({
  project,
  report,
  filters,
  onFiltersChange,
}: {
  project: ProjectDetail;
  report: CycleReport;
  filters: FilterSet;
  onFiltersChange: (filters: FilterSet) => void;
}) {
  const t = useTranslations('cycles.report');
  const [by, setBy] = useState<By>('people');
  const lists = useCycleBreakdownRows(project, report);
  const workload = useCycleWorkload(project, report);
  if (lists.people.length === 0 && lists.labels.length === 0) return null;
  const shown = lists.labels.length === 0 ? 'people' : by;

  const selected = (field: string): FilterValue | undefined => {
    const onField = filters.conditions.filter((c) => c.field === field);
    const [only] = onField;
    return onField.length === 1 && only.op === 'is' && only.values.length === 1
      ? only.values[0]
      : undefined;
  };
  const toggle = (row: CycleBreakdownItem) => {
    const others = filters.conditions.filter((c) => c.field !== row.field);
    const off = selected(row.field) === row.value;
    onFiltersChange(
      withLoneMatchCleared({
        ...filters,
        conditions: off
          ? others
          : [...others, { id: uuid(), field: row.field, op: 'is', values: [row.value] }],
      }),
    );
  };

  return (
    <section>
      {lists.labels.length === 0 ? (
        <CycleReportHeading>{t('people')}</CycleReportHeading>
      ) : (
        <Tabs value={shown} onValueChange={(next) => setBy(next as By)} className="mb-2">
          <TabsList variant="line">
            <TabsTrigger value="people">{t('people')}</TabsTrigger>
            <TabsTrigger value="labels">{t('labels')}</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      {lists[shown].map((row) => (
        <CycleSidebarRow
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
          active={selected(row.field) === row.value}
          onSelect={() => toggle(row)}
        />
      ))}
    </section>
  );
}
