import { type ReactNode } from 'react';
import { CircleDashed } from 'lucide-react';
import type { Assignee } from '@/lib/api/endpoints/projects';
import { assignableMembers } from '@/utils/project';
import { useSession } from '@/lib/auth-client';
import Avatar from '@/components/common/Avatar';
import { Pill } from './Pill';
import PopoverPick, { type PickItem } from './PopoverPick';
import { useTranslations } from 'next-intl';

type Person = Pick<Assignee, 'userId' | 'name' | 'image'>;

// The assignee of an issue is a project member. `assignees` is the project's full
// candidate list (members and agents); this control filters it to members. Agents
// are set through DelegateSelect instead. `people` offers others in their place, such as
// the people of a workspace for the owner of an initiative. The signed-in member is
// pulled out into a "Team me" group at the top; everyone else falls under "Members".
export default function AssigneeSelect({
  assignees = [],
  people,
  value,
  onChange,
  placeholder,
  readOnly,
  trigger,
}: {
  assignees?: Assignee[];
  people?: Person[];
  value: string | null;
  onChange: (userId: string | null) => void;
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
  const assignee = (people ?? assignees.filter((a) => a.kind === 'member')).find(
    (a) => a.userId === value,
  );
  const members: Person[] = people ?? assignableMembers(assignees);

  const toItem = (a: Person): PickItem => ({
    key: a.userId,
    search: a.name,
    icon: <Avatar name={a.name} image={a.image} className="size-4 text-[8px]" />,
    label: a.name,
    selected: a.userId === value,
    onSelect: () => onChange(a.userId),
  });
  const me = members.find((a) => a.userId === currentUserId);
  const others = members.filter((a) => a.userId !== currentUserId);

  return (
    <PopoverPick
      readOnly={readOnly}
      trigger={
        trigger ?? (
          <Pill active={!!assignee}>
            {assignee ? (
              <Avatar name={assignee.name} image={assignee.image} className="size-4 text-[8px]" />
            ) : (
              <CircleDashed />
            )}
            <span dir="auto" className="truncate">
              {assignee?.name ?? placeholder ?? none}
            </span>
          </Pill>
        )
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
          onSelect: () => onChange(null),
        },
      ]}
      groups={[
        ...(me ? [{ heading: t('you'), items: [toItem(me)] }] : []),
        { heading: t('members'), items: others.map(toItem) },
      ]}
    />
  );
}
