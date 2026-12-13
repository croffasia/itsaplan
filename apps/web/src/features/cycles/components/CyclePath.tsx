import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

// Where a row's subject sits, before it: its team, then its project when it has one. Under
// Home a cycle reads Team › Project › Sprint, a team cycle Team › Sprint.
export default function CyclePath({ parts, children }: { parts: string[]; children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {parts.map((part, i) => (
        <span key={i} className="flex min-w-0 shrink items-center gap-1.5">
          <span dir="auto" className="truncate text-sm text-muted-foreground">
            {part}
          </span>
          <ChevronRight
            className="size-3.5 shrink-0 text-muted-foreground/60 rtl:rotate-180"
            aria-hidden
          />
        </span>
      ))}
      {children}
    </span>
  );
}
