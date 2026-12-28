import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { formatShortDate } from '@/utils/dates';
import { usePriorityLabel } from '@/hooks/usePriorityLabel';
import { cn } from '@/lib/utils';
import Avatar from './Avatar';
import { PriorityIcon } from './IssueIcons';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// Small issue display badges shared by the board card, the table cells and the
// initiatives list.

// One fact in a row of them: a label, a date, an estimate. Its icon is quieter than its value.
export const FACT =
  'rounded-none border-0 p-0 text-xs leading-4 font-normal text-muted-foreground [&>svg]:text-subtle-foreground';

// Priority glyph with a "<priority> priority" tooltip.
export function PriorityBadge({
  priority,
  className = 'size-3.5',
}: {
  priority: string;
  className?: string;
}) {
  const t = useTranslations('common.priority');
  const priorityLabel = usePriorityLabel();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">
          <PriorityIcon priority={priority} className={className} />
        </span>
      </TooltipTrigger>
      <TooltipContent>{t('tooltip', { priority: priorityLabel(priority) })}</TooltipContent>
    </Tooltip>
  );
}

// A single label behind its colored dot.
export function LabelBadge({
  color,
  name,
  className,
}: {
  color: string;
  name: string;
  className?: string;
}) {
  return (
    <Badge variant="outline" className={cn(FACT, className)}>
      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
      {name}
    </Badge>
  );
}

// A calendar icon (passed in, since start vs due use different glyphs) plus the short
// date, red when overdue. `label` names which date it is, in a tooltip.
export function DateBadge({
  icon,
  date,
  label,
  overdue,
}: {
  icon: ReactNode;
  date: string;
  label: string;
  overdue?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className={cn(FACT, overdue && 'text-destructive-text')}>
          {icon}
          {formatShortDate(date)}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

// An assignee avatar with their name in a tooltip.
export function AssigneeAvatar({
  name,
  image,
  className,
}: {
  name: string;
  image?: string | null;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Avatar name={name} image={image} className={className} />
      </TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>
  );
}

// A delegate (AI agent) avatar. Same avatar as the agent gets on its comments,
// so the same face identifies it everywhere. Its outline pulses while the agent works on the issue.
export function DelegateAvatar({
  name,
  image,
  working = false,
  className,
}: {
  name: string;
  image?: string | null;
  working?: boolean;
  className?: string;
}) {
  const t = useTranslations('common.delegate');
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Avatar name={name} image={image} className={cn(className, working && 'agent-working')} />
      </TooltipTrigger>
      <TooltipContent>{working ? t('working', { name }) : t('tooltip', { name })}</TooltipContent>
    </Tooltip>
  );
}
