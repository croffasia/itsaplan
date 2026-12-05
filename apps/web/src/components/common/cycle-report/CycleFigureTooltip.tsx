import type { ReactElement } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { CycleFigure } from '@/hooks/useCycleWorkload';

// Says why the marked `figures` are marked while the pointer is over `children`, one
// element. With none marked, `children` stand alone.
export default function CycleFigureTooltip({
  figures,
  children,
}: {
  figures: CycleFigure[];
  children: ReactElement;
}) {
  const reasons = figures.flatMap((figure) => figure.over);
  if (reasons.length === 0) return children;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="left" className="flex flex-col gap-1">
        {reasons.map((reason) => (
          <span key={reason}>{reason}</span>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}
