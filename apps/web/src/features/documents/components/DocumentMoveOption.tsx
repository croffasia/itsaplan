'use client';

import type { ReactNode } from 'react';
import { CommandItem } from '@/components/ui/command';

// One place a page can move to in the Move to dialog: the top level or a page.
export default function DocumentMoveOption({
  value,
  keywords,
  icon,
  title,
  detail,
  onSelect,
}: {
  value: string;
  keywords: string[];
  icon: ReactNode;
  title: string;
  detail?: string;
  onSelect: () => void;
}) {
  return (
    <CommandItem value={value} keywords={keywords} onSelect={onSelect}>
      <span className="grid size-7 shrink-0 place-items-center rounded-md border bg-muted/30 text-sm">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate" dir="auto">
          {title}
        </span>
        {detail && (
          <span className="block truncate text-xs text-muted-foreground" dir="auto">
            {detail}
          </span>
        )}
      </span>
    </CommandItem>
  );
}
