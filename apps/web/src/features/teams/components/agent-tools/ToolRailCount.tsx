import { Star } from 'lucide-react';
import { useTranslations } from 'next-intl';

// The end of a row in the add-tool dialog's list: how many tools it offers, or how many of them
// are selected, then the star of a recommended one.
export function ToolRailCount({
  pending,
  total,
  star,
}: {
  pending: number;
  total: number;
  star: boolean;
}) {
  const t = useTranslations('teams.tools');
  return (
    <span className="flex shrink-0 items-center gap-1">
      {pending > 0 ? (
        <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground tabular-nums">
          {pending}
        </span>
      ) : (
        <span className="text-xs tabular-nums">{total}</span>
      )}
      <span className="flex size-3 shrink-0" title={star ? t('recommended') : undefined}>
        {star && (
          <>
            <Star aria-hidden className="size-3 fill-current text-amber-500" />
            <span className="sr-only">{t('recommended')}</span>
          </>
        )}
      </span>
    </span>
  );
}
