import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeDocumentsPath, homeTeamDocumentsPath, projectPath } from '@/utils/paths';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentCrumbSeparator from '../DocumentCrumbSeparator';

const crumbClass =
  'max-w-40 shrink-0 truncate rounded-sm px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground max-md:hidden';

// The crumbs before a space's pages. Under Home (`homeSpace` set): Docs and the space's team,
// each leading to its Docs home there. Inside a project: the project.
export default function DocumentBreadcrumbPlace({
  spaceKey,
  projectName,
  homeSpace,
}: {
  spaceKey: string;
  projectName?: string;
  homeSpace?: WorkspaceDocumentsSpace;
}) {
  const t = useTranslations('documents');
  const ws = useWorkspaceSlug();

  if (homeSpace) {
    return (
      <>
        <Link href={homeDocumentsPath(ws)} className={crumbClass}>
          {t('title')}
        </Link>
        <DocumentCrumbSeparator />
        {homeSpace.teamRef && (
          <>
            <Link
              href={homeTeamDocumentsPath(ws, homeSpace.teamRef)}
              className={crumbClass}
              dir="auto"
            >
              {homeSpace.teamName}
            </Link>
            <DocumentCrumbSeparator />
          </>
        )}
      </>
    );
  }
  if (!projectName) return null;
  return (
    <>
      <Link href={projectPath(ws, spaceKey)} className={crumbClass} dir="auto">
        {projectName}
      </Link>
      <DocumentCrumbSeparator />
    </>
  );
}
