import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { CommandItem } from '@/components/ui/command';
import { Checkbox } from '@/components/ui/checkbox';
import type { HomeScopeOption } from '@/utils/homeScopeOptions';
import HomeScopeMark from './HomeScopeMark';
import HomeScopePath from './HomeScopePath';

// Whether a value is in the scope: picked itself, or covered by a picked workspace or team.
export type HomeScopeRowState = 'picked' | 'covered' | null;

const INDENT = ['ps-2', 'ps-7', 'ps-12'];

// One value of the scope picker. In the tree it is indented by `depth` and opens with its arrow
// when it has values under it (`open` is set); a search result names where it is instead.
export default function HomeScopeRow({
  value,
  option,
  state,
  depth,
  open,
  onOpenChange,
  onSelect,
}: {
  value: string;
  option: HomeScopeOption;
  state: HomeScopeRowState;
  depth?: number;
  open?: boolean;
  onOpenChange?: () => void;
  onSelect: () => void;
}) {
  const t = useTranslations('home.scope');
  const tree = depth !== undefined;
  return (
    <CommandItem
      value={value}
      keywords={[option.label, option.projectKey ?? '', ...option.path]}
      onSelect={onSelect}
      // The search keeps the focus, so typing goes on after a value is picked with the mouse.
      onMouseDown={(e) => e.preventDefault()}
      aria-checked={state !== null}
      aria-expanded={open}
      className={cn(
        'h-8',
        tree && INDENT[depth],
        option.kind === 'workspaceIds' && 'font-semibold',
      )}
    >
      {tree &&
        (open === undefined ? (
          <span aria-hidden className="size-4 shrink-0" />
        ) : (
          <button
            type="button"
            tabIndex={-1}
            aria-label={t(open ? 'collapse' : 'expand', { name: option.label })}
            onClick={(e) => {
              e.stopPropagation();
              onOpenChange?.();
            }}
            className="-m-1 flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
          >
            <ChevronRight className={cn('size-4', open ? 'rotate-90' : 'rtl:rotate-180')} />
          </button>
        ))}
      <Checkbox
        checked={state !== null}
        tabIndex={-1}
        aria-hidden
        className={cn('pointer-events-none', state === 'covered' && 'opacity-50')}
      />
      <HomeScopeMark option={option} />
      <span dir="auto" className="min-w-0 truncate">
        {option.label}
      </span>
      {!tree && option.path.length > 0 && (
        <span className="ms-auto flex max-w-40 min-w-0 font-normal">
          <HomeScopePath names={option.path} />
        </span>
      )}
    </CommandItem>
  );
}
