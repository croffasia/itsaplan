import type { ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';

// Why a schedule cannot be created in the project picked yet, over the dialog's fields, with what
// to do about it: no agent to run it, or the project's agents that did not load.
export function SettingsScheduleProjectNotice({
  title,
  hint,
  action,
}: {
  title: string;
  hint: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-border/60 bg-muted/30 px-3 py-2.5">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {action}
    </div>
  );
}
