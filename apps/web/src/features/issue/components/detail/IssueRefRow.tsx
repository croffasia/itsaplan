import { X } from 'lucide-react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueRef } from '@/lib/api/endpoints/issues';
import { issuePath } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import PopoverPick from '@/components/common/fields/PopoverPick';
import ArchivedBadge from '@/components/common/ArchivedBadge';
import IssueLink from '@/components/common/IssueLink';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
import {
  historyScrollRestorationAnchorProps,
  historyScrollRestorationLinkProps,
} from '@/hooks/useHistoryScrollRestoration';
import StateIcon from '@/components/common/StateIcon';
import { AssigneeAvatar } from '@/components/common/IssueBadges';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';

// One other issue in the Links or Subtasks panel — the far end of a relation, a subtask, or
// the parent an issue hangs under — with its status icon and its assignee's avatar, opening
// its page on click, or in the side panel when the row is in it. The icon changes the status,
// the way the board's does. A done or canceled issue reads muted. onRemove and onChangeState
// are absent when the member cannot edit; removeLabel names what removing it does, for the
// screen reader. A public share has no issue pages to link to, so it passes onOpen and the
// row opens the issue where it stands; a share that cannot open it at all (a single shared
// issue) passes neither and the row only names it.
export default function IssueRefRow({
  project,
  issue,
  scrollAnchorKey,
  removeLabel,
  onRemove,
  onChangeState,
  onOpen,
  readOnly,
}: {
  project: ProjectDetail;
  issue: IssueRef;
  scrollAnchorKey: string;
  removeLabel: string;
  onRemove?: () => void;
  onChangeState?: (columnId: number) => void;
  onOpen?: () => void;
  readOnly?: boolean;
}) {
  const t = useTranslations('issue.fieldSelects');
  const column = project.columns.find((c) => c.id === issue.columnId);
  const closed = column?.stateType === 'completed' || column?.stateType === 'canceled';
  // Nobody when the assignee is not in this project's list: an issue of another
  // project, or a share that names no one.
  const assignee = project.assignees.find((a) => a.userId === issue.assigneeUserId);
  const label = (
    <>
      <span className="flex items-center gap-1.5 text-[13px] text-subtle-foreground tabular-nums">
        {issue.source && <ActorSourceIcon source={issue.source} />}
        {issue.identifier}
      </span>
      <span className="flex min-w-0 items-center gap-2">
        <span dir="auto" className={cn('truncate text-sm', closed && 'text-subtle-foreground')}>
          {issue.title}
        </span>
        {issue.archived && <ArchivedBadge />}
        {assignee && (
          <AssigneeAvatar name={assignee.name} image={assignee.image} className="ms-auto" />
        )}
      </span>
    </>
  );
  const labelClass = 'col-span-2 col-start-2 grid grid-cols-subgrid items-center';

  function renderName() {
    if (onOpen)
      return (
        <button type="button" onClick={onOpen} className={`${labelClass} text-start`}>
          {label}
        </button>
      );
    if (readOnly) return <div className={labelClass}>{label}</div>;
    return (
      <IssueLink
        {...historyScrollRestorationLinkProps}
        {...historyScrollRestorationAnchorProps(scrollAnchorKey)}
        issueId={issue.id}
        href={issuePath(project.project.workspaceSlug, project.project.ref, issue.sequenceNumber)}
        className={labelClass}
      >
        {label}
      </IssueLink>
    );
  }

  const stateIcon = column && <StateIcon stateType={column.stateType} color={column.color} />;

  return (
    <div className="group col-span-full grid min-h-9 grid-cols-subgrid items-center rounded-md px-2 hover:bg-accent/50">
      {column &&
        (onChangeState ? (
          <PopoverPick
            align="start"
            inputPlaceholder={t('changeState')}
            emptyText={t('noState')}
            trigger={
              <button
                type="button"
                className="col-start-1 flex rounded-sm"
                title={column.name}
                aria-label={t('changeState')}
              >
                {stateIcon}
              </button>
            }
            items={project.columns.map((c) => ({
              key: String(c.id),
              search: c.name,
              icon: <StateIcon stateType={c.stateType} color={c.color} />,
              label: c.name,
              selected: c.id === column.id,
              onSelect: () => onChangeState(c.id),
            }))}
          />
        ) : (
          <span className="col-start-1 flex" title={column.name}>
            {stateIcon}
          </span>
        ))}
      {renderName()}
      {onRemove && (
        <Button
          variant="ghost"
          size="icon"
          className="col-start-4 size-6 text-subtle-foreground opacity-0 group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100 max-sm:opacity-100"
          aria-label={removeLabel}
          onClick={onRemove}
        >
          <X className="size-3.5" />
        </Button>
      )}
    </div>
  );
}
