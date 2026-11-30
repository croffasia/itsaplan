'use client';

import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export default function SettingsFormsPreviewPane({
  icon: Icon,
  title,
  hint,
  className,
  children,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn('flex min-h-0 flex-col gap-3', className)}>
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-muted-foreground" />
          {title}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-xl border">{children}</div>
    </section>
  );
}
