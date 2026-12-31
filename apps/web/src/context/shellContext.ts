import { createContext, useContext } from 'react';
import type { IssueOpenMode } from '@/lib/api/endpoints/userPreferences';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { View } from '@/lib/api/endpoints/views';
import type { NewIssueDefaults } from '@/utils/project';
import type { useViewEditor } from '@/hooks/useViewEditor';

// What the Shell layout provides to its child pages (the work items view and the
// settings pages) through React context. The Shell owns the project data, the
// view editor and the project-level overlays; children read them here instead of
// re-querying.
export type ShellContext = {
  // On the home pages, which belong to no project.
  home: boolean;
  project: ProjectDetail | null;
  filteredProject: ProjectDetail | null;
  views: View[];
  editor: ReturnType<typeof useViewEditor>;
  customFields: CustomField[];
  // Opens an issue. Without `mode` the account's issueOpenMode preference decides
  // between the side panel, dialog and issue page; pass it to force one of them.
  onOpenIssue: (id: number, mode?: IssueOpenMode) => void;
  // Opens the new-issue modal. `onCreated` runs once the issue exists.
  onAddIssue: (defaults: NewIssueDefaults, onCreated?: (created: Issue) => void) => void;
  // What the work items board's filters put on a new issue. onAddIssue applies
  // them already.
  newIssueDefaults: NewIssueDefaults;
  // A board or a Home dashboard that holds no project the person may read, which leaves
  // `project` null.
  noProjects: boolean;
  // Opens the side panel on a new conversation with the agent, sending `prompt` when given.
  // `fullscreen` stands the panel over the whole page.
  onChatWithAgent: (agentId: number, open?: { prompt?: string; fullscreen?: boolean }) => void;
  agentsPanelOpen: boolean;
  // Opens the agent editor on a new agent of the team. Null in a shell given no editor.
  onCreateAgent: ((teamId: number) => void) | null;
  // Opens the agent editor on an agent of the team. Null in a shell given no editor.
  onEditAgent: ((teamId: number, agentId: number) => void) | null;
  // Opens the side panel on the agent runs: on one of them, or on the list.
  onOpenRuns: (runId: number | null) => void;
  // On a home page, loads a project as `project`, or none for null: the inbox of the
  // workspace's projects opens a notification in it.
  focusProject: (ref: string | null) => void;
  // On a home list, opens an issue of the project in the side panel or dialog, which loads the
  // project as `project` while it shows the issue.
  onOpenHomeIssue: (projectRef: string, issueId: number) => void;
  // Where a page puts its own breadcrumb in the header (ShellHeaderCrumbs): the element, and
  // `claim`, held while the page shows one so the page's label gives way.
  header: { slot: HTMLElement | null; claim: () => () => void };
};

// What the agent editor is open on: an agent of the team, or a new one for null.
export type AgentEditorTarget = { teamId: number; agentId: number | null };

// A conversation a page asked the agents panel to start.
export type ChatRequest = { agentId: number; prompt: string | null };

export const ShellCtx = createContext<ShellContext | null>(null);

// The Shell's onOpenIssue on its own. ShellCtx changes on every Shell render, while
// this never does, so a component that every card mounts reads this one.
export const IssueOpenerCtx = createContext<ShellContext['onOpenIssue'] | null>(null);

// What the current user may do in the Shell's project, on its own for the same reason: every
// card and row checks it (usePermissions). ShellProvider fills it.
export const ProjectAccessCtx = createContext<Pick<ProjectDetail, 'viewer' | 'permissions'> | null>(
  null,
);

export function useShell(): ShellContext {
  const ctx = useContext(ShellCtx);
  if (!ctx) throw new Error('useShell must be used within the project Shell');
  return ctx;
}
