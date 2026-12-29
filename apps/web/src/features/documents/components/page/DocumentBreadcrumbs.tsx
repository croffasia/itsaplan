import Link from 'next/link';
import { Fragment } from 'react';
import { useTranslations } from 'next-intl';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { Skeleton } from '@/components/ui/skeleton';
import {
  documentsArchivePath,
  documentsPath,
  homeProjectDocumentsPath,
  homeTeamDocumentsPath,
  homeWorkspaceDocumentsPath,
} from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useDocumentLinks, useHomeDocumentSpaces } from '../../context/documentLinks';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import { documentChildren } from '../../utils/documentTree';
import DocumentCrumbSeparator from '../DocumentCrumbSeparator';
import DocumentBreadcrumbMenu from './DocumentBreadcrumbMenu';
import DocumentBreadcrumbPlace from './DocumentBreadcrumbPlace';

// Project › Docs › pages inside a project. Under Home: Docs › team › space › pages. Inside a
// project, Docs leads to its Docs. Under Home a project's crumb opens its Docs home under Home, and
// its Docs inside the project in a new tab; a team's own pages and the workspace's lead to their
// Docs home under Home. A narrow screen keeps only the open
// page: the Docs rail shows where it sits.
export default function DocumentBreadcrumbs({
  spaceKey,
  projectName,
  document,
  ancestors = [],
  documents,
  canCreate,
  loading = false,
  onCreate,
}: {
  spaceKey: string;
  projectName?: string;
  // Left out on a page that did not load.
  document?: ProjectDocumentSummary;
  ancestors?: ProjectDocumentSummary[];
  documents: ProjectDocumentSummary[];
  canCreate: boolean;
  loading?: boolean;
  onCreate: (parentId: number | null, isPrivate: boolean) => void;
}) {
  const t = useTranslations('documents');
  const ws = useWorkspaceSlug();
  const links = useDocumentLinks();
  const homeSpace = useHomeDocumentSpaces().find((space) => space.key === spaceKey);
  const archived = document?.archivedAt != null;
  const activeIds = new Set([
    ...ancestors.map((page) => page.id),
    ...(document ? [document.id] : []),
  ]);

  return (
    <nav
      className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden text-[13px]"
      aria-label={t('breadcrumb')}
    >
      <DocumentBreadcrumbPlace
        spaceKey={spaceKey}
        projectName={projectName}
        homeSpace={homeSpace}
      />
      {(homeSpace || !archived) && (
        <span className="contents max-md:hidden">
          <DocumentBreadcrumbMenu
            spaceKey={spaceKey}
            label={homeSpace ? homeSpace.name : t('title')}
            href={homeSpace ? homeSpaceHref(ws, homeSpace) : links.home(spaceKey)}
            plainHref={
              homeSpace?.kind === 'project' ? homeProjectDocumentsPath(ws, spaceKey) : undefined
            }
            pages={documentChildren(null, documents).filter(
              (page) => page.visibility !== 'private',
            )}
            activeIds={activeIds}
            createLabel={t('newDocument')}
            onCreate={canCreate ? () => onCreate(null, false) : undefined}
          />
        </span>
      )}
      {/* Home has no Archived list, so this crumb leads to the project's own there too. A team's
          own pages and the workspace's have none. */}
      {archived && (!homeSpace || homeSpace.kind === 'project') && (
        <>
          {homeSpace && <DocumentCrumbSeparator />}
          <Link
            href={documentsArchivePath(ws, spaceKey)}
            className="shrink-0 rounded-sm px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground max-md:hidden"
          >
            {t('archivedPages')}
          </Link>
        </>
      )}
      {loading && (
        <>
          <DocumentCrumbSeparator />
          <Skeleton className="h-3.5 w-30" />
        </>
      )}
      {document && (
        <>
          <DocumentCrumbSeparator />
          {!archived &&
            ancestors.map((ancestor) => (
              <Fragment key={ancestor.id}>
                <span className="contents max-md:hidden">
                  <DocumentBreadcrumbMenu
                    spaceKey={spaceKey}
                    label={ancestor.title.trim() || t('untitled')}
                    href={links.page(spaceKey, ancestor.id)}
                    pages={documentChildren(ancestor.id, documents)}
                    activeIds={activeIds}
                    createLabel={t('addSubpage')}
                    onCreate={
                      canCreate && ancestor.archivedAt === null
                        ? () => onCreate(ancestor.id, ancestor.isPrivate)
                        : undefined
                    }
                  />
                </span>
                <DocumentCrumbSeparator />
              </Fragment>
            ))}
          <Link
            href={links.page(spaceKey, document.id)}
            aria-current="page"
            className="min-w-0 truncate rounded-sm px-1.5 py-0.5 font-medium text-foreground transition-colors hover:bg-accent"
            dir="auto"
          >
            {document.title.trim() || t('untitled')}
          </Link>
        </>
      )}
    </nav>
  );
}

function homeSpaceHref(ws: string, space: WorkspaceDocumentsSpace): string {
  if (space.kind === 'project') return documentsPath(ws, space.key);
  if (space.teamRef) return homeTeamDocumentsPath(ws, space.teamRef);
  return homeWorkspaceDocumentsPath(ws);
}
