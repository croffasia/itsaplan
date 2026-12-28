'use client';

import { useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useExitOnEscape } from '@/hooks/useExitOnEscape';
import { Button } from '@/components/ui/button';

// The side panel a role or a team member opens in. With one panel opened from another,
// Escape closes the inner one.
export default function RolePanel({
  title,
  footer,
  onClose,
  children,
}: {
  title: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const tCommon = useTranslations('common');
  const ref = useRef<HTMLDivElement>(null);
  useExitOnEscape(() => {
    if (!ref.current?.querySelector('[data-role-editor]')) onClose();
  });

  return (
    <div
      ref={ref}
      data-role-editor
      className="fixed inset-0 z-50 flex bg-black/20"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="ml-auto flex h-full w-full flex-col border-l bg-card sm:w-[480px] sm:max-w-[92vw]">
        <div className="flex shrink-0 items-center justify-between gap-3 bg-muted/30 px-6 py-4">
          <h2 className="min-w-0 truncate text-base font-semibold">{title}</h2>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={onClose}
            aria-label={tCommon('close')}
            title={tCommon('close')}
          >
            <X />
          </Button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-4">{children}</div>
        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t px-6 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
