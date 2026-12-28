'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Building2, ChevronRight, Plus, Settings2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useDroppable } from '@dnd-kit/core';
import { useQueryClient } from '@tanstack/react-query';
import TeamMark from '@/components/common/TeamMark';
import WorkspaceMark from '@/components/common/WorkspaceMark';
import { cn } from '@/lib/utils';
import { documentsQuery } from '@/services/documents.service';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import { spaceDropId } from '../../utils/documentMove';
import DocumentIconButton from '../DocumentIconButton';
import DocumentsProjectKey from '../DocumentsProjectKey';
import DocumentsWorkspaceSpaceSettings from './DocumentsWorkspaceSpaceSettings';

// The row of a space in the Docs of the workspace's Home: a project by its key, a team by its mark,
// the workspace. With `href` the name opens the space's own page and the chevron alone folds it.
// A page of other Docs dropped on it moves to the space's top level; a pointer over it starts
// loading its tree. Whoever runs a team's own pages or the workspace's sets here who edits them.
export default function DocumentsWorkspaceSpaceRow({
  space,
  href,
  active = false,
  expanded,
  canCreate,
  creating,
  onToggle,
  onCreate,
}: {
  space: WorkspaceDocumentsSpace;
  href?: string;
  active?: boolean;
  expanded: boolean;
  canCreate: boolean;
  creating: boolean;
  onToggle: () => void;
  onCreate: () => void;
}) {
  const t = useTranslations('documents');
  const queryClient = useQueryClient();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const configurable = space.kind !== 'project' && space.access.viewer.role === 'owner';
  const drop = useDroppable({
    id: spaceDropId(space.key),
    disabled: !canCreate,
    data: { spaceKey: space.key },
  });
  const chevron = (
    <span className="grid size-5.5 shrink-0 place-items-center text-muted-foreground">
      <ChevronRight
        className={cn(
          'size-3.5 transition-transform duration-200 rtl:rotate-180',
          expanded && 'rotate-90 rtl:rotate-90',
        )}
      />
    </span>
  );
  const name = (
    <>
      {space.kind === 'project' && (
        <DocumentsProjectKey projectRef={space.key} className="max-w-16" />
      )}
      {space.kind === 'team' && <TeamMark name={space.name} image={space.image} small />}
      {space.kind === 'workspace' && (
        <WorkspaceMark
          name={space.name}
          color={null}
          image={space.image}
          icon={<Building2 className="size-3.5 shrink-0 text-muted-foreground" />}
          className="size-3.5 rounded-[3px] text-[8px]"
        />
      )}
      <span className="min-w-0 flex-1 truncate text-start" dir="auto">
        {space.name}
      </span>
    </>
  );
  const target = 'rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60';
  const action =
    'size-6 opacity-0 group-hover/project:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100';

  return (
    <div
      ref={drop.setNodeRef}
      className={cn(
        'group/project flex h-8 items-center rounded-md ps-0.5 pe-1 text-sm transition-colors duration-100 hover:bg-accent',
        active && 'bg-accent font-medium',
        drop.isOver && 'bg-accent ring-1 ring-primary/40',
      )}
      onPointerEnter={() => void queryClient.prefetchQuery(documentsQuery(space.key))}
    >
      {href ? (
        <>
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={space.name}
            className={cn('me-2 h-full', target)}
            onClick={onToggle}
          >
            {chevron}
          </button>
          <Link
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn('flex h-full min-w-0 flex-1 items-center gap-2', target)}
          >
            {name}
          </Link>
        </>
      ) : (
        <button
          type="button"
          aria-expanded={expanded}
          className={cn('flex h-full min-w-0 flex-1 items-center gap-2', target)}
          onClick={onToggle}
        >
          {chevron}
          {name}
        </button>
      )}
      {configurable && (
        <DocumentIconButton
          label={t(
            space.kind === 'team' ? 'spaceSettings.teamTitle' : 'spaceSettings.workspaceTitle',
          )}
          className={action}
          onClick={() => setSettingsOpen(true)}
        >
          <Settings2 />
        </DocumentIconButton>
      )}
      {settingsOpen && (
        <DocumentsWorkspaceSpaceSettings space={space} onClose={() => setSettingsOpen(false)} />
      )}
      {canCreate && (
        <DocumentIconButton
          label={t('newDocument')}
          aria-label={t('workspace.newPageInProject', { project: space.name })}
          disabled={creating}
          className={action}
          onClick={onCreate}
        >
          <Plus />
        </DocumentIconButton>
      )}
    </div>
  );
}
