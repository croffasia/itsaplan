'use client';

import type { ComponentProps, ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { cn } from '@/lib/utils';

// One collapsible section of the page details. The action shows only while the section is
// open, and folded sections stack close together.
export default function DocumentDetailsSection({
  id,
  title,
  action,
  className,
  children,
  ...props
}: Omit<ComponentProps<'section'>, 'title'> & {
  id: string;
  title: string;
  action?: ReactNode;
}) {
  const { open, toggle } = usePersistedOpen(`document-details-${id}-open`);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section
      id={`document-details-${id}`}
      data-folded={open ? undefined : ''}
      className={cn(
        'relative mt-7 scroll-mt-2 first:mt-0',
        !open && '[[data-folded]+&]:mt-1',
        className,
      )}
      {...props}
    >
      <div className={cn('flex h-7 items-center justify-between gap-3', open && 'mb-1')}>
        <button
          type="button"
          aria-expanded={open}
          className="flex items-center gap-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
          onClick={toggle}
        >
          {title}
          <Chevron className="size-3 opacity-60" />
        </button>
        {open && action}
      </div>
      {open && children}
    </section>
  );
}
