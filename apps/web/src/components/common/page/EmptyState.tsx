import type { ReactNode } from 'react';
import EmptyArt from '@/components/common/EmptyArt';
import DocsButton from '@/components/common/docs/DocsButton';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { cn } from '@/lib/utils';

// The "nothing here yet" block, with the drawing of an EmptyArt in `art`. `children` holds the
// action; pages with no action to offer omit it. `docs` is the documentation page of the section,
// whose button stands in one row with the actions, under any text among them. The block grows to
// fill the space left over (`flex-1`), so mount it in a flex column of a known height: in a plain
// block parent it keeps the height of its content and sits at the top.
export function EmptyState({
  art,
  title,
  description,
  docs,
  children,
}: {
  art?: ReactNode;
  title: string;
  description: string;
  docs?: string;
  children?: ReactNode;
}) {
  return (
    <Empty>
      <EmptyHeader>
        {art && (
          <EmptyMedia className="mb-4">
            <EmptyArt>{art}</EmptyArt>
          </EmptyMedia>
        )}
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {(children || docs) && (
        <EmptyContent
          className={cn(
            docs &&
              'max-w-2xl flex-row flex-wrap justify-center gap-x-2 [&>p]:order-first [&>p]:basis-full',
          )}
        >
          {children}
          {docs && <DocsButton page={docs} />}
        </EmptyContent>
      )}
    </Empty>
  );
}
