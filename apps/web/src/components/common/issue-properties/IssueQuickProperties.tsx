import { cn } from '@/lib/utils';
import { BARE_PILLS } from '@/utils/barePills';
import { useIssuePropertyRows, type IssuePropertyRowsInput } from '@/hooks/useIssuePropertyRows';
import { summaryRows } from '@/utils/propertySummary';
import IssuePropertyPill from './IssuePropertyPill';

// The state, priority, people and due date as one row under the title of an issue shown
// in one column, so they are in view as it opens.
export default function IssueQuickProperties({
  className,
  ...input
}: IssuePropertyRowsInput & { className?: string }) {
  const rows = summaryRows(useIssuePropertyRows(input).flatMap((group) => group.rows));

  return (
    <div
      className={cn(
        '-ms-2.5 mt-2 flex min-w-0 flex-wrap items-center gap-0.5',
        BARE_PILLS,
        className,
      )}
    >
      {rows.map((row) => (
        <IssuePropertyPill key={row.key} row={row} />
      ))}
    </div>
  );
}
