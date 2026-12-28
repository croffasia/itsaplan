import type { ReactNode } from 'react';

// One setting of a widget: its name on the start side, then its controls. The settings popover
// is a grid of two columns that every field spans as a subgrid, so the names line up; a widget's
// Settings return their fields side by side, without a wrapper of their own.
export default function WidgetSettingsField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="col-span-full grid grid-cols-subgrid">
      <span className="flex h-8 items-center text-xs text-muted-foreground">{label}</span>
      <div className="flex min-h-8 min-w-0 flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}
