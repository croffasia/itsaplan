'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { usePermissions } from '@/hooks/usePermissions';
import { useDocumentCreate } from '../../hooks/useDocumentCreate';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsWorkspaceSpacePages from './DocumentsWorkspaceSpacePages';
import DocumentsWorkspaceSpaceRow from './DocumentsWorkspaceSpaceRow';

// A space in the Docs of the workspace's Home, and while it is open, its pages. A project's pages
// sit one step in. The workspace's and a team's sit level with `children`, a team's projects, and
// load only while `filled` says the space has some.
export default function DocumentsWorkspaceSpace({
  space,
  href,
  active,
  filled = true,
  activeId,
  expanded,
  locate,
  onToggle,
  onLocated,
  children,
}: {
  space: WorkspaceDocumentsSpace;
  href?: string;
  active?: boolean;
  filled?: boolean;
  activeId: number | null;
  expanded: boolean;
  locate: boolean;
  onToggle: () => void;
  onLocated: () => void;
  children?: ReactNode;
}) {
  const { can } = usePermissions(space.access);
  const { create, creating } = useDocumentCreate(space.key);
  const project = space.kind === 'project';

  return (
    <section className={cn(!project && 'mt-4')}>
      <DocumentsWorkspaceSpaceRow
        space={space}
        href={href}
        active={active}
        expanded={expanded}
        canCreate={can('documents', 'create')}
        creating={creating}
        onToggle={onToggle}
        onCreate={() => void create({ parentId: null, isPrivate: false })}
      />
      {expanded && (
        <div className={cn(project && 'ps-3.5')}>
          {filled && (
            <DocumentsWorkspaceSpacePages
              space={space}
              activeId={activeId}
              locate={locate}
              emptyHint={project}
              onLocated={onLocated}
            />
          )}
          {children}
        </div>
      )}
    </section>
  );
}
