import type { ReactNode } from 'react';
import { Hash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { IssueSearchHit } from '@/lib/api/endpoints/issues';
import { cn } from '@/lib/utils';
import { CommandGroup, CommandItem, CommandSeparator } from '@/components/ui/command';
import ArchivedBadge from '@/components/common/ArchivedBadge';
import Avatar from '@/components/common/Avatar';
import MarkedText from '@/components/common/MarkedText';
import StateIcon from '@/components/common/StateIcon';
import SourceMark from '@/components/common/git/SourceMark';

// A palette group of issue hits, in the order the server ranked them. A value is the
// group's prefix (see commandFilter) and the hit's index, from valueOffset when one
// kind of result spans several groups. Each row shows the status and the assignee,
// marks the search words, and quotes the text a hit was found in when its title lacks
// one. While fetching with no hits yet, one row says the search is running.
export default function CommandPaletteIssues<T extends IssueSearchHit>({
  heading,
  hits,
  prefix,
  words,
  fetching,
  valueOffset = 0,
  onOpenIssue,
}: {
  heading: ReactNode;
  hits: T[];
  prefix: string;
  words: string[];
  fetching: boolean;
  valueOffset?: number;
  onOpenIssue: (hit: T) => void;
}) {
  const t = useTranslations('palette');
  return (
    <>
      <CommandSeparator />
      <CommandGroup heading={heading}>
        {hits.length === 0 && fetching && (
          <CommandItem value={`${prefix}${valueOffset}`} disabled>
            <Hash />
            <span className="text-muted-foreground">{t('searching')}</span>
          </CommandItem>
        )}
        {hits.map((issue, i) => {
          const closed =
            issue.column.stateType === 'completed' || issue.column.stateType === 'canceled';
          return (
            <CommandItem
              key={issue.id}
              value={`${prefix}${valueOffset + i}`}
              onSelect={() => onOpenIssue(issue)}
            >
              <span title={issue.column.name} className="flex shrink-0">
                <StateIcon stateType={issue.column.stateType} color={issue.column.color} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span dir="auto" className={cn('truncate', closed && 'text-muted-foreground')}>
                  <MarkedText text={issue.title} words={words} />
                </span>
                {issue.snippet && (
                  <span dir="auto" className="truncate text-xs text-muted-foreground">
                    <MarkedText text={issue.snippet} words={words} />
                  </span>
                )}
              </span>
              {issue.archived && <ArchivedBadge />}
              {issue.source && <SourceMark source={issue.source} />}
              {issue.assignee && (
                <Avatar
                  name={issue.assignee.name}
                  image={issue.assignee.image}
                  title={issue.assignee.name}
                />
              )}
              <span dir="ltr" className="shrink-0 font-mono text-xs text-muted-foreground">
                {issue.identifier}
              </span>
            </CommandItem>
          );
        })}
      </CommandGroup>
    </>
  );
}
