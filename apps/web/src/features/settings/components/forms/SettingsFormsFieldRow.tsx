import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

// A field of a channel's dialog: its label on the left, over the control on a phone. `tall` lines
// the label up with the first line of a control that grows.
export default function SettingsFormsFieldRow({
  label,
  htmlFor,
  hint,
  tall = false,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  tall?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'grid gap-1.5 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-x-6',
        tall ? 'sm:items-start' : 'sm:items-center',
      )}
    >
      <div className={cn(tall && 'sm:pt-2')}>
        <Label htmlFor={htmlFor} className="leading-5 font-normal">
          {label}
        </Label>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
