import { splitProjectRef } from '@/utils/paths';
import { cn } from '@/lib/utils';

// The key of a page's project, where pages of several projects share a list.
export default function DocumentsProjectKey({
  projectRef,
  className,
}: {
  projectRef: string;
  className?: string;
}) {
  return (
    <span
      dir="ltr"
      className={cn('shrink-0 truncate font-mono text-xs text-muted-foreground', className)}
    >
      {splitProjectRef(projectRef).key}
    </span>
  );
}
