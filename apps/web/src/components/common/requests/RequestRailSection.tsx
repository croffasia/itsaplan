'use client';

import type { ReactNode } from 'react';

export default function RequestRailSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="py-4 first:pt-0 last:pb-0">
      <h3 className="mb-2.5 text-xs font-medium text-muted-foreground/70">{title}</h3>
      {children}
    </section>
  );
}
