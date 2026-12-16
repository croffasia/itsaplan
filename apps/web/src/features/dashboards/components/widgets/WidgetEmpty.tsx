import type { ReactNode } from 'react';

// What a widget says when it has nothing to show, centred in the room left for it: the
// whole body of the frame, or the part under the widget's caption.
export default function WidgetEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="flex h-full flex-1 items-center justify-center px-4 py-6 text-center text-sm text-balance text-muted-foreground">
      {children}
    </p>
  );
}
