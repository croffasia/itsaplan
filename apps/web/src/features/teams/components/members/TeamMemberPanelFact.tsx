import type { ReactNode } from 'react';

export default function TeamMemberPanelFact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex h-9 items-center text-sm">
      <span className="w-28 shrink-0 text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}
