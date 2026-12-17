import type { ReactNode } from 'react';

// The heading of one section of the cycle reports.
export default function CycleReportHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">
      {children}
    </h2>
  );
}
