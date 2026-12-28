import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { IssueActionItem } from './IssueActionsMenu';

// One action of the issue's bar as an icon button, named by its tooltip.
export default function IssueActionButton({
  item,
  size,
  className,
}: {
  item: IssueActionItem;
  size: 'icon-xs' | 'icon-sm';
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size={size}
          aria-label={item.label}
          disabled={item.disabled}
          className={cn(
            'text-muted-foreground',
            item.destructive ? 'hover:text-destructive' : 'hover:text-foreground',
            item.active &&
              'bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300',
            className,
          )}
          onClick={item.run}
        >
          {item.icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{item.label}</TooltipContent>
    </Tooltip>
  );
}
