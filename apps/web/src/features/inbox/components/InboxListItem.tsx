'use client';

import { useState } from 'react';
import {
  AtSign,
  Bell,
  CircleDot,
  Clock,
  MessageSquare,
  MoreHorizontal,
  SmilePlus,
  UserPlus,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useNotificationKinds } from '@/cloud';
import type { Notification, NotificationType } from '@/lib/api/endpoints/notifications';
import { formatDurationShort } from '@/utils/dates';
import { notificationEventText, notificationSubject } from '@/utils/inboxNotification';
import { notificationKindOf } from '@/utils/notificationKinds';
import { cn } from '@/lib/utils';
import HomeScopePath from '@/components/common/home-scope/HomeScopePath';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import InboxItemActions from './InboxItemActions';
import InboxSnoozeCalendar from './InboxSnoozeCalendar';

const TYPE_ICON: Record<NotificationType, LucideIcon> = {
  assigned: UserRound,
  mentioned: AtSign,
  commented: MessageSquare,
  state_changed: CircleDot,
  reacted: SmilePlus,
  join_request: UserPlus,
};

const dropdownMenu = {
  Item: DropdownMenuItem,
  Separator: DropdownMenuSeparator,
  Sub: DropdownMenuSub,
  SubTrigger: DropdownMenuSubTrigger,
  SubContent: DropdownMenuSubContent,
};

const contextMenu = {
  Item: ContextMenuItem,
  Separator: ContextMenuSeparator,
  Sub: ContextMenuSub,
  SubTrigger: ContextMenuSubTrigger,
  SubContent: ContextMenuSubContent,
};

// One inbox row: the issue identifier and title or the document title, the event line,
// elapsed time, an unread dot, and the actions menu (opened from the "…" button or a
// right-click). In the inbox of all projects `path` puts the workspace and the team over it and
// the project first in the event line. Read rows are dimmed. Clicking the row selects it; the
// menu handles its own clicks without selecting.
export default function InboxListItem({
  notification: n,
  path,
  selected,
  onSelect,
  onToggleRead,
  onSnooze,
  onDelete,
}: {
  notification: Notification;
  path: string[] | null;
  selected: boolean;
  onSelect: () => void;
  onToggleRead: (read: boolean) => void;
  onSnooze: (until: string | null) => void;
  onDelete: () => void;
}) {
  const tCommon = useTranslations('common');
  const te = useTranslations('inbox.event');
  const tDocuments = useTranslations('documents');
  const [pickOpen, setPickOpen] = useState(false);
  const kind = notificationKindOf(useNotificationKinds(), n);
  // An extension's kinds may load after its notifications.
  const Icon =
    kind?.types.find(({ type }) => type === n.type)?.Icon ??
    TYPE_ICON[n.type as NotificationType] ??
    Bell;
  const subject = notificationSubject(n, tDocuments('untitled'));
  const place = path?.slice(0, -1) ?? [];
  const projectName = path?.at(-1);
  const event = notificationEventText(n, te);
  const eventText = projectName ? `${projectName} · ${event}` : event;
  const unread = n.readAt == null;
  const snoozed = n.snoozedUntil != null && new Date(n.snoozedUntil).getTime() > Date.now();

  const actionsProps = {
    unread,
    snoozed,
    onToggleRead,
    onSnooze,
    onDelete,
    // Opening the calendar as the menu closes fights for focus; defer a frame.
    onPickDate: () => requestAnimationFrame(() => setPickOpen(true)),
  };

  const aside = (
    <div className="flex shrink-0 items-center gap-2">
      <span className="text-xs text-muted-foreground group-hover:hidden">
        {formatDurationShort(n.createdAt)}
      </span>
      {unread && <span className="size-2 rounded-full bg-primary group-hover:hidden" />}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="hidden size-6 group-hover:flex data-[state=open]:flex"
            onClick={(e) => e.stopPropagation()}
            title={tCommon('more')}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
          <InboxItemActions menu={dropdownMenu} {...actionsProps} />
        </DropdownMenuContent>
      </DropdownMenu>

      <InboxSnoozeCalendar open={pickOpen} onOpenChange={setPickOpen} onPick={onSnooze} />
    </div>
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          role="button"
          tabIndex={0}
          onClick={onSelect}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect()}
          className={cn(
            'group flex w-full flex-col gap-1.5 border-b px-4 py-3 text-start transition-colors',
            selected ? 'bg-accent' : 'hover:bg-accent/50',
          )}
        >
          {place.length > 0 && (
            <div className="flex h-5 items-center gap-3 ps-7">
              <HomeScopePath names={place} />
              {aside}
            </div>
          )}
          <div className="flex w-full items-start gap-3">
            <Icon
              className={cn(
                'mt-0.5 size-4 shrink-0',
                unread ? 'text-foreground' : 'text-muted-foreground',
              )}
            />
            <div className="min-w-0 flex-1">
              <span
                className={cn(
                  'block truncate text-sm',
                  unread ? 'font-medium text-foreground' : 'text-muted-foreground',
                )}
              >
                {subject}
              </span>
              <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                {snoozed && <Clock className="size-3 shrink-0" />}
                {/* Truncating the flex row instead would drop the ellipsis. */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="truncate">{eventText}</span>
                  </TooltipTrigger>
                  <TooltipContent>{eventText}</TooltipContent>
                </Tooltip>
              </span>
            </div>
            {place.length === 0 && <div className="pt-0.5">{aside}</div>}
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <InboxItemActions menu={contextMenu} {...actionsProps} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
