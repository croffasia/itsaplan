import type { IssueLinkRef } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { cn } from '@/lib/utils';
import { useLinkRelationLabel } from '@/hooks/useLinkRelationLabel';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
import StateIcon from '@/components/common/StateIcon';
import { useIssueLinks } from '../../context/useIssueLinks';

// The row's relations, as indented sub-rows under it: the relation, the linked
// issue's state, its identifier and title. A click opens the linked issue rather
// than the row's own one.
export function TableRowLinks({
  links: refs,
  maps,
  showSource,
  onOpenIssue,
}: {
  links: IssueLinkRef[] | undefined;
  maps: Maps;
  showSource: boolean;
  onOpenIssue: (id: number) => void;
}) {
  const relationLabel = useLinkRelationLabel();
  const links = useIssueLinks(refs);
  if (links.length === 0) return null;

  return (
    <div className="col-span-full flex flex-col ps-6 pt-1">
      {links.map((link, index) => {
        const column = maps.columnById.get(link.issue.columnId);
        // Relations are grouped by sort order, so only the first row of a run
        // names it; the rows under it read as the same relation.
        const named = links[index - 1]?.relation !== link.relation;
        return (
          // The divider sits on a wrapper so the row keeps its own padding.
          <div
            key={link.id}
            className={cn(
              'flex flex-col',
              named && index > 0 && 'mt-1 border-t border-border/40 pt-1',
            )}
          >
            <button
              type="button"
              className="flex min-w-0 items-center gap-2 rounded py-0.5 text-start text-xs text-muted-foreground hover:text-foreground"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onOpenIssue(link.issue.id);
              }}
            >
              <span className="w-24 shrink-0 text-subtle-foreground">
                {named && relationLabel(link.relation)}
              </span>
              {column && (
                <StateIcon
                  stateType={column.stateType}
                  color={column.color}
                  className="size-3.5 shrink-0"
                />
              )}
              {showSource && link.issue.source && <ActorSourceIcon source={link.issue.source} />}
              <span className="shrink-0 text-subtle-foreground tabular-nums">
                {link.issue.identifier}
              </span>
              <span dir="auto" className="truncate">
                {link.issue.title}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
