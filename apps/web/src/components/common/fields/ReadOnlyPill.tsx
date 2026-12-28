import { type ReactNode } from 'react';

// Wraps a Pill (or Pill-shaped trigger) for a non-interactive read-only display: the
// pill shows its current value with no popover or click behaviour. It still answers
// hover, so a tooltip can name its field.
export default function ReadOnlyPill({ children }: { children: ReactNode }) {
  return (
    <span
      className="inline-flex max-w-full [&_[data-pill]]:cursor-default [&_[data-pill]]:hover:bg-transparent"
      onClickCapture={(e) => e.stopPropagation()}
    >
      {children}
    </span>
  );
}
