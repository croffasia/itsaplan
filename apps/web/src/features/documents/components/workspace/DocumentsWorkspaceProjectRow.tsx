'use client';

import { ChevronRight, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useDroppable } from '@dnd-kit/core';
import { useQueryClient } from '@tanstack/react-query';
import type { Project } from '@/lib/api/endpoints/projects';
import { cn } from '@/lib/utils';
import { documentsQuery } from '@/services/documents.service';
import { projectDropId } from '../../utils/documentMove';
import DocumentIconButton from '../DocumentIconButton';
import DocumentsProjectKey from '../DocumentsProjectKey';

// The row of a project in the Docs of the workspace's Home. A page of another project dropped on
// it moves to the project's top level; a pointer over it starts loading the project's tree.
export default function DocumentsWorkspaceProjectRow({
  project,
  expanded,
  canCreate,
  creating,
  onToggle,
  onCreate,
}: {
  project: Project;
  expanded: boolean;
  canCreate: boolean;
  creating: boolean;
  onToggle: () => void;
  onCreate: () => void;
}) {
  const t = useTranslations('documents');
  const queryClient = useQueryClient();
  const drop = useDroppable({
    id: projectDropId(project.ref),
    disabled: !canCreate,
    data: { projectId: project.id },
  });

  return (
    <div
      ref={drop.setNodeRef}
      className={cn(
        'group/project flex h-8 items-center rounded-md ps-0.5 pe-1 text-sm transition-colors duration-100 hover:bg-accent',
        drop.isOver && 'bg-accent ring-1 ring-primary/40',
      )}
      onPointerEnter={() => void queryClient.prefetchQuery(documentsQuery(project.ref))}
    >
      <button
        type="button"
        aria-expanded={expanded}
        className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        onClick={onToggle}
      >
        <span className="grid size-5.5 shrink-0 place-items-center text-muted-foreground">
          <ChevronRight
            className={cn(
              'size-3.5 transition-transform duration-200 rtl:rotate-180',
              expanded && 'rotate-90 rtl:rotate-90',
            )}
          />
        </span>
        <DocumentsProjectKey projectKey={project.ref} className="max-w-16" />
        <span className="min-w-0 flex-1 truncate text-start" dir="auto">
          {project.name}
        </span>
      </button>
      {canCreate && (
        <DocumentIconButton
          label={t('newDocument')}
          aria-label={t('workspace.newPageInProject', { project: project.name })}
          disabled={creating}
          className="size-6 opacity-0 group-hover/project:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
          onClick={onCreate}
        >
          <Plus />
        </DocumentIconButton>
      )}
    </div>
  );
}
