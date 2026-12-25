import type { ReactNode } from 'react';

// Rows of a channel's dialog that answer one question, under it.
export default function SettingsFormsFieldGroup({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      {title && <h3 className="text-sm font-semibold">{title}</h3>}
      {children}
    </section>
  );
}
