import {
  CalendarArrowUp,
  CalendarClock,
  ClipboardClock,
  Clock,
  Hash,
  CirclePlay,
  Box,
  Navigation2,
  Timer,
} from 'lucide-react';
import { memo } from 'react';
import { useTranslations } from 'next-intl';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { cn } from '@/lib/utils';
import { formatDurationShort, formatShortDate } from '@/utils/dates';
import { formatMinutes } from '@/utils/estimate';
import type { DisplayProperty, PropertyKey } from '@/utils/viewSettings';
import {
  AssigneeAvatar,
  DateBadge,
  DelegateAvatar,
  FACT,
  LabelBadge,
  PriorityBadge,
} from '@/components/common/IssueBadges';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import StateIcon from '@/components/common/StateIcon';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
import { useImagePreview } from '../../context/useImagePreview';
import { IssueImagePreview } from '../shared/IssueImagePreview';
import { IssueIdentifier } from '../shared/IssueIdentifier';
import { IssueCardLinks } from './IssueCardLinks';
import { IssueCardSubtasks } from './IssueCardSubtasks';
import { CardPriority } from './CardPriority';
import { CardMemberBadge, cardMembers } from './CardMemberBadge';
import { useDelegateWorking } from '../../context/useDelegateWorking';
import { useDueOverdue } from '../../hooks/useDueOverdue';

