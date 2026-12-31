import { type ReactNode } from 'react';
import { CircleDashed } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { MemberScope } from '@/lib/api/endpoints/customFields';
import type { Assignee } from '@/lib/api/endpoints/projects';
import Avatar from '@/components/common/Avatar';
import { Pill } from '@/components/common/fields/Pill';
import PopoverPick from '@/components/common/fields/PopoverPick';
import { memberCandidates } from '@/utils/memberFields';
import { useCandidatePickItem } from '@/hooks/useCandidatePickItem';

// The candidates the field's scope offers, listed with the people before the agents.
function candidates(assignees: Assignee[], scope: MemberScope): Assignee[] {
  const offered = memberCandidates(assignees, scope);
  return [
    ...offered.filter((a) => a.kind === 'member'),
    ...offered.filter((a) => a.kind === 'agent'),
  ];
}

// The person or agent a member custom field holds. Which of them the field offers is
// its scope, chosen when the field was created. Shaped like AssigneeSelect and
// DelegateSelect, which do the same for the built-in fields. With `values` it holds
// several, for a multi_member field: each pick ticks or unticks one, and the list
// stays open.
export default function MemberSelect({
  assignees,
  scope,
  value = null,
  onChange,
  values,
  onValuesChange,
  placeholder,
  trigger,
  defaultOpen,
}: {
  assignees: Assignee[];
  scope: MemberScope;
  value?: string | null;
  onChange?: (userId: string | null) => void;
  values?: string[];
  onValuesChange?: (userIds: string[]) => void;
  placeholder?: string;
  // Replaces the pill where a caller needs its own (a Timeline cell).
  trigger?: ReactNode;
  defaultOpen?: boolean;
}) {
  const t = useTranslations('issue.fieldSelects');
  const none = t('noMember');
  const held = values ?? (value == null ? [] : [value]);
  // A deactivated account is offered only where the field already holds it.
  const options = candidates(assignees, scope).filter(
    (a) => a.canAssign || held.includes(a.userId),
  );
  const picked = held.flatMap((id) => assignees.find((a) => a.userId === id) ?? []);
  const pick = (userId: string) => {
    if (!values) {
      if (userId !== value) onChange?.(userId);
    } else if (values.includes(userId)) {
      onValuesChange?.(values.filter((id) => id !== userId));
    } else {
      onValuesChange?.([...values, userId]);
    }
  };
  const toItem = useCandidatePickItem(assignees, values ?? value, pick);

  return (
    <PopoverPick
      closeOnSelect={!values}
      trigger={
        trigger ?? (
          <Pill active={picked.length > 0}>
            {picked.length > 0 ? (
              <span className="flex items-center -space-x-1.5 rtl:space-x-reverse">
                {picked.slice(0, 4).map((a) => (
                  <Avatar
                    key={a.userId}
                    name={a.name}
                    image={a.image}
                    className="size-4 text-[8px] ring-2 ring-card"
                  />
                ))}
              </span>
            ) : (
              <CircleDashed />
            )}
            <span dir="auto" className="truncate">
              {picked.length > 0 ? picked.map((a) => a.name).join(', ') : (placeholder ?? none)}
            </span>
          </Pill>
        )
      }
      defaultOpen={defaultOpen}
      inputPlaceholder={t('pickMember')}
      emptyText={t('noCandidates')}
      items={[
        {
          key: 'none',
          search: none,
          icon: <CircleDashed />,
          label: none,
          selected: values ? values.length === 0 : value == null,
          onSelect: () => (values ? onValuesChange?.([]) : onChange?.(null)),
        },
        ...options.map(toItem),
      ]}
    />
  );
}
