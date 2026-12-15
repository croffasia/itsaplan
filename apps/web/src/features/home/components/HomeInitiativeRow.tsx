import Link from 'next/link';
import { Navigation2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { cn } from '@/lib/utils';
import { daysBetween, parseDate } from '@/utils/dates';
import { homeInitiativePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useDueText } from '../hooks/useDueText';
import { homeDue } from '../utils/homeDue';

// An initiative the user owns, in a home list: how late it is, that it is off track, or when it
// is due. It opens the initiative's page under Home.
export default function HomeInitiativeRow({
  initiative,
  today,
  weekEnd,
}: {
  initiative: Initiative;
  today: string;
  weekEnd: string;
}) {
  const t = useTranslations('initiatives');
  const ws = useWorkspaceSlug();
  const dueText = useDueText();
  const due = homeDue(initiative.targetDate, today, weekEnd);
  const target = parseDate(initiative.targetDate);
  let meta = dueText(due, initiative.targetDate, true);
  if (due === 'overdue' && target) {
    meta = t('dates.late', { days: daysBetween(target, parseDate(today)!) });
  } else if (initiative.health === 'off_track') {
    meta = t('health.off_track');
  }

  return (
    <Link
      href={homeInitiativePath(ws, initiative.id)}
      className="flex h-10 items-center gap-3 rounded-lg px-3 text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
    >
      <Navigation2 className="size-3.5 shrink-0 text-muted-foreground" />
      <span dir="auto" className="min-w-0 flex-1 truncate font-medium">
        {initiative.title}
      </span>
      <span
        className={cn(
          'w-36 shrink-0 truncate text-end text-xs text-muted-foreground',
          (due === 'overdue' || initiative.health === 'off_track') && 'text-destructive',
        )}
      >
        {meta}
      </span>
    </Link>
  );
}
