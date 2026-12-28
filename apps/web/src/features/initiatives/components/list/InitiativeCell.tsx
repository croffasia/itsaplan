import { Minus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { AssigneeAvatar, LabelBadge } from '@/components/common/IssueBadges';
import { PriorityIcon } from '@/components/common/IssueIcons';
import { usePriorityLabel } from '@/hooks/usePriorityLabel';
import ProgressBar from '@/components/common/ProgressBar';
import HealthBadge from '@/components/common/HealthBadge';
import InitiativeGlobalChip from '../shared/InitiativeGlobalChip';
import type { InitiativeColumn } from '../../utils/initiativesDisplay';
import InitiativeDates from './InitiativeDates';

// What one column of the table shows for an initiative. A global one has no lead team, so the
// team column shows its Global chip.
export default function InitiativeCell({
  column,
  initiative,
  late,
}: {
  column: InitiativeColumn;
  initiative: Initiative;
  late: boolean;
}) {
  const t = useTranslations('initiatives');
  const priorityLabel = usePriorityLabel();

  switch (column) {
    case 'team':
      return initiative.team ? (
        <span dir="auto" className="block truncate text-sm text-muted-foreground">
          {initiative.team.name}
        </span>
      ) : (
        <InitiativeGlobalChip projects={initiative.projects} />
      );
    case 'priority':
      return initiative.priority ? (
        <span className="flex items-center gap-1.5 text-sm">
          <PriorityIcon priority={initiative.priority} className="size-3.5" />
          <span className="text-muted-foreground">{priorityLabel(initiative.priority)}</span>
        </span>
      ) : (
        <Minus className="size-3.5 text-faint-foreground" />
      );
    case 'owner':
      return initiative.owner ? (
        <span className="flex min-w-0 items-center gap-1.5 text-sm">
          <AssigneeAvatar name={initiative.owner.name} image={initiative.owner.image} />
          <span className="truncate text-muted-foreground">{initiative.owner.name}</span>
        </span>
      ) : (
        <span className="text-sm text-muted-foreground">{t('noOwner')}</span>
      );
    case 'dates':
      return (
        <span className="text-xs text-muted-foreground">
          <InitiativeDates initiative={initiative} late={late} />
        </span>
      );
    case 'progress':
      return <ProgressBar progress={initiative.progress} />;
    case 'health':
      return initiative.health ? (
        <HealthBadge health={initiative.health} />
      ) : (
        <span className="text-xs text-faint-foreground">—</span>
      );
    case 'labels':
      return initiative.labels.length > 0 ? (
        <span className="flex min-w-0 flex-wrap gap-x-2.5 gap-y-1">
          {initiative.labels.map((label) => (
            <LabelBadge
              key={label.id}
              color={label.color}
              name={label.name}
              className="text-[10px] font-medium"
            />
          ))}
        </span>
      ) : (
        <span className="text-xs text-faint-foreground">—</span>
      );
  }
}
