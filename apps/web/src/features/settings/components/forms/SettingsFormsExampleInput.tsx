import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// An input of an example, drawn with a value in it.
export default function SettingsFormsExampleInput({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex min-h-9 min-w-0 items-center gap-2 rounded-md border border-input px-3 py-1.5 text-sm shadow-xs dark:bg-input/30',
        className,
      )}
    >
      {children}
    </div>
  );
}
