'use client';

import { Copy, MoreHorizontal, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useWorkflowCanvasActions } from './context/WorkflowCanvasActions';

// The "…" on a node. `nodrag` and `nopan` keep React Flow from starting a drag on it.
export default function WorkflowNodeMenu({ nodeId }: { nodeId: string }) {
  const t = useTranslations('zuna.workflows');
  const actions = useWorkflowCanvasActions();
  if (!actions) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="nodrag nopan -me-1 grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={t('moreActions')}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => actions.duplicate(nodeId)}>
          <Copy />
          {t('duplicate')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => actions.remove(nodeId)}>
          <Trash2 />
          {t('inspector.remove')}
          <span className="ms-auto text-xs text-muted-foreground">Del</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
