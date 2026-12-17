import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { HomeScopeOption } from '@/utils/homeScopeOptions';
import HomeScopeMark from './HomeScopeMark';

// The picked values over the picker, each removed on its own or all at once. Two rows of them
// show at most, the rest scroll. Nothing picked stands for everything, which the button of the
// picker says.
export default function HomeScopePicked({
  picked,
  onRemove,
  onClear,
}: {
  picked: HomeScopeOption[];
  onRemove: (option: HomeScopeOption) => void;
  onClear: () => void;
}) {
  const t = useTranslations('home.scope');
  const tCommon = useTranslations('common');
  if (picked.length === 0) return null;
  return (
    // Mouse presses keep the focus in the search.
    <div onMouseDown={(e) => e.preventDefault()} className="flex items-start gap-1 border-b p-2">
      <div className="flex max-h-13 min-w-0 flex-1 flex-wrap gap-1 overflow-y-auto">
        {picked.map((option) => (
          <span
            key={`${option.kind}:${option.id}`}
            className="inline-flex h-6 max-w-40 items-center gap-1.5 rounded-md bg-muted ps-1.5 pe-0.5 text-xs"
          >
            <HomeScopeMark option={option} small />
            <span dir="auto" className="truncate">
              {option.label}
            </span>
            <button
              type="button"
              onClick={() => onRemove(option)}
              aria-label={t('remove', { name: option.label })}
              className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={onClear}
        className="h-6 shrink-0 px-2 text-xs text-muted-foreground"
      >
        {tCommon('clear')}
      </Button>
    </div>
  );
}
