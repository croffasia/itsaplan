import { useParams, usePathname } from 'next/navigation';
import { parseIssueIdentifier, projectRefOf } from '@/utils/paths';

export type ShellRoute = {
  // The workspace's home pages (/<ws>, /<ws>/-/…), which belong to no project: the home
  // page and the places under it, such as the inbox of the workspace's projects.
  home: boolean;
  // The routed project's ref, "<teamRef>.<key>" — what the API takes as {projectKey}.
  projectKey: string | null;
  // The segment after the project key: 'view', 'settings', 'issue', 'members', …
  // null on the project root. On a home page, the segment after '-'.
  sub: string | null;
  activeViewId: number | null;
  section: string | null;
  // The /agents/:section segment, which the header names (see ShellHeaderTitle).
  aiTeamSection: string | null;
  // The project-scoped issue number from the URL, not the internal id.
  routeIssueSeq: number | null;
  routeInitiativeId: number | null;
  routeCycleId: number | null;
  // The board a /<ws>/-/boards/:boardId page shows.
  boardId: number | null;
  // The dashboard a /<ws>/-/dashboards/:dashboardId page shows.
  homeDashboardId: number | null;
  // The note board a Notes page shows, under Home (/<ws>/-/notes/:projectRef/:boardId) or in its
  // project (…/notes/:boardId), with its project's ref.
  noteBoard: { projectRef: string; boardId: number } | null;
  // The work items routes and a board, where the layout and selection commands apply.
  onBoard: boolean;
};

const numericSegment = (value: string | undefined) =>
  value && /^\d+$/.test(value) ? Number(value) : null;

// The parts of the current route the Shell renders from. The open view, settings
// section and issue live in deeper segments than this layout, so they are read
// from the pathname rather than useParams. An issue is routed under its team
// (/acme/ops/issue/MKT-42), so its project comes from the identifier.
export function useShellRoute(): ShellRoute {
  const params = useParams<{ teamRef?: string; projectKey?: string; identifier?: string }>();
  const pathname = usePathname();
  const teamRef = params.teamRef ? decodeURIComponent(params.teamRef) : null;

  const issue = params.identifier
    ? parseIssueIdentifier(decodeURIComponent(params.identifier))
    : null;
  const key = issue?.key ?? (params.projectKey ? decodeURIComponent(params.projectKey) : null);
  const projectKey = teamRef && key ? projectRefOf(teamRef, key) : null;

  // [team, key, sub?, id?, tab?], or nothing (the home page), or ['-', sub, id?], after the
  // workspace.
  const segs = pathname.split('/').filter(Boolean).slice(1);
  const home = segs.length === 0 || segs[0] === '-';
  let sub: string | null;
  if (home) sub = segs[1] ?? null;
  else if (issue) sub = 'issue';
  else sub = segs[2] ?? null;

  const boardId = home && sub === 'boards' ? numericSegment(segs[2]) : null;
  const noteBoardId = sub === 'notes' ? numericSegment(segs[3]) : null;
  // The segment after 'initiatives' / 'cycles' is a list layout when it is a word and a record
  // when it is a number.
  let routeInitiativeId: number | null = null;
  if (sub === 'initiatives') routeInitiativeId = numericSegment(segs[home ? 2 : 3]);

  return {
    home,
    projectKey,
    sub,
    activeViewId: sub === 'view' ? numericSegment(segs[3]) : null,
    section: sub === 'settings' ? (segs[3] ?? null) : null,
    aiTeamSection: sub === 'agents' ? (segs[3] ?? null) : null,
    routeIssueSeq: issue?.sequenceNumber ?? null,
    routeInitiativeId,
    routeCycleId: sub === 'cycles' ? numericSegment(segs[home ? 2 : 3]) : null,
    boardId,
    homeDashboardId: home && sub === 'dashboards' ? numericSegment(segs[2]) : null,
    noteBoard:
      noteBoardId != null
        ? {
            projectRef: home ? decodeURIComponent(segs[2]) : (projectKey ?? ''),
            boardId: noteBoardId,
          }
        : null,
    onBoard: boardId != null || (!home && (sub == null || sub === 'view')),
  };
}
