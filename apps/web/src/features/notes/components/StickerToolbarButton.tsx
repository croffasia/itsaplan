import { useIconHover } from '@animateicons/react';
import type { AnimatedIcon } from '@/lib/animatedIcon';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export default function StickerToolbarButton({
  icon: Icon,
  active,
  onClick,
  label,
}: {
  icon: AnimatedIcon;
  active?: boolean;
  onClick: () => void;
  label: string;
}) {
  const { ref, triggerProps } = useIconHover();
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        aria-label={label}
        // Keep the editor selection when the toolbar is clicked.
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        {...triggerProps}
        className={cn(
          'nodrag flex size-7 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground',
          active && 'bg-foreground/15 text-foreground',
        )}
      >
        <Icon ref={ref} size={14} />
      </TooltipTrigger>
      {/* The toolbar sits at the bottom of the note, so a tooltip above it would
          cover the text being edited. */}
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
