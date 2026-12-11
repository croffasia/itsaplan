'use client';

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Direction } from 'radix-ui';
import ResizeGrip from '@/components/common/ResizeGrip';
import { useExitOnEscape } from '@/hooks/useExitOnEscape';
import { usePersistedWidth } from '@/hooks/usePersistedWidth';
import { cn } from '@/lib/utils';

const MIN_W = 272;
const MAX_W = 640;

// The column the rail fills, with its resize grip. Below `md` it is a drawer over the page.
export default function DocumentsRailFrame({
  open,
  shown,
  onOpenChange,
  children,
}: {
  open: boolean;
  shown: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const t = useTranslations('documents');
  const aside = useRef<HTMLElement>(null);
  const direction = Direction.useDirection();
  const { width, setWidth } = usePersistedWidth('docs-rail:width', MIN_W, MIN_W, MAX_W);
  useExitOnEscape(() => onOpenChange(false), open);
  useEffect(() => {
    if (open) aside.current?.focus();
  }, [open]);

  return (
    <>
      <aside
        ref={aside}
        tabIndex={-1}
        aria-label={t('railLabel')}
        className={cn(
          'relative flex w-(--rail-w) shrink-0 flex-col overflow-hidden bg-rail outline-none',
          'motion-reduce:transition-none max-md:fixed max-md:inset-y-0 max-md:start-0 max-md:z-40 max-md:w-[min(86vw,20rem)] max-md:pt-[env(safe-area-inset-top)] max-md:shadow-[var(--side-panel-shadow)] max-md:transition-[translate,visibility] max-md:duration-250 max-md:ease-out',
          !open && 'max-md:invisible max-md:-translate-x-full max-md:rtl:translate-x-full',
          !shown && 'md:hidden',
        )}
        style={{ '--rail-w': `${width}px` } as CSSProperties}
      >
        <ResizeGrip
          label={t('resizeRail')}
          className="absolute inset-y-0 end-0 z-10 hidden md:block"
          onDrag={(deltaX) => setWidth(width + (direction === 'rtl' ? -deltaX : deltaX))}
          onReset={() => setWidth(MIN_W)}
        />
        {children}
      </aside>
      {open && (
        <div
          className="fixed inset-0 z-35 animate-in bg-black/30 fade-in-0 md:hidden"
          aria-hidden
          onClick={() => onOpenChange(false)}
        />
      )}
    </>
  );
}
