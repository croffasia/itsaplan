'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { House } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type {
  NewProjectDocumentInput,
  ProjectDocumentSummary,
} from '@/lib/api/endpoints/documents';
import { useDocumentLinks } from '../../context/documentLinks';
import { useDocumentsRailView } from '../../hooks/useDocumentsRailView';
import DocumentsRailEmpty from './DocumentsRailEmpty';
import DocumentsRailFailed from './DocumentsRailFailed';
import DocumentsRailIcon from '../DocumentsRailIcon';
import DocumentsRailLink from './DocumentsRailLink';
import DocumentsRailLoading from './DocumentsRailLoading';
import DocumentsRailPages from './DocumentsRailPages';
import DocumentsRailResults from './DocumentsRailResults';

export default function DocumentsRailBody({
  projectKey,
  homeActive,
  places,
  activeId,
  documents,
  loading,
  failed,
  search,
  results,
  canCreate,
  creating,
  onRetry,
  onCreate,
}: {
  projectKey: string;
  homeActive: boolean;
  places: ReactNode;
  activeId: number | null;
  documents: ProjectDocumentSummary[];
  loading: boolean;
  failed: boolean;
  search: string;
  results: ProjectDocumentSummary[] | undefined;
  canCreate: boolean;
  creating: boolean;
  onRetry: () => void;
  onCreate: (input: NewProjectDocumentInput) => void;
}) {
  const t = useTranslations('documents');
  const links = useDocumentLinks();
  const { scroll, setView } = useDocumentsRailView(projectKey);
  const scroller = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  const lastScroll = useRef(scroll);
  useEffect(() => {
    if (loading || restored.current || !scroller.current) return;
    scroller.current.scrollTop = scroll;
    lastScroll.current = scroll;
    restored.current = true;
  }, [loading, scroll]);
  useEffect(
    () => () => setView((previous) => ({ ...previous, scroll: lastScroll.current })),
    [setView],
  );

  const content = () => {
    if (loading) return <DocumentsRailLoading />;
    if (failed) return <DocumentsRailFailed onRetry={onRetry} />;
    if (search) {
      return (
        <DocumentsRailResults
          query={search}
          results={results}
          activeId={activeId}
          refOf={() => projectKey}
          create={
            canCreate
              ? {
                  creating,
                  onCreate: (title) => onCreate({ title, parentId: null, isPrivate: false }),
                }
              : undefined
          }
        />
      );
    }
    return (
      <>
        <DocumentsRailLink
          href={links.home(projectKey)}
          active={homeActive}
          icon={<DocumentsRailIcon icon={null} fallback={<House className="size-3.5" />} />}
          title={t('homeView')}
        />
        {places}
        {documents.length === 0 ? (
          <DocumentsRailEmpty title={t('emptyTitle')} description={t('railEmptyHint')} />
        ) : (
          <DocumentsRailPages
            projectKey={projectKey}
            documents={documents}
            activeId={activeId}
            canCreate={canCreate}
            creating={creating}
            onCreate={onCreate}
          />
        )}
      </>
    );
  };

  return (
    <div
      ref={scroller}
      className="min-h-0 flex-1 [scrollbar-width:thin] overflow-y-auto px-3 pt-1 pb-4"
      onScroll={(event) => {
        lastScroll.current = event.currentTarget.scrollTop;
      }}
    >
      {content()}
    </div>
  );
}
