'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { projectPath, teamPath } from '@/utils/paths';
import { useSettingsNavGroups } from '@/hooks/useSettingsNavGroups';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useProjectsQuery } from '@/services/projects.service';

const linkClass = 'shrink-0 truncate text-muted-foreground hover:text-foreground';

// The header title on a project settings page: team › project › Settings › section. Settings leads
// to the first section the user may open, as the project panel's settings entry does. A phone
// keeps Settings › section.
export default function SettingsBreadcrumb({
  projectKey,
  label,
}: {
  projectKey: string;
  label: string;
}) {
  const t = useTranslations('nav');
  const ws = useWorkspaceSlug();
  const project = useProjectsQuery().data?.find((p) => p.ref === projectKey);
  const settingsHref = useSettingsNavGroups(projectKey).firstHref;
  const separator = (
    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
  );

  return (
    <nav className="flex min-w-0 items-center gap-1.5" aria-label={t('settings')}>
      {project && (
        <span className="contents max-md:hidden">
          <Link href={teamPath(ws, project.teamRef)} dir="auto" className={`${linkClass} max-w-40`}>
            {project.teamName}
          </Link>
          {separator}
          <Link href={projectPath(ws, projectKey)} dir="auto" className={`${linkClass} max-w-48`}>
            {project.name}
          </Link>
          {separator}
        </span>
      )}
      {settingsHref ? (
        <Link href={settingsHref} className={linkClass}>
          {t('settings')}
        </Link>
      ) : (
        <span className="shrink-0 text-muted-foreground">{t('settings')}</span>
      )}
      {separator}
      <span className="truncate font-medium" aria-current="page">
        {label}
      </span>
    </nav>
  );
}
