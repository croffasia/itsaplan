'use client';

import { Bell, ListFilter, SquareKanban } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { NotificationFilters, NotificationType } from '@/lib/api/endpoints/notifications';
import type { FieldSpec } from '@/utils/filterFields';
import type { FilterValue } from '@/utils/filters';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import FilterPickerMenu from '@/components/layout/FilterPickerMenu';
import { NOTIFICATION_TYPE_ICON, NOTIFICATION_TYPES } from '../utils/notificationTypes';
import type { InboxProject } from './InboxView';

// The inbox filter: the notification types, and the projects when the inbox covers
// several. Highlighted while any value is ticked.
export default function InboxFilterButton({
  filters,
  onFiltersChange,
  projects,
}: {
  filters: NotificationFilters;
  onFiltersChange: (next: NotificationFilters) => void;
  projects: InboxProject[] | null;
}) {
  const t = useTranslations('inbox');
  const specs: FieldSpec[] = [
    {
      field: 'type',
      label: t('notificationType'),
      icon: <Bell />,
      kind: 'set',
      options: NOTIFICATION_TYPES.map((type) => {
        const Icon = NOTIFICATION_TYPE_ICON[type];
        return { value: type, label: t(`types.${type}`), icon: <Icon /> };
      }),
    },
  ];
  if (projects) {
    specs.push({
      field: 'project',
      label: t('project'),
      icon: <SquareKanban />,
      kind: 'set',
      options: projects.map((project) => ({
        value: project.id,
        label: project.name,
        keywords: [project.key],
      })),
    });
  }

  const checkedOf = (field: string): FilterValue[] =>
    (field === 'type' ? filters.types : filters.projectIds) ?? [];
  const toggle = (field: string, value: FilterValue) => {
    const current = checkedOf(field);
    const next = current.includes(value)
      ? current.filter((one) => one !== value)
      : [...current, value];
    const picked = next.length > 0 ? next : undefined;
    onFiltersChange(
      field === 'type'
        ? { ...filters, types: picked as NotificationType[] | undefined }
        : { ...filters, projectIds: picked as number[] | undefined },
    );
  };
  const active = !!filters.types?.length || !!filters.projectIds?.length;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn('size-7', active && 'bg-accent text-foreground')}
          title={t('filter')}
        >
          <ListFilter />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <FilterPickerMenu specs={specs} checkedOf={checkedOf} onToggle={toggle} />
      </PopoverContent>
    </Popover>
  );
}
