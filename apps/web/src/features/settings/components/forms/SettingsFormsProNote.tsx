import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';

// Marks the part of an example a higher plan has.
export default function SettingsFormsProNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Lock className="size-3.5 shrink-0" />
      {children}
    </p>
  );
}
