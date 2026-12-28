import Link from 'next/link';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { formatShortDate } from '@/utils/dates';
import { healthColor } from '@/utils/initiativeMeta';
import { initiativeLink } from '@/utils/paths';
import ProgressBar from '@/components/common/ProgressBar';

// One open initiative: its health, title, progress and target date. It opens in the
// dashboard's project (`projectRef`), or under Home.
export default function InitiativesWidgetRow({
  initiative,
  projectRef,
}: {
  initiative: Initiative;
  projectRef: string | null;
}) {
  const ws = useWorkspaceSlug();
  return (
    <Link
      href={initiativeLink(ws, initiative.id, projectRef)}
      className="grid h-9 grid-cols-[minmax(0,1fr)_auto_3.5rem] items-center gap-3 rounded-md px-2 hover:bg-accent/40"
    >
      <span className="flex min-w-0 items-center gap-2 text-sm">
        <span
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: healthColor(initiative.health) }}
        />
        <span dir="auto" className="truncate">
          {initiative.title}
        </span>
      </span>
      <ProgressBar progress={initiative.progress} />
      <span className="text-end text-xs text-muted-foreground tabular-nums">
        {initiative.targetDate ? formatShortDate(initiative.targetDate) : ''}
      </span>
    </Link>
  );
}
