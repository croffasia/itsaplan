import type { ComponentProps, ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

// A row of the action dialog's form: its label on the left, what it sets on the right. The
// block editor of an edition's extension (useActionExtensions) renders its own row with it.
// `labelClassName` lines the label up with a control taller than a pill.
export function SettingsActionField({
  label,
  htmlFor,
  labelClassName,
  children,
}: {
  label: string;
  htmlFor?: string;
  labelClassName?: string;
  children: ReactNode;
}) {
  const Label = htmlFor ? 'label' : 'div';
  return (
    <>
      <Label htmlFor={htmlFor} className={cn('pt-1 text-sm leading-5 font-medium', labelClassName)}>
        {label}
      </Label>
      <div className="min-w-0">{children}</div>
    </>
  );
}

// Adds one thing to the action in a click: a condition, a field it sets, a block.
export function SettingsActionAdd({ className, children, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        'flex h-7 items-center gap-1 rounded-full bg-muted/60 ps-2 pe-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
        className,
      )}
      {...props}
    >
      <Plus className="size-3.5" />
      {children}
    </button>
  );
}
