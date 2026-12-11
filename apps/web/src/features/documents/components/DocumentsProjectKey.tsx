import { splitProjectRef } from '@/utils/paths';
import { cn } from '@/lib/utils';

// The key of a page's project, where pages of several projects share a list.
export default function DocumentsProjectKey({
  projectKey,
  className,
}: {
  projectKey: string;
  className?: string;
}) {
  return (
    <span
      dir="ltr"
      className={cn('shrink-0 truncate font-mono text-xs text-muted-foreground', className)}
    >
      {splitProjectRef(projectKey).key}
    </span>
  );
}
