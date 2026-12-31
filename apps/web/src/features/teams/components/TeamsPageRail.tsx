import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// One rail of TeamsPageView. The caller sets its width. Below `lg` TeamsMenu stands in for
// the rails.
export default function TeamsPageRail({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('hidden shrink-0 overflow-y-auto border-e p-3 lg:block', className)}>
      {children}
    </div>
  );
}
