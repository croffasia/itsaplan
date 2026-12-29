import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import PageHeader from './PageHeader';

// The content column a section page occupies. Shared with the skeleton that stands
// in for a page, so a loading section is the width of the section that replaces it.
export const SECTION_COLUMN_CLASS = 'min-w-[min(800px,100%)] max-w-[60%]';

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
// `bleed` keeps the header in the column and lays the children under it across the whole
// area, edge to edge and down to the bottom: a canvas.
// `docs` is linked in the header, unless an empty state in the page carries a DocsButton.
export default function SectionPageView({
  title,
  description,
  docs,
  actions,
  toolbar,
  wide = false,
  fill = false,
  bleed = false,
  widthClassName,
  children,
}: {
  title: string;
  description: ReactNode;
  docs?: string;
  actions?: ReactNode;
  toolbar?: ReactNode;
  wide?: boolean;
  fill?: boolean;
  bleed?: boolean;
  widthClassName?: string;
  children: ReactNode;
}) {
  const width = widthClassName ?? (wide ? 'mx-auto max-w-[1600px]' : SECTION_COLUMN_CLASS);
  const column =
    'flex w-full flex-col px-(--page-x) pt-4 [--page-x:--spacing(4)] sm:pt-6 sm:[--page-x:--spacing(6)] lg:pt-7 lg:[--page-x:--spacing(7)]';
  const header = (
    <PageHeader
      title={title}
      description={description}
      docs={docs}
      actions={actions}
      toolbar={toolbar}
    />
  );
  if (bleed) {
    return (
      <div className="group/page flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className={cn(column, 'shrink-0', width)}>{header}</div>
        {children}
      </div>
    );
  }
  return (
    <div
      className={cn(
        'group/page',
        fill ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'flex-1 overflow-y-auto',
      )}
    >
      <div className={cn(column, fill ? 'min-h-0 flex-1' : 'min-h-full pb-4', width)}>
        {header}
        {children}
      </div>
    </div>
  );
}
