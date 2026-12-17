import { ArrowUpDown, Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectSort } from '@/lib/api/endpoints/projects';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const SORTS = [
  ['key', 'sortKey'],
  ['name', 'sortName'],
  ['created', 'sortCreated'],
  ['activity', 'sortActivity'],
] as const satisfies readonly (readonly [ProjectSort, string])[];

// The order of a team's projects in the project menu.
export default function SidebarProjectSort({
  sort,
  onSortChange,
}: {
  sort: ProjectSort;
  onSortChange: (sort: ProjectSort) => void;
}) {
  const t = useTranslations('nav.projectPicker');

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('sort')}
          title={t('sort')}
          className="-my-1 ms-auto size-6 text-muted-foreground"
          // The menu's list would take Enter and the arrows as its own.
          onKeyDown={(event) => event.stopPropagation()}
        >
          <ArrowUpDown className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        {SORTS.map(([value, label]) => (
          <DropdownMenuItem key={value} onSelect={() => onSortChange(value)}>
            {t(label)}
            {sort === value && <Check className="ms-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
