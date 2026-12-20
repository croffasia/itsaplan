import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// The title and description block at the top of a page body. Shared by the page
// containers (SectionPageView, FullPageView). `icon` sits before the title (the Docs
// button that shows the page tree). `actions` renders on the right of the header row
// (e.g. a page-level primary button), and under it on a narrow screen.
export default function PageHeader({
  title,
  description,
  icon,
  actions,
  className,
}: {
  title: string;
  description: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        'mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4',
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {icon}
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {actions && (
        <div className="flex gap-2 sm:shrink-0 [&>button]:flex-1 sm:[&>button]:flex-none">
          {actions}
        </div>
      )}
    </header>
  );
}
