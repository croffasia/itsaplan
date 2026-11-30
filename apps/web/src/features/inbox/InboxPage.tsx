'use client';

import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { projectsWithInbox } from '@/utils/inboxNotification';
import { allProjectsPath } from '@/utils/paths';
import InboxView from './components/InboxView';

// The inbox of a project (/:team/:projectKey/inbox) or of All projects (/:team/all/inbox,
// /workspaces/:id/all/inbox): a list of the session user's notifications on the left,
// the selected issue on the right. On a narrow screen only one of the two is on screen
// at a time.
export default function InboxPage() {
  const t = useTranslations('inbox');
  const { project, scope, scopeProjects } = useShell();
  // Keyed by the inbox: the stored filters are read on mount.
  if (scope) {
    const projects = projectsWithInbox(scopeProjects);
    if (projects.length === 0) {
      return (
        <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
          {t('empty')}
        </div>
      );
    }
    const inboxKey = allProjectsPath(scope);
    return <InboxView key={inboxKey} inboxKey={inboxKey} projects={projects} />;
  }
  if (!project) return null;
  const inboxKey = project.project.ref;
  return <InboxView key={inboxKey} inboxKey={inboxKey} projects={[project.project]} />;
}
