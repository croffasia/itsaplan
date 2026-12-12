import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeDocumentsPath, homeTeamDocumentsPath, projectPath } from '@/utils/paths';
import DocumentCrumbSeparator from '../DocumentCrumbSeparator';

const crumbClass =
  'max-w-40 shrink-0 truncate rounded-sm px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground max-md:hidden';

// The crumbs before a project's pages. Under Home (`homeProject` set): Docs and the page's team,
// each leading to its Docs home there. Inside a project: the project.
export default function DocumentBreadcrumbPlace({
  projectKey,
  projectName,
  homeProject,
}: {
  projectKey: string;
  projectName?: string;
  homeProject?: Project;
}) {
  const t = useTranslations('documents');
  const ws = useWorkspaceSlug();

  if (homeProject) {
    return (
      <>
        <Link href={homeDocumentsPath(ws)} className={crumbClass}>
          {t('title')}
        </Link>
        <DocumentCrumbSeparator />
        <Link
          href={homeTeamDocumentsPath(ws, homeProject.teamRef)}
          className={crumbClass}
          dir="auto"
        >
          {homeProject.teamName}
        </Link>
        <DocumentCrumbSeparator />
      </>
    );
  }
  if (!projectName) return null;
  return (
    <>
      <Link href={projectPath(ws, projectKey)} className={crumbClass} dir="auto">
        {projectName}
      </Link>
      <DocumentCrumbSeparator />
    </>
  );
}
