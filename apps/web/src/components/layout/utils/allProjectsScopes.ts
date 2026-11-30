import { Users, type LucideIcon } from 'lucide-react';
import type { Project } from '@/lib/api/endpoints/projects';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import type { BoardField } from '@/utils/boardFields';
import { isTeamRef, teamAllProjects, type AllProjectsScope } from '@/utils/paths';

// What a scope reads to know what it covers.
export interface ScopeData {
  // Every project the user reaches.
  projects: Project[];
  projectsLoaded: boolean;
  teams: Team[] | undefined;
  workspaces: WorkspaceSummary[] | undefined;
}

// The name of a scope and the projects in it the user reaches.
export interface ScopeCover {
  name: string | null;
  projects: Project[];
  loaded: boolean;
}

// The route the Shell is on: its params and its path segments.
export interface ScopeRoute {
  params: Record<string, string | string[] | undefined>;
  segments: string[];
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

// A kind of All projects scope: how a route names one, what it covers and how the chrome
// shows it. The core has the team; an edition adds its own through useAllProjectsScopes in
// `@/cloud`, along with the pages at the paths its scopes name.
export interface AllProjectsScopeKind {
  kind: string;
  // The scope a route names, with the segments read as a team's are: [owner, 'all',
  // section?, ...]. Null when the route is not one of this kind.
  fromRoute: (route: ScopeRoute) => { scope: AllProjectsScope; segments: string[] } | null;
  cover: (id: string, data: ScopeData) => ScopeCover;
  // Its title in the header and the browser tab, given its name; `t` reads `nav`.
  title: (name: string | null, t: Translate) => string;
  // Beside its name under the brand mark.
  Icon: LucideIcon;
  // Where the project switcher opens on it: its team, its workspace.
  owner: (id: string, teams: Team[]) => { teamId?: number; workspaceId?: number };
  // The scope the row of a workspace in the project switcher opens, for a kind with one
  // scope per workspace.
  forWorkspace?: (workspaceId: number) => AllProjectsScope;
  // The fields its board adds to the built-in ones.
  boardFields: BoardField[];
}

const decoded = (value: string | string[] | undefined) =>
  typeof value === 'string' ? decodeURIComponent(value) : null;

export const TEAM_SCOPE: AllProjectsScopeKind = {
  kind: 'team',
  fromRoute: ({ params, segments }) => {
    const teamRef = decoded(params.teamRef);
    if (!teamRef || params.projectKey || params.identifier || segments[1] !== 'all') return null;
    return { scope: teamAllProjects(teamRef), segments };
  },
  cover: (teamRef, { projects, projectsLoaded, teams }) => {
    const own = projects.filter((project) =>
      isTeamRef({ id: project.teamId, ref: project.teamRef }, teamRef),
    );
    const team = teams?.find((entry) => isTeamRef(entry, teamRef));
    return { name: team?.name ?? own[0]?.teamName ?? null, projects: own, loaded: projectsLoaded };
  },
  title: (name, t) => (name ? t('allTeamProjects', { team: name }) : t('allProjects')),
  Icon: Users,
  owner: (teamRef, teams) => {
    const team = teams.find((entry) => isTeamRef(entry, teamRef));
    return { teamId: team?.id, workspaceId: team?.workspaceId };
  },
  boardFields: [],
};

export const CORE_SCOPES: AllProjectsScopeKind[] = [TEAM_SCOPE];

export function scopeOfRoute(kinds: AllProjectsScopeKind[], route: ScopeRoute) {
  for (const kind of kinds) {
    const found = kind.fromRoute(route);
    if (found) return found;
  }
  return null;
}

export const scopeKindOf = (kinds: AllProjectsScopeKind[], name: string) =>
  kinds.find((kind) => kind.kind === name);
