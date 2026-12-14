'use client';

import { BrandMark, useBrand } from '@/cloud';
import { cn } from '@/lib/utils';

// The header over a public shared page (a board, an issue or a document). It shows the project
// name, the ticker (a page of a team or a workspace has none), and an optional trailing label.
// On a board that label is the shared view's name. The instance's mark and name link to the
// product site, or where the instance's own brand points. The header shows identity only, with
// no app navigation and no session.
export default function PublicShareHeader({
  name,
  ticker,
  trailing,
  className,
}: {
  name: string;
  ticker?: string;
  trailing?: string;
  className?: string;
}) {
  const brand = useBrand();
  return (
    <header className={cn('flex shrink-0 items-center gap-3 border-b px-4 py-3', className)}>
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="truncate text-base font-semibold">{name}</span>
        {ticker && (
          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
            {ticker}
          </span>
        )}
        {trailing && (
          <span className="min-w-0 truncate text-sm text-muted-foreground">
            <span className="pe-2">/</span>
            {trailing}
          </span>
        )}
      </div>
      <a
        href={brand.url}
        target="_blank"
        rel="noreferrer"
        className="ms-auto flex shrink-0 items-center gap-1.5 text-muted-foreground hover:text-foreground"
      >
        {brand.mark && <BrandMark className="size-5" />}
        <span className="text-sm font-semibold">{brand.name}</span>
      </a>
    </header>
  );
}
