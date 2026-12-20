import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { FilterSection } from '@/components/common/filters/FilterMenu';
import type { Label } from '@/lib/api/endpoints/labels';
import { usePriorityLabel } from '@/hooks/usePriorityLabel';
import { PRIORITY_ORDER } from '@/utils/fieldOptions';
import { HEALTH_ORDER, STATUS_ORDER } from '@/utils/initiativeMeta';
import { useInitiativeOwnerOptionsQuery } from '@/services/initiatives.service';
import {
  readInitiativeFilter,
  withFilter,
  withoutFilters,
  type FilterKey,
} from '../utils/initiativeFilter';

// The filter of a list of initiatives, read from and written to the query string, with the
// sections its Filter menu offers. Owners are the people of the workspace; labels belong to a
// project, so only a project's list offers them.
export function useInitiativeFilter({
  workspaceId,
  labels,
}: {
  workspaceId: number | null;
  labels?: Label[];
}) {
  const t = useTranslations('initiatives');
  const priorityLabel = usePriorityLabel();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const owners = useInitiativeOwnerOptionsQuery(workspaceId).data ?? [];
  const filter = readInitiativeFilter(new URLSearchParams(params));

  const go = (next: URLSearchParams) => {
    const search = next.toString();
    router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
  };

  const sections: FilterSection[] = [
    {
      key: 'statuses',
      label: t('columns.status'),
      options: STATUS_ORDER.map((value) => ({ value, label: t(`status.${value}`) })),
      selected: filter.statuses ?? [],
    },
    {
      key: 'owners',
      label: t('columns.owner'),
      options: [
        { value: 'none', label: t('noOwner') },
        ...owners.map((person) => ({
          value: person.userId,
          label: person.name,
          avatar: { name: person.name, image: person.image },
        })),
      ],
      selected: filter.owners ?? [],
    },
    {
      key: 'priorities',
      label: t('columns.priority'),
      options: [
        ...PRIORITY_ORDER.map((value) => ({ value, label: priorityLabel(value) })),
        { value: 'none', label: priorityLabel(null) },
      ],
      selected: filter.priorities ?? [],
    },
    {
      key: 'healths',
      label: t('columns.health'),
      options: [
        ...HEALTH_ORDER.map((value) => ({ value, label: t(`health.${value}`) })),
        { value: 'none', label: t('health.unknown') },
      ],
      selected: filter.healths ?? [],
    },
    ...(labels && labels.length > 0
      ? [
          {
            key: 'labels',
            label: t('columns.labels'),
            options: labels.map((label) => ({ value: String(label.id), label: label.name })),
            selected: filter.labels ?? [],
          },
        ]
      : []),
  ];

  return {
    filter,
    sections,
    setFilter: (key: string, selected: string[]) =>
      go(withFilter(new URLSearchParams(params), key as FilterKey, selected)),
    clear: () => go(withoutFilters(new URLSearchParams(params))),
  };
}
