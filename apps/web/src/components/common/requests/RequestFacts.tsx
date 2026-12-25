'use client';

import type { ReactNode } from 'react';

// Facts about a request. A row with no value is left out.
export default function RequestFacts({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,min(45%,128px))_minmax(0,1fr)] gap-x-2 gap-y-1 text-sm leading-6">
      {rows
        .filter((row) => row.value)
        .map((row) => (
          <div key={row.label} className="contents">
            <dt className="truncate text-muted-foreground" title={row.label}>
              {row.label}
            </dt>
            <dd dir="auto" className="min-w-0 break-words">
              {row.value}
            </dd>
          </div>
        ))}
    </dl>
  );
}
