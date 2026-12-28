'use client';

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

// The foot of the panel a request is answered in. `hint` says what the action does.
export default function RequestDockFoot({
  icon: Icon,
  hint,
  children,
}: {
  icon?: LucideIcon;
  hint: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-13 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5 ps-4 pe-2.5">
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground/70">
        {Icon && <Icon className="size-3.5 shrink-0" />}
        <span className="min-w-0">{hint}</span>
      </span>
      {children && <div className="ms-auto flex shrink-0 gap-1.5">{children}</div>}
    </div>
  );
}
