'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// The project name an issue breadcrumb starts with, cut to a short width. The tooltip with the
// whole name opens only when the cut hides part of it.
export default function IssueBreadcrumbProject({ href, name }: { href: string; name: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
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
        <Link
          ref={ref}
          href={href}
          dir="auto"
          className="max-w-40 truncate text-muted-foreground hover:text-foreground"
        >
          {name}
        </Link>
      </TooltipTrigger>
      <TooltipContent dir="auto" className="max-w-sm wrap-anywhere">
        {name}
      </TooltipContent>
    </Tooltip>
  );
}
