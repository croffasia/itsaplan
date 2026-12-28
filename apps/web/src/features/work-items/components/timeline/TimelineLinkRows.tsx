import type { IssueLinkRef } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { issueColor, type Maps } from '@/utils/project';
import { cn } from '@/lib/utils';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
import { TimelineRowShell } from '@/components/common/timeline/TimelineRowShell';
import type { TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import { useLinkRelationLabel } from '@/hooks/useLinkRelationLabel';
import { useIssueLinks } from '../../context/useIssueLinks';
import { effSpan, LINK_ROW_H, MIN_TITLED_BAR_W, type TimelineColumn } from '../../utils/timeline';
import { TimelineCells } from './TimelineCells';

// The issue's relations as sub-rows under its timeline row: the relation, the
// linked issue and its property cells on the left, that issue's own bar on the day
// track. The bars are
// read-only — the linked issue has its own row to be dragged on — and a click
// opens it.
export function TimelineLinkRows({
  project,
  links: refs,
  indented,
  maps,
  columns,
  readOnly,
  track,
  onOpen,
}: {
  project: ProjectDetail;
  links: IssueLinkRef[] | undefined;
  // Follows the parent row's indent, so the sub-rows stay nested under it.
  indented: boolean;
  maps: Maps;
  columns: TimelineColumn[];
  readOnly: boolean;
  track: TimelineTrack;
  onOpen: (id: number) => void;
}) {
  const relationLabel = useLinkRelationLabel();
  const links = useIssueLinks(refs);

  return (
    <>
      {links.map((link, index) => {
        const span = effSpan(link.issue);
        const rect = track.spanToRect(span.start, span.end);
        // Relations are grouped by sort order, so only the first row of a run
        // names it; the rows under it read as the same relation.
        const named = links[index - 1]?.relation !== link.relation;
        return (
          <TimelineRowShell
            key={link.id}
            track={track}
            height={LINK_ROW_H}
            className={cn('border-dashed hover:bg-accent/40', named && index > 0 && 'border-t')}
            // Tailwind sets the border style on every side at once, and the row's
            // own separator stays dashed, so the group divider is solid here.
            style={{ borderTopStyle: 'solid' }}
            label={
              <>
                <div
                  className={cn(
                    'flex min-w-0 flex-1 cursor-pointer items-center gap-2 overflow-hidden pe-3 text-xs text-muted-foreground',
                    indented ? 'ps-13' : 'ps-9',
                  )}
                  onClick={(e) => {
                    e.preventDefault();
                    onOpen(link.issue.id);
                  }}
                >
                  {/* Fixed width so the identifiers stay in one column when a row
                      leaves its relation unnamed. */}
                  <span className="w-20 shrink-0 text-subtle-foreground">
                    {named && relationLabel(link.relation)}
                  </span>
                  {link.issue.source && <ActorSourceIcon source={link.issue.source} />}
                  <span className="shrink-0 text-subtle-foreground tabular-nums">
                    {link.issue.identifier}
                  </span>
                  <span dir="auto" className="min-w-0 flex-1 truncate">
                    {link.issue.title}
                  </span>
                </div>
                {columns.length > 0 && (
                  <TimelineCells
                    project={project}
                    issue={link.issue}
                    maps={maps}
                    columns={columns}
                    readOnly={readOnly}
                  />
                )}
              </>
            }
          >
            <div
              onClick={(e) => {
                e.preventDefault();
                onOpen(link.issue.id);
              }}
              className="absolute top-1/2 z-10 flex h-4 -translate-y-1/2 cursor-pointer items-center rounded px-1.5 text-white opacity-60"
              style={{
                insetInlineStart: rect.left,
                width: rect.width,
                backgroundColor: issueColor(link.issue, maps),
              }}
            >
              {rect.width >= MIN_TITLED_BAR_W && (
                <span dir="auto" className="truncate text-[10px] leading-none">
                  {link.issue.title}
                </span>
              )}
            </div>
          </TimelineRowShell>
        );
      })}
    </>
  );
}
