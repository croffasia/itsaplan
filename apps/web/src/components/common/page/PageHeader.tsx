import type { ReactNode } from 'react';
import DocsLink from '@/components/common/docs/DocsLink';
import { cn } from '@/lib/utils';

// The title and description block at the top of a page body. Shared by the page
// containers (SectionPageView, FullPageView). `icon` sits before the title (the Docs
// button that shows the page tree). `actions` renders on the right of the header row
// (e.g. a page-level primary button), and under it on a narrow screen. `toolbar` is a
// PageToolbar instead, which places its own parts in the header. `docs` is the documentation
// page a settings page has, linked at the end of the description.
export default function PageHeader({
  title,
  description,
  docs,
  icon,
  actions,
  toolbar,
  className,
}: {
  title: string;
  description: ReactNode;
  docs?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  toolbar?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        'mb-8 flex gap-3',
        toolbar
          ? 'flex-wrap items-center'
          : 'flex-col sm:flex-row sm:items-center sm:justify-between sm:gap-4',
        className,
      )}
    >
      <div className={cn('min-w-0', toolbar && 'flex-1')}>
        <div className="flex items-center gap-2">
          {icon}
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {description} {docs && <DocsLink page={docs} />}
        </p>
      </div>
      {toolbar}
      {actions && (
        <div className="flex gap-2 sm:shrink-0 [&>button]:flex-1 sm:[&>button]:flex-none">
          {actions}
        </div>
      )}
    </header>
  );
}
