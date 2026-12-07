'use client';

import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useShell } from '@/context/shellContext';
import useCyclePerson from '@/hooks/useCyclePerson';
import Avatar from '@/components/common/Avatar';
import CycleReportHeading from '@/components/common/cycle-report/CycleReportHeading';

// The initiative's issues in a started column, so the tab shows what is being worked on and
// by whom.
export default function InitiativeInProgress({
  project,
  initiativeId,
}: {
  project: ProjectDetail;
  initiativeId: number;
}) {
  const t = useTranslations('initiatives.report');
  const { onOpenIssue } = useShell();
  const person = useCyclePerson(project);
  const started = project.columns
    .filter((column) => column.stateType === 'started')
    .sort((a, b) => a.position - b.position);
  const rows = started.flatMap((column) =>
    project.issues
      .filter((issue) => issue.columnId === column.id && issue.initiative?.id === initiativeId)
      .map((issue) => ({ issue, column })),
  );
  if (rows.length === 0) return null;
  const images = new Map(project.assignees.map((a) => [a.userId, a.image]));

  return (
    <section>
      <CycleReportHeading>{t('inProgress', { count: rows.length })}</CycleReportHeading>
      {rows.map(({ issue, column }) => (
        <button
          key={issue.id}
          type="button"
          onClick={() => onOpenIssue(issue.id)}
          className="grid h-8 w-full grid-cols-[64px_minmax(0,1fr)_auto_20px] items-center gap-3 text-start text-sm hover:bg-accent/40"
        >
          <span className="text-xs text-muted-foreground tabular-nums">
            {project.project.key}-{issue.sequenceNumber}
          </span>
          <span dir="auto" className="truncate">
            {issue.title}
          </span>
          <span dir="auto" className="text-xs text-muted-foreground">
            {column.name}
          </span>
          {issue.assigneeUserId ? (
            <Avatar
              name={person(issue.assigneeUserId)}
              image={images.get(issue.assigneeUserId)}
              title={person(issue.assigneeUserId)}
            />
          ) : (
            <span />
          )}
        </button>
      ))}
    </section>
  );
}
