import { useTranslations } from 'next-intl';
import { useRecentIssues } from '@/hooks/useRecentIssues';
import { useRecentIssuesQuery } from '@/services/issues.service';
import { ISSUE_PREFIX } from '@/utils/commandFilter';
import CommandPaletteIssues from './CommandPaletteIssues';

// The issues the user opened last in the open project, shown before anything is typed.
export default function CommandPaletteRecentIssues({
  projectKey,
  onOpenIssue,
}: {
  projectKey: string;
  onOpenIssue: (sequenceNumber: number) => void;
}) {
  const t = useTranslations('palette');
  const recent = useRecentIssues(projectKey);
  const hits = useRecentIssuesQuery(projectKey, recent.ids).data ?? [];
  if (!hits.length) return null;
  return (
    <CommandPaletteIssues
      heading={t('recentIssues')}
      hits={hits}
      prefix={ISSUE_PREFIX}
      words={[]}
      fetching={false}
      onOpenIssue={(hit) => onOpenIssue(hit.sequenceNumber)}
    />
  );
}
