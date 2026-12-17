'use client';

import { Archive } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useDocumentPlaces } from '@/cloud';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useDocumentPermissions } from '../../hooks/useDocumentPermissions';
import { useDocumentCreate } from '../../hooks/useDocumentCreate';
import { useDocumentsSearch } from '../../hooks/useDocumentsSearch';
import { useDocumentsQuery } from '@/services/documents.service';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { documentsArchivePath, documentsPlacePath } from '@/utils/paths';
import DocumentsRailBody from './DocumentsRailBody';
import DocumentsRailFooter from './DocumentsRailFooter';
import DocumentsRailFooterLink from './DocumentsRailFooterLink';
import DocumentsRailFrame from './DocumentsRailFrame';
import DocumentsRailHeader from './DocumentsRailHeader';
import DocumentsRailPlaceLinks from './DocumentsRailPlaceLinks';
import DocumentsRailSearch from './DocumentsRailSearch';

// The page tree beside every Docs screen of a project.
export default function DocumentsRail({
  spaceKey,
  view,
  activePlace,
  activeId,
  canRead,
  open,
  shown,
  onOpenChange,
}: {
  spaceKey: string;
  view: 'home' | 'archive' | 'place' | 'page';
  activePlace: string | null;
  activeId: number | null;
  canRead: boolean;
  open: boolean;
  shown: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('documents');
  const ws = useWorkspaceSlug();
  const { can } = useDocumentPermissions();
  const { places } = useDocumentPlaces({ kind: 'project', projectKey: spaceKey });
  const placeHref = (slug: string) => documentsPlacePath(ws, spaceKey, slug);
  const canCreate = can('documents', 'create');
  const live = useDocumentsQuery(spaceKey, '', false, canRead);
  const archived = useDocumentsQuery(spaceKey, '', true, canRead);
  const [search, setSearch] = useDocumentsSearch(spaceKey);
  const term = useDebouncedValue(search.trim(), 250);
  const results = useDocumentsQuery(spaceKey, term, false, canRead && term.length > 0);
  const { create, upload, creating } = useDocumentCreate(spaceKey);
  const documents = live.data ?? [];
  const archivedCount = archived.data?.length ?? null;

  return (
    <DocumentsRailFrame open={open} shown={shown} onOpenChange={onOpenChange}>
      <DocumentsRailHeader
        spaceKey={spaceKey}
        count={canRead && live.isSuccess ? documents.length : null}
        documents={documents}
        showTools={canRead}
        canCreate={canCreate}
        creating={creating}
        onCreate={() => void create({ parentId: null, isPrivate: false })}
        onUpload={(file) => void upload(file)}
      />
      {canRead && (
        <>
          <DocumentsRailSearch value={search} onChange={setSearch} />
          <DocumentsRailBody
            spaceKey={spaceKey}
            homeActive={view === 'home'}
            places={
              <DocumentsRailPlaceLinks
                places={places.filter((place) => place.position === 'top')}
                activePlace={activePlace}
                hrefOf={placeHref}
              />
            }
            activeId={activeId}
            documents={documents}
            loading={live.isLoading}
            failed={live.isLoadingError}
            search={term}
            results={results.data}
            canCreate={canCreate}
            creating={creating}
            onRetry={() => void live.refetch()}
            onCreate={(input) => void create(input)}
          />
          <DocumentsRailFooter
            places={places.filter((place) => place.position === 'bottom')}
            activePlace={activePlace}
            hrefOf={placeHref}
          >
            {live.isSuccess && (documents.length > 0 || Boolean(archivedCount)) && (
              <DocumentsRailFooterLink
                href={documentsArchivePath(ws, spaceKey)}
                icon={Archive}
                label={t('archivedPages')}
                count={archivedCount}
                active={view === 'archive'}
              />
            )}
          </DocumentsRailFooter>
        </>
      )}
    </DocumentsRailFrame>
  );
}
