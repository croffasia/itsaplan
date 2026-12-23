'use client';

import type { ReactNode } from 'react';
import type { useDocumentsOfWorkspace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsState from '../DocumentsState';
import DocumentsHomeForYou from '../home/DocumentsHomeForYou';
import DocumentsHomeHeader from '../home/DocumentsHomeHeader';
import DocumentsHomeLoading from '../home/DocumentsHomeLoading';
import DocumentsHomeRecent from '../home/DocumentsHomeRecent';
import DocumentsWorkspaceHomeEmpty from './DocumentsWorkspaceHomeEmpty';
import DocumentsWorkspacePinned from './DocumentsWorkspacePinned';

// Docs home of the workspace, or of its own pages or one of its teams, named by `current`: the
// threads that wait for the user, the pinned pages and the recent pages of its spaces, each with
// the key or name of its space, or the ways to write the first page while there is none.
export default function DocumentsWorkspaceHome({
  current,
  subtitle,
  docs,
}: {
  current?: string;
  subtitle: ReactNode;
  docs: ReturnType<typeof useDocumentsOfWorkspace>;
}) {
  if (docs.failed) {
    return <DocumentsState spaceKey="" current={current} kind="failed" onRetry={docs.retry} />;
  }
  let lists: ReactNode;
  if (docs.documents.length === 0) {
    lists = <DocumentsWorkspaceHomeEmpty spaces={docs.spaces} />;
  } else {
    lists = (
      <>
        <DocumentsHomeForYou threads={docs.forYou} keyOf={docs.keyOf} />
        <DocumentsWorkspacePinned cards={docs.pinned} keyOf={docs.keyOf} />
        <DocumentsHomeRecent documents={docs.documents} visits={docs.visits} keyOf={docs.keyOf} />
      </>
    );
  }
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="flex min-h-full flex-col gap-10 px-4 pt-4 pb-24 max-md:gap-8 sm:px-6 sm:pt-6 lg:px-7 lg:pt-7">
          {docs.loading ? (
            <DocumentsHomeLoading />
          ) : (
            <>
              <DocumentsHomeHeader subtitle={subtitle} />
              {lists}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
