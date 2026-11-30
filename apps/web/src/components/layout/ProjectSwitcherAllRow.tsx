import { Layers } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { CommandItem, CommandSeparator } from '@/components/ui/command';

// The first row of a team's projects: All projects of that team.
export default function ProjectSwitcherAllRow({
  label,
  current,
  onSelect,
}: {
  label: string;
  current: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations('nav.projectPicker');

  return (
    <>
      <div className="relative flex items-center rounded-md pe-1 has-[[data-selected=true]]:bg-accent">
        {current && (
          <span
            aria-hidden
            className="absolute inset-y-2.5 start-0 w-0.5 rounded-full bg-foreground"
          />
        )}
        <CommandItem
          value="all-projects"
          onSelect={onSelect}
          aria-current={current || undefined}
          className="min-w-0 flex-1 gap-3 py-2 ps-3 pe-2 data-[selected=true]:bg-transparent"
        >
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted"
          >
            <Layers className="size-4" />
          </span>
          <span
            dir="auto"
            className={cn('min-w-0 truncate text-sm', current ? 'font-semibold' : 'font-medium')}
          >
            {label}
          </span>
          {current && (
            <Badge variant="secondary" className="shrink-0">
              {t('current')}
            </Badge>
          )}
        </CommandItem>
      </div>
      <CommandSeparator className="mx-2 my-1" />
    </>
  );
}
