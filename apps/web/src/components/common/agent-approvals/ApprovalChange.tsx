'use client';

import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';

// A value an action sets, after the one it replaces.
export default function ApprovalChange({ from, to }: { from: ReactNode; to: ReactNode }) {
  if (!from) return to;
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      <span className="text-muted-foreground line-through decoration-muted-foreground/60">
        {from}
      </span>
      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
      {to}
    </span>
  );
}
