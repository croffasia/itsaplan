'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useRecentDocuments } from '@/hooks/useDocumentNavigation';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useDocumentLinks, useHomeDocumentSpaces } from '../../context/documentLinks';
import { useDocumentSpace } from '../../context/documentSpace';
import { useDocumentThreadsForYouQuery } from '../../services/documents.service';
import DocumentsHomeEmpty from './DocumentsHomeEmpty';
import DocumentsHomeForYou from './DocumentsHomeForYou';
import DocumentsHomeHeader from './DocumentsHomeHeader';
import DocumentsHomeLoading from './DocumentsHomeLoading';
import DocumentsHomePinned from './DocumentsHomePinned';
import DocumentsHomeRecent from './DocumentsHomeRecent';

export default function DocumentsHome({
  spaceKey,
  documents,
  loading,
  canCreate,
  creating,
  onCreate,
  onUpload,
}: {
  spaceKey: string;
  documents: ProjectDocumentSummary[];
  loading: boolean;
  canCreate: boolean;
  creating: boolean;
  onCreate: () => void;
  onUpload: (file: File) => void;
}) {
  const t = useTranslations('documents');
  const projectName = useDocumentSpace()?.name ?? '';
  // Under Home the project's home sits among those of all teams, so it names its team.
  const homeSpace = useHomeDocumentSpaces().find((space) => space.key === spaceKey);
  const team =
    useDocumentLinks().inHome && homeSpace?.teamName
      ? { name: homeSpace.teamName, image: homeSpace.teamImage }
      : undefined;
  const threads = useDocumentThreadsForYouQuery(spaceKey).data ?? [];
  const { visits } = useRecentDocuments(spaceKey);
  const keyOf = () => spaceKey;
  const actions = canCreate ? { creating, onCreate, onUpload } : undefined;

  let content: ReactNode;
  if (loading) {
    content = <DocumentsHomeLoading />;
  } else if (documents.length === 0) {
    content = (
      <>
        <DocumentsHomeHeader subtitle={projectName} team={team} />
        <DocumentsHomeEmpty spaceKey={spaceKey} actions={actions} />
      </>
    );
  } else {
    content = (
      <>
        <DocumentsHomeHeader
          subtitle={t('home.pageCount', { count: documents.length, project: projectName })}
          team={team}
          actions={actions}
        />
        <DocumentsHomeForYou threads={threads} keyOf={keyOf} />
        <DocumentsHomePinned spaceKey={spaceKey} documents={documents} />
        <DocumentsHomeRecent documents={documents} visits={visits} keyOf={keyOf} />
      </>
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="flex flex-col gap-10 px-4 pt-4 pb-24 max-md:gap-8 sm:px-6 sm:pt-6 lg:px-7 lg:pt-7">
          {content}
        </div>
      </div>
    </div>
  );
}
