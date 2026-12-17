import { useTranslations } from 'next-intl';
import type { CrossProjectIssueHit } from '@/lib/api/endpoints/issues';
import { OTHER_ISSUE_PREFIX } from '@/utils/commandFilter';
import CommandPaletteIssues from './CommandPaletteIssues';

// The other projects' hits, one group per project in the order the server ranks
// their best hit. Values are numbered across the groups, so they stay unique and cmdk
// keeps that order. With no hits yet, a fetching search shows one searching row; one
// that is not fetching shows nothing.
export default function CommandPaletteOtherIssues({
  hits,
  words,
  fetching,
  onOpenIssue,
}: {
  hits: CrossProjectIssueHit[];
  words: string[];
  fetching: boolean;
  onOpenIssue: (hit: CrossProjectIssueHit) => void;
}) {
  const t = useTranslations('palette');
  if (hits.length === 0) {
    if (!fetching) return null;
    return (
      <CommandPaletteIssues
        heading={t('issues')}
        hits={[]}
        prefix={OTHER_ISSUE_PREFIX}
        words={words}
        fetching
        onOpenIssue={onOpenIssue}
      />
    );
  }
  const groups = new Map<number, CrossProjectIssueHit[]>();
  for (const hit of hits) {
    const group = groups.get(hit.projectId);
    if (group) group.push(hit);
    else groups.set(hit.projectId, [hit]);
  }
  let offset = 0;
  return [...groups.values()].map((group) => {
    const [first] = group;
    const valueOffset = offset;
    offset += group.length;
    return (
      <CommandPaletteIssues
        key={first!.projectId}
        heading={
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">
              {first!.teamName} / {first!.projectName}
            </span>
            <span className="shrink-0 font-mono">{first!.projectKey}</span>
          </span>
        }
        hits={group}
        prefix={OTHER_ISSUE_PREFIX}
        words={words}
        fetching={false}
        valueOffset={valueOffset}
        onOpenIssue={onOpenIssue}
      />
    );
  });
}
