import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { HomeScopeState } from '@/hooks/useHomeScope';
import { pickedHomeScopeOptions } from '@/utils/homeScopeOptions';
import HomeScopeMark from './HomeScopeMark';
import HomeScopeMenu from './HomeScopeMenu';

// What the home page and the inbox of all projects show work from. The button shows the marks
// of the picked values and names them the way a filter does: two names, or how many are picked.
export default function HomeScopeFilter({
  state: { options, scope, toggle, clear },
  align = 'end',
}: {
  state: HomeScopeState;
  align?: 'start' | 'end';
}) {
  const t = useTranslations('home.scope');
  const picked = pickedHomeScopeOptions(options, scope);
  let label: string;
  if (picked.length === 0) label = t(options.nested ? 'allWorkspaces' : 'allTeams');
  else if (picked.length <= 2) label = picked.map((option) => option.label).join(', ');
  else label = t('selected', { count: picked.length });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${t('label')}: ${label}`}
          className="max-w-72 gap-2 ps-3 pe-2 data-[state=open]:bg-accent"
        >
          {picked.length > 0 && (
            <span className="flex items-center -space-x-1.5 rtl:space-x-reverse">
              {picked.slice(0, 4).map((option) => (
                <HomeScopeMark
                  key={`${option.kind}:${option.id}`}
                  option={option}
                  tile
                  className="ring-2 ring-background"
                />
              ))}
            </span>
          )}
          <span dir="auto" className="truncate">
            {label}
          </span>
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-85 p-0">
        <HomeScopeMenu options={options} scope={scope} onToggle={toggle} onClear={clear} />
      </PopoverContent>
    </Popover>
  );
}
