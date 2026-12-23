import type { ReactNode } from 'react';
import EmptyArt from '@/components/common/EmptyArt';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';

// The "nothing here yet" block, with the drawing of an EmptyArt in `art`. `children` holds the
// action; pages with no action to offer omit it. It grows to fill the space left over (`flex-1`),
// so mount it in a flex column of a known height: in a plain block parent it keeps the height of
// its content and sits at the top.
export function EmptyState({
  art,
  title,
  description,
  children,
}: {
  art?: ReactNode;
  title: string;
  description: string;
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
      {children && <EmptyContent>{children}</EmptyContent>}
    </Empty>
  );
}
