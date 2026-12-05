import { Fragment, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import type { CycleFigure } from '@/hooks/useCycleWorkload';

// Figures of a person or of the whole cycle in one quiet line, a marked one in amber.
// Spans only, so it can sit in a button.
export default function CycleFigureList({
  figures,
  className,
  ...props
}: ComponentProps<'span'> & { figures: CycleFigure[] }) {
  return (
    <span
      className={cn(
        'flex flex-wrap gap-x-1.5 text-xs text-muted-foreground tabular-nums',
        className,
      )}
      {...props}
    >
      {figures.map((figure, i) => (
        <Fragment key={figure.key}>
          {i > 0 && <span aria-hidden>·</span>}
          <span className={cn('whitespace-nowrap', figure.over.length > 0 && 'text-warning')}>
            {figure.text}
          </span>
        </Fragment>
      ))}
    </span>
  );
}
