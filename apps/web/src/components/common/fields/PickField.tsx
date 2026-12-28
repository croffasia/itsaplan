import { forwardRef, type ComponentProps } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

// The trigger of a pick list drawn as a select field: the value, then a chevron or
// another `icon` at the end.
const PickField = forwardRef<
  HTMLButtonElement,
  ComponentProps<'button'> & { size?: 'sm' | 'default'; icon?: LucideIcon }
>(({ size = 'default', icon: Icon = ChevronDown, className, children, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    className={cn(
      'flex min-w-0 items-center gap-2 rounded-md border border-input bg-transparent px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:hover:bg-input/50',
      size === 'sm' ? 'h-8' : 'h-9',
      className,
    )}
    {...props}
  >
    <span className="flex min-w-0 flex-1 items-center gap-2 text-start">{children}</span>
    <Icon className="size-4 shrink-0 text-muted-foreground" />
  </button>
));
PickField.displayName = 'PickField';

export default PickField;
