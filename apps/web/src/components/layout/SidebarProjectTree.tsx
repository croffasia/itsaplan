import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import { useSession } from '@/lib/auth-client';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useProjectsQuery } from '@/services/projects.service';
import { SidebarGroup, SidebarGroupLabel } from '@/components/ui/sidebar';
import SearchInput from '@/components/common/SearchInput';
import SidebarTeamsActions from '@/components/layout/SidebarTeamsActions';
import SidebarProjectGroup from '@/components/layout/SidebarProjectGroup';
import SidebarProjectTreeTeam from '@/components/layout/SidebarProjectTreeTeam';
import { useRecentProjects } from './hooks/useRecentProjects';

const RECENT_SHOWN = 5;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

// The Projects panel: a search, the starred projects, the ones opened last that are not starred,
// then every project under its team, the teams folded. A project the user hid stays out, unless
// it is the one open. A search lists the teams alone, opened to their matches.
export default function SidebarProjectTree() {
  const t = useTranslations('nav');
  const ws = useWorkspaceSlug();
  const workspace = useCurrentWorkspace();
  const currentKey = useShellRoute().projectKey;
  const { data: session } = useSession();
  const recentIds = useRecentProjects(session?.user.id).ids;
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const listed = (useProjectsQuery().data ?? []).filter(
    (p) => p.workspaceSlug === ws && (!p.isHidden || p.ref === currentKey),
  );
  // Taken before the search, so the names keep their place while it narrows the list.
  const keyChars = Math.max(1, ...listed.map((p) => p.key.length));
  const starred = listed.filter((p) => p.isFavorite).sort(byName);
  const recent = recentIds
    .map((id) => listed.find((p) => p.id === id))
    .filter((p): p is Project => !!p && !p.isFavorite)
    .slice(0, RECENT_SHOWN);
  const projects = listed.filter(
    (p) => !needle || p.name.toLowerCase().includes(needle) || p.key.toLowerCase().includes(needle),
  );
  const teams = new Map<
    number,
    { id: number; name: string; image: string | null; projects: Project[] }
  >();
  for (const project of [...projects].sort(byName)) {
    const team = teams.get(project.teamId);
    if (team) team.projects.push(project);
    else
      teams.set(project.teamId, {
        id: project.teamId,
        name: project.teamName,
        image: project.teamImage,
        projects: [project],
      });
  }

  return (
    <>
      <SidebarGroup className="py-0">
        <SearchInput value={query} onChange={setQuery} placeholder={t('findProject')} compact />
      </SidebarGroup>
      {!needle && (
        <>
          <SidebarProjectGroup
            label={t('projectPicker.starred')}
            storageKey="sidebar-projects-starred-open"
            defaultOpen={false}
            projects={starred}
            currentKey={currentKey}
            keyChars={keyChars}
          />
          <SidebarProjectGroup
            label={t('projectPicker.recent')}
            storageKey="sidebar-projects-recent-open"
            projects={recent}
            currentKey={currentKey}
            keyChars={keyChars}
          />
        </>
      )}
      <div className="flex flex-col">
        {!needle && (teams.size > 0 || workspace?.canCreateTeam) && (
          <SidebarGroup className="pb-0">
            <SidebarGroupLabel>{t('teams')}</SidebarGroupLabel>
            <SidebarTeamsActions project={listed.find((p) => p.ref === currentKey)} />
          </SidebarGroup>
        )}
        {[...teams.values()].sort(byName).map((team) => (
          <SidebarProjectTreeTeam
            key={team.id}
            name={team.name}
            image={team.image}
            projects={team.projects}
            currentKey={currentKey}
            forceOpen={!!needle}
            keyChars={keyChars}
          />
        ))}
      </div>
      {needle && teams.size === 0 && (
        <p className="px-4 py-2 text-sm text-muted-foreground">{t('projectPicker.noResults')}</p>
      )}
    </>
  );
}
