'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { StateType } from '@/lib/api/endpoints/columns';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import CycleReportHeading from '@/components/common/cycle-report/CycleReportHeading';

// The initiative's linked issues counted per state group. Groups with no issues are left out.

// Colors are fixed per group rather than taken from the columns, because a group
// spans several columns with their own colors. The label of a group is a message
// under `initiatives.stateGroups`.
const GROUPS: { type: StateType; color: string }[] = [
  { type: 'completed', color: '#22c55e' },
  { type: 'started', color: '#eab308' },
  { type: 'unstarted', color: '#64748b' },
  { type: 'backlog', color: '#a1a1aa' },
  { type: 'canceled', color: '#ef4444' },
];

export default function InitiativeStateBreakdown({
  project,
  initiativeId,
}: {
  project: ProjectDetail;
  initiativeId: number;
}) {
  const t = useTranslations('initiatives');
  const groups = useMemo(() => {
    const stateByColumn = new Map(project.columns.map((c) => [c.id, c.stateType]));
    const counts = new Map<StateType, number>();
    for (const issue of project.issues) {
      if (issue.initiative?.id !== initiativeId) continue;
      const type = stateByColumn.get(issue.columnId);
      if (type) counts.set(type, (counts.get(type) ?? 0) + 1);
    }
    return GROUPS.map((g) => ({ ...g, count: counts.get(g.type) ?? 0 })).filter((g) => g.count);
  }, [project.columns, project.issues, initiativeId]);

  if (groups.length === 0) return null;

  return (
    <section>
      <CycleReportHeading>{t('report.byState')}</CycleReportHeading>
      <div dir="ltr" className="flex h-2 gap-0.5 overflow-hidden rounded-sm">
        {groups.map((g) => (
          <span
            key={g.type}
            className="min-w-1 opacity-90"
            style={{ backgroundColor: g.color, flexGrow: g.count, flexBasis: 0 }}
          />
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
        {groups.map((g) => (
          <span key={g.type} className="flex items-center gap-1.5">
            <span className="size-2 shrink-0 rounded-xs" style={{ backgroundColor: g.color }} />
            {t(`stateGroups.${g.type}`)}
            <span className="font-medium text-foreground tabular-nums">{g.count}</span>
          </span>
        ))}
      </div>
    </section>
  );
}
