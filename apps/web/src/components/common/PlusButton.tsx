import type { ComponentProps } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// The plus of a sidebar heading. Its tooltip names what it creates and, with `hint`, says what that
// is. Spreads the rest of its props on the button, so a Radix trigger can render it through
// `asChild`.
export default function PlusButton({
  label,
  hint,
  className,
  ...props
}: ComponentProps<typeof Button> & { label: string; hint?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          className={cn('text-muted-foreground', className)}
          {...props}
        >
          <Plus className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right" className="max-w-56">
        <p className={cn(hint && 'font-medium')}>{label}</p>
        {hint && <p className="mt-0.5 text-muted-foreground">{hint}</p>}
      </TooltipContent>
    </Tooltip>
  );
}
