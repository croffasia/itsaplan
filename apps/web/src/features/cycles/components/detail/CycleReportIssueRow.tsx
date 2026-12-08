import type { ReactNode } from 'react';
import type { CycleReportIssue } from '@/lib/api/endpoints/cycles';
import { useShell } from '@/context/shellContext';

// One issue in a list of the cycle's report: its key, its title and one detail. Opens
// the issue the way the reader opens issues.
export default function CycleReportIssueRow({
  issue,
  detail,
}: {
  issue: Pick<CycleReportIssue, 'id' | 'sequenceNumber' | 'title'>;
  detail: ReactNode;
}) {
  const { project, onOpenIssue } = useShell();

  return (
    <button
      type="button"
      onClick={() => onOpenIssue(issue.id)}
      className="grid w-full grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3 border-b py-2 text-start text-sm hover:bg-accent/40"
    >
      <span className="text-xs text-muted-foreground tabular-nums">
        {project?.project.key}-{issue.sequenceNumber}
      </span>
      <span dir="auto" className="truncate">
        {issue.title}
      </span>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">{detail}</span>
    </button>
  );
}
