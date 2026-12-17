'use client';

import { useRef, useState } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// The initiative name in the header, cut to one line. The tooltip with the whole name opens only
// when the cut hides part of it.
export default function InitiativeHeaderTitle({ title }: { title: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => {
        const el = ref.current;
        setOpen(next && el !== null && el.scrollWidth > el.clientWidth);
      }}
    >
      <TooltipTrigger asChild>
        <span ref={ref} dir="auto" className="max-w-sm truncate text-sm font-semibold">
          {title}
        </span>
      </TooltipTrigger>
      <TooltipContent dir="auto" className="max-w-sm">
        {title}
      </TooltipContent>
    </Tooltip>
  );
}
