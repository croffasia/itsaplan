import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import PageHeader from './PageHeader';

// The content column a section page occupies. Shared with the skeleton that stands
// in for a page, so a loading section is the width of the section that replaces it.
export const SECTION_COLUMN_CLASS = 'min-w-[800px] max-w-[60%]';

// The chrome for a section page rendered inside the app shell: the scroll
// container, the content column, and a header (title and description).
// `wide` gives a page whose content is a table the room to span the shell;
// `widthClassName` overrides the column outright.
// The column is a flex column at least as tall as the viewport area, so a child
// marked `flex-1` (an empty state) fills the space left under the header.
// `fill` fits the column to the viewport area instead: the header stays and a child
// marked `flex-1` scrolls itself (a timeline with a sticky date header), down to the
// bottom edge.
// `--page-x` is the column's side padding, for a child that spans the column edge to edge
// and still lines its text up with the header.
export default function SectionPageView({
  title,
  description,
  actions,
  wide = false,
  fill = false,
  widthClassName,
  children,
}: {
  title: string;
  description: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
  fill?: boolean;
  widthClassName?: string;
  children: ReactNode;
}) {
  const width = widthClassName ?? (wide ? 'mx-auto max-w-[1600px]' : SECTION_COLUMN_CLASS);
  return (
    <div
      className={fill ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'flex-1 overflow-y-auto'}
    >
      <div
        className={cn(
          'flex w-full flex-col px-(--page-x) pt-4 pb-4 [--page-x:--spacing(4)] sm:pt-6 sm:[--page-x:--spacing(6)] lg:pt-7 lg:[--page-x:--spacing(7)]',
          fill ? 'min-h-0 flex-1 pb-0' : 'min-h-full',
          width,
        )}
      >
        <PageHeader title={title} description={description} actions={actions} />
        {children}
      </div>
    </div>
  );
}