// One board card's content. Which properties render is driven by `properties`.
// onOpen opens an issue the card links to; the drag preview passes none.
// Memoized: a card renders again each time a drag moves to another drop target, and its
// content does not change with it.
export const IssueCardBody = memo(function IssueCardBody({
  issue,
  maps,
  properties,
  priorityProjectRef,
  onOpen,
}: {
  issue: BoardIssue;
  maps: Maps;
  properties: PropertyKey[];
  priorityProjectRef?: string;
  onOpen?: (id: number) => void;
}) {
  const preview = useImagePreview(issue);
  const t = useTranslations('workItems');
  const tFields = useTranslations('issue.fields');
  const has = (p: DisplayProperty) => properties.includes(p);
  const type = issue.typeId != null ? maps.typeById.get(issue.typeId) : undefined;
  const assignee =
    issue.assigneeUserId != null ? maps.assigneeById.get(issue.assigneeUserId) : undefined;
  const delegate =
    issue.delegateUserId != null ? maps.assigneeById.get(issue.delegateUserId) : undefined;
  const delegateWorking = useDelegateWorking(issue);
  const initiative = issue.initiative ?? undefined;
  const cycle = issue.cycle ?? undefined;
  const column = maps.columnById.get(issue.columnId);
  const overdue = useDueOverdue(issue.dueDate, column?.stateType);
  const project = has('project') ? maps.projectById.get(issue.projectId) : undefined;
  const source = has('source') ? issue.source : null;
  const leadShown = source !== null || has('id');
  const showPriority = has('priority') && (priorityProjectRef || issue.priority);
  const members = cardMembers(issue, maps, properties);
  const metaShown =
    members.length > 0 ||
    project ||
    has('statusAge') ||
    (has('dueDate') && issue.dueDate) ||
    (has('startDate') && issue.startDate) ||
    (has('type') && type) ||
    (has('initiative') && initiative) ||
    (has('cycle') && cycle) ||
    (has('estimatePoints') && issue.estimatePoints != null) ||
    (has('estimateTime') && issue.estimateMinutes != null) ||
    (has('loggedTime') && issue.loggedMinutes > 0) ||
    (has('labels') && issue.labelIds.length > 0);
  const footerShown =
    has('created') ||
    has('updated') ||
    (has('assignee') && assignee) ||
    (has('delegate') && delegate);

  return (
    <>
      {preview && <IssueImagePreview key={preview} src={preview} />}
      {(leadShown || showPriority) && (
        <div
          className={cn('mb-1.5 flex items-center', leadShown ? 'justify-between' : 'justify-end')}
        >
          {leadShown && (
            <span className="flex min-w-0 items-center gap-1.5">
              {source && <ActorSourceIcon source={source} />}
              {has('id') && (
                <IssueIdentifier
                  issue={issue}
                  className="text-xs leading-4 text-subtle-foreground"
                  onOpenAncestor={onOpen}
                />
              )}
            </span>
          )}
          {showPriority &&
            (priorityProjectRef ? (
              <CardPriority issue={issue} projectRef={priorityProjectRef} />
            ) : (
              issue.priority && <PriorityBadge priority={issue.priority} />
            ))}
        </div>
      )}

      <div className="flex items-start gap-2">
        {has('status') && column && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex h-5 shrink-0 items-center">
                <StateIcon stateType={column.stateType} color={column.color} className="size-3.5" />
              </span>
            </TooltipTrigger>
            <TooltipContent>{column.name}</TooltipContent>
          </Tooltip>
        )}
        <span
          dir="auto"
          className={cn(
            'line-clamp-2 text-sm leading-5 font-medium',
            column?.stateType === 'completed' ? 'text-muted-foreground' : 'text-foreground',
          )}
        >
          {issue.title}
        </span>
      </div>

      {metaShown && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          {project && (
            <Badge variant="outline" className={FACT}>
              <Box className="size-2.5" />
              {project.name}
            </Badge>
          )}
          {has('statusAge') && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge variant="outline" className={cn(FACT, 'text-subtle-foreground')}>
                  <Timer className="size-2.5" />
                  {formatDurationShort(issue.statusSince)}
                </Badge>
              </TooltipTrigger>
              <TooltipContent>
                {t('statusSince', { date: formatShortDate(issue.statusSince) })}
              </TooltipContent>
            </Tooltip>
          )}
          {has('startDate') && issue.startDate && (
            <DateBadge
              icon={<CalendarArrowUp className="size-2.5" />}
              date={issue.startDate}
              label={t('columns.startDate')}
            />
          )}
          {has('dueDate') && issue.dueDate && (
            <DateBadge
              icon={<CalendarClock className="size-2.5" />}
              date={issue.dueDate}
              label={t('columns.dueDate')}
              overdue={overdue}
            />
          )}
          {has('type') && type && (
            <Badge variant="outline" className={FACT}>
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: type.color }}
              />
              {type.name}
            </Badge>
          )}
          {has('initiative') && initiative && (
            <Badge variant="outline" className={cn(FACT, 'max-w-full')}>
              <Navigation2 className="size-2.5 shrink-0" />
              <span className="truncate">{initiative.title}</span>
            </Badge>
          )}
          {has('cycle') && cycle && (
            <Badge variant="outline" className={cn(FACT, 'max-w-full')}>
              <CirclePlay className="size-2.5 shrink-0" />
              <span className="truncate">{cycle.name}</span>
            </Badge>
          )}
          {has('estimatePoints') && issue.estimatePoints != null && (
            <Badge variant="outline" className={FACT}>
              <Hash className="size-2.5" />
              {issue.estimatePoints}
            </Badge>
          )}
          {has('estimateTime') && issue.estimateMinutes != null && (
            <Badge variant="outline" className={FACT}>
              <Clock className="size-2.5" />
              {formatMinutes(issue.estimateMinutes)}
            </Badge>
          )}
          {has('loggedTime') && issue.loggedMinutes > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge variant="outline" className={FACT}>
                  <ClipboardClock className="size-2.5" />
                  {formatMinutes(issue.loggedMinutes)}
                </Badge>
              </TooltipTrigger>
              <TooltipContent>
                {tFields('timeLoggedValue', { time: formatMinutes(issue.loggedMinutes) })}
              </TooltipContent>
            </Tooltip>
          )}
          {has('labels') &&
            issue.labelIds.map((id) => {
              const label = maps.labelById.get(id);
              if (!label) return null;
              return <LabelBadge key={id} color={label.color} name={label.name} />;
            })}
          {members.map(({ field, people }) => (
            <CardMemberBadge key={field.id} name={field.name} people={people} />
          ))}
        </div>
      )}

      {footerShown && (
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-[11px] leading-4 text-subtle-foreground">
            {has('created') && t('createdOn', { date: formatShortDate(issue.createdAt) })}
            {has('created') && has('updated') && ' · '}
            {has('updated') && t('updatedOn', { date: formatShortDate(issue.updatedAt) })}
          </span>
          {/* Negative spacing so a delegate and an assignee shown together
              overlap; the ring in the card color keeps them separated. */}
          <div className="flex items-center -space-x-1.5">
            {has('delegate') && delegate && (
              <DelegateAvatar
                name={delegate.name}
                image={delegate.image}
                working={delegateWorking}
                className="ring-2 ring-[var(--kanban-card)]"
              />
            )}
            {has('assignee') && assignee && (
              <AssigneeAvatar
                name={assignee.name}
                image={assignee.image}
                className="ring-2 ring-[var(--kanban-card)]"
              />
            )}
          </div>
        </div>
      )}

      <IssueCardSubtasks
        issueId={issue.id}
        maps={maps}
        showSource={has('source')}
        onOpen={onOpen}
      />
      <IssueCardLinks links={issue.links} maps={maps} showSource={has('source')} onOpen={onOpen} />
    </>
  );
});
