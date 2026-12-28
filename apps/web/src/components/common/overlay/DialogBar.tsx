import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { useDialogPlace } from '@/context/dialogPlace';
import { DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import DialogPlaceName from './DialogPlaceName';

// The header of a dialog or a side sheet: the team and project it belongs to, then what it does.
export default function DialogBar({
  title,
  scope,
  children,
  className,
}: {
  title: string;
  // What stands before the title instead of the place of the page: a picker, or null for nothing.
  scope?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const place = useDialogPlace();
  const named = scope === undefined ? place && <DialogPlaceName {...place} /> : scope;

  return (
    <header
      className={cn('flex h-14 shrink-0 items-center gap-2 border-b px-6 text-sm', className)}
    >
      {named && (
        <>
          <div className="flex min-w-0 items-center text-muted-foreground">{named}</div>
          <ChevronRight
            aria-hidden
            className="size-3.5 shrink-0 text-subtle-foreground rtl:rotate-180"
          />
        </>
      )}
      <DialogTitle
        dir="auto"
        // The place gives way to the title, down to the team's mark and the chevron.
        className={cn(
          'truncate text-sm leading-5',
          named ? 'max-w-[calc(100%-3rem)] shrink-0' : 'min-w-0',
        )}
      >
        {title}
      </DialogTitle>
      {children}
    </header>
  );
}
