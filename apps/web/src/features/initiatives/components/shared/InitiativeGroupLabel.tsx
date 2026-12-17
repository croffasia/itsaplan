import { Globe, Minus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type {
  InitiativeGroup,
  InitiativeGrouping,
  InitiativeStatus,
} from '@/lib/api/endpoints/initiatives';
import { AssigneeAvatar } from '@/components/common/IssueBadges';
import { PriorityIcon } from '@/components/common/IssueIcons';
import { usePriorityLabel } from '@/hooks/usePriorityLabel';
import { colorDot } from '@/components/common/fields/colorDot';
import { STATUS_META } from '@/utils/initiativeMeta';

// What heads a group of a list: its status, priority, owner, lead team or label. An owner, a
// team or a label is named from the group's first initiative, since such a group is never empty.
export default function InitiativeGroupLabel({
  grouping,
  group,
}: {
  grouping: InitiativeGrouping;
  group: InitiativeGroup;
}) {
  const t = useTranslations('initiatives');
  const priorityLabel = usePriorityLabel();
  const first = group.items[0];
  const none = group.key === 'none';
  const name = (text: string | undefined) => (
    <span dir="auto" className="truncate">
      {text}
    </span>
  );

  switch (grouping) {
    case 'status':
      return (
        <>
          {colorDot(STATUS_META[group.key as InitiativeStatus].color)}
          {name(t(`status.${group.key as InitiativeStatus}`))}
        </>
      );
    case 'priority':
      return (
        <>
          {none ? (
            <Minus className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <PriorityIcon priority={group.key} className="size-3.5 shrink-0" />
          )}
          {name(priorityLabel(none ? null : group.key))}
        </>
      );
    case 'owner':
      return first?.owner && !none ? (
        <>
          <AssigneeAvatar name={first.owner.name} image={first.owner.image} />
          {name(first.owner.name)}
        </>
      ) : (
        name(t('noOwner'))
      );
    case 'team':
      return none ? (
        <>
          <Globe className="size-3.5 shrink-0 text-sky-500" />
          {name(t('global.chip'))}
        </>
      ) : (
        name(first?.team?.name)
      );
    case 'label': {
      const ids = group.key.split(',');
      const label = first?.labels.find((one) => ids.includes(String(one.id)));
      return label ? (
        <>
          {colorDot(label.color)}
          {name(label.name)}
        </>
      ) : (
        name(t('noLabels'))
      );
    }
    case 'none':
      return null;
  }
}
