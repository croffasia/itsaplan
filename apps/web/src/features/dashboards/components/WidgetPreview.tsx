import type { ReactNode } from 'react';

// A small drawing of what a widget shows, for the widget picker (WIDGET_PREVIEWS).
export default function WidgetPreview({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 96 40"
      direction="ltr"
      aria-hidden="true"
      className="h-10 w-24 shrink-0 rounded-md bg-background"
    >
      {children}
    </svg>
  );
}
