import Link from 'next/link';
import { Fragment } from 'react';
import { useTranslations } from 'next-intl';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { Skeleton } from '@/components/ui/skeleton';
import { documentsArchivePath, documentsPath, homeProjectDocumentsPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useDocumentLinks, useHomeDocumentProjects } from '../../context/documentLinks';
import { documentChildren } from '../../utils/documentTree';
import DocumentCrumbSeparator from '../DocumentCrumbSeparator';
import DocumentBreadcrumbMenu from './DocumentBreadcrumbMenu';
import DocumentBreadcrumbPlace from './DocumentBreadcrumbPlace';

// Project › Docs › pages inside a project. Under Home: Docs › team › project › pages, the project
// leading to its Docs home there, or to its Docs inside the project in a new tab. A narrow screen
// keeps only the open page: the Docs rail shows where it sits.
export default function DocumentBreadcrumbs({
  projectKey,
  projectName,
  document,
  ancestors = [],
  documents,
  canCreate,
  loading = false,
  onCreate,
}: {
  projectKey: string;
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
  const homeProject = useHomeDocumentProjects().find(
    ({ project }) => project.ref === projectKey,
  )?.project;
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
        projectKey={projectKey}
        projectName={projectName}
        homeProject={homeProject}
      />
      {(homeProject || !archived) && (
        <span className="contents max-md:hidden">
          <DocumentBreadcrumbMenu
            projectKey={projectKey}
            label={homeProject ? homeProject.name : t('title')}
            href={homeProject ? documentsPath(ws, projectKey) : links.home(projectKey)}
            plainHref={homeProject ? homeProjectDocumentsPath(ws, projectKey) : undefined}
            pages={documentChildren(null, documents).filter(
              (page) => page.visibility !== 'private',
            )}
            activeIds={activeIds}
            createLabel={t('newDocument')}
            onCreate={canCreate ? () => onCreate(null, false) : undefined}
          />
        </span>
      )}
      {/* Home has no Archived list, so this crumb leads to the project's own there too. */}
      {archived && (
        <>
          {homeProject && <DocumentCrumbSeparator />}
          <Link
            href={documentsArchivePath(ws, projectKey)}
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
                    projectKey={projectKey}
                    label={ancestor.title.trim() || t('untitled')}
                    href={links.page(projectKey, ancestor.id)}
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
            href={links.page(projectKey, document.id)}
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
