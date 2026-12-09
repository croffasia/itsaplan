'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// The menu a right click on the empty canvas opens at the pointer.
export default function WorkflowPaneMenu({
  at,
  onAdd,
  onClose,
}: {
  at: { x: number; y: number } | null;
  onAdd: (type: 'trigger' | 'step') => void;
  onClose: () => void;
}) {
  const t = useTranslations('zuna.workflows');
  return (
    <DropdownMenu open={at !== null} onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden
          className="pointer-events-none absolute size-0"
          style={{ left: at?.x ?? 0, top: at?.y ?? 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={() => onAdd('step')}>
          <Plus />
          {t('addStep')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAdd('trigger')}>
          <Plus />
          {t('addTrigger')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
