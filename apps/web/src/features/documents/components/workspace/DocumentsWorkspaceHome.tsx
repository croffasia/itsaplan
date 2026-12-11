'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { useDocumentsOfWorkspace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentTopBar from '../DocumentTopBar';
import DocumentsCrumbs from '../DocumentsCrumbs';
import DocumentsState from '../DocumentsState';
import DocumentsHomeForYou from '../home/DocumentsHomeForYou';
import DocumentsHomeHeader from '../home/DocumentsHomeHeader';
import DocumentsHomeLoading from '../home/DocumentsHomeLoading';
import DocumentsHomeRecent from '../home/DocumentsHomeRecent';
import DocumentsWorkspacePinned from './DocumentsWorkspacePinned';

// Docs home of the workspace or of one of its teams (`teamName`): the threads that wait for the
// user, the pinned pages and the recent pages of its projects, each with its project's key.
export default function DocumentsWorkspaceHome({
  teamName,
  subtitle,
  docs,
}: {
  teamName?: string;
  subtitle: string;
  docs: ReturnType<typeof useDocumentsOfWorkspace>;
}) {
  const t = useTranslations('documents');

  if (docs.failed) {
    return <DocumentsState projectKey="" current={teamName} kind="failed" onRetry={docs.retry} />;
  }
  let lists: ReactNode;
  if (docs.documents.length === 0) {
    lists = <p className="text-sm text-muted-foreground">{t('workspace.emptyHint')}</p>;
  } else {
    lists = (
      <>
        <DocumentsHomeForYou threads={docs.forYou} refOf={docs.refOf} />
        <DocumentsWorkspacePinned cards={docs.pinned} refOf={docs.refOf} />
        <DocumentsHomeRecent documents={docs.documents} visits={docs.visits} refOf={docs.refOf} />
      </>
    );
  }
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <DocumentTopBar>
        <DocumentsCrumbs projectKey="" current={teamName} />
      </DocumentTopBar>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="flex flex-col gap-10 px-[clamp(16px,2.5vw,32px)] pt-8 pb-24 max-md:gap-8 max-md:pt-6">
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
