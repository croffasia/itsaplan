import { type ReactNode } from 'react';
import { CircleDashed } from 'lucide-react';
import type { Assignee } from '@/lib/api/endpoints/projects';
import { assignableMembers } from '@/utils/project';
import { useSession } from '@/lib/auth-client';
import Avatar from '@/components/common/Avatar';
import AvatarStack from '@/components/common/AvatarStack';
import { Pill } from './Pill';
import PopoverPick, { type PickItem } from './PopoverPick';
import { useTranslations } from 'next-intl';

// The assignee of an issue is a project member. `assignees` is the project's full
// candidate list (members and agents); this control filters it to members. Agents
// are set through DelegateSelect instead. The signed-in member is pulled out into a
// "Team me" group at the top; everyone else falls under "Members".
// With `values` it ticks several people instead, the assignee first and then the
// co-assignees, and the list stays open between ticks.
export default function AssigneeSelect({
  assignees,
  value,
  onChange,
  values,
  onValuesChange,
  placeholder,
  readOnly,
  trigger,
}: {
  assignees: Assignee[];
  value: string | null;
  // One person; with `values`, onValuesChange takes the ticked list instead.
  onChange?: (userId: string | null) => void;
  values?: string[];
  onValuesChange?: (userIds: string[]) => void;
  placeholder?: string;
  readOnly?: boolean;
  // Replaces the pill where a caller needs its own (a Timeline cell).
  trigger?: ReactNode;
}) {
  const t = useTranslations('issue.fieldSelects');
  const none = t('noAssignee');
  const { data: session } = useSession();
  const currentUserId = session?.user.id ?? null;
  // The current value still resolves against deactivated accounts so an existing
  // assignment displays as before; only active members are offered in the list.
  const assignee = assignees.find((a) => a.kind === 'member' && a.userId === value);
  const members = assignableMembers(assignees);
  const picked = (values ?? []).flatMap(
    (id) => assignees.find((a) => a.kind === 'member' && a.userId === id) ?? [],
  );
  const toggle = (userId: string) =>
    onValuesChange?.(
      values?.includes(userId) ? values.filter((id) => id !== userId) : [...(values ?? []), userId],
    );

  const toItem = (a: Assignee): PickItem => ({
    key: a.userId,
    search: a.name,
    icon: <Avatar name={a.name} image={a.image} className="size-4 text-[8px]" />,
    label: a.name,
    selected: values ? values.includes(a.userId) : a.userId === value,
    onSelect: () => (values ? toggle(a.userId) : onChange?.(a.userId)),
  });
  const me = members.find((a) => a.userId === currentUserId);
  const others = members.filter((a) => a.userId !== currentUserId);

  return (
    <PopoverPick
      readOnly={readOnly}
      closeOnSelect={!values}
      trigger={
        trigger ??
        (picked.length > 1 ? (
          <Pill active>
            <AvatarStack people={picked} />
            <span className="truncate">{picked.map((a) => a.name).join(', ')}</span>
          </Pill>
        ) : (
          <Pill active={!!assignee}>
            {assignee ? (
              <Avatar name={assignee.name} image={assignee.image} className="size-4 text-[8px]" />
            ) : (
              <CircleDashed />
            )}
            <span className="truncate">{assignee?.name ?? placeholder ?? none}</span>
          </Pill>
        ))
      }
      inputPlaceholder={t('assignTo')}
      emptyText={t('noMembers')}
      items={[
        {
          key: 'none',
          search: none,
          icon: <CircleDashed />,
          label: none,
          selected: value == null,
          onSelect: () => (values ? onValuesChange?.([]) : onChange?.(null)),
        },
      ]}
      groups={[
        ...(me ? [{ heading: t('you'), items: [toItem(me)] }] : []),
        { heading: t('members'), items: others.map(toItem) },
      ]}
    />
  );
}
