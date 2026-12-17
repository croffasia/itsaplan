'use client';

import { DragOverlay, useDndContext } from '@dnd-kit/core';
import { useTranslations } from 'next-intl';
import DocumentsRailIcon from '../DocumentsRailIcon';

// The page under the pointer while it is dragged. It is drawn above the rail, so it follows the
// pointer into another tree and past the rail's edges without scrolling the rail.
export default function DocumentDragOverlay() {
  const t = useTranslations('documents');
  const page = useDndContext().active?.data.current as
    { title: string; icon: string | null } | undefined;

  return (
    <DragOverlay>
      {page && (
        <div className="flex h-8 cursor-grabbing items-center gap-2 rounded-md bg-accent px-2 text-sm shadow-[var(--overlay-shadow)]">
          <DocumentsRailIcon icon={page.icon} />
          <span className="min-w-0 flex-1 truncate" dir="auto">
            {page.title.trim() || t('untitled')}
          </span>
        </div>
      )}
    </DragOverlay>
  );
}
