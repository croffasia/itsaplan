'use client';

import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

// Opens the details of a request where RequestLayout has no room for them beside it.
export default function RequestDetailsToggle({
  title,
  summary,
  open,
  onToggle,
}: {
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="mt-3.5 flex w-full items-center gap-2.5 rounded-lg bg-sidebar/60 px-3 py-2.5 text-start @4xl:hidden"
    >
      <span className="min-w-0 flex-1">
        <span dir="auto" className="block truncate text-sm font-medium">
          {title}
        </span>
        <span dir="auto" className="block truncate text-xs text-muted-foreground">
          {summary}
        </span>
      </span>
      <ChevronDown
        className={cn('size-4 shrink-0 transition-transform duration-300', open && 'rotate-180')}
      />
    </button>
  );
}
