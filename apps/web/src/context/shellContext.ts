import { createContext, useContext } from 'react';
import type { IssueOpenMode } from '@/lib/api/endpoints/userPreferences';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { Project, ProjectDetail } from '@/lib/api/endpoints/projects';
import type { View } from '@/lib/api/endpoints/views';
import type { AllProjectsScope } from '@/utils/paths';
import type { NewIssueDefaults } from '@/utils/project';
import type { useViewEditor } from '@/hooks/useViewEditor';

// What the Shell layout provides to its child pages (the work items view and the
// settings pages) through React context. The Shell owns the project data, the
// view editor and the project-level overlays; children read them here instead of
// re-querying.
export type ShellContext = {
  // In All projects, the project of the item the page opened, set with focusProject:
  // everything that acts on one project reads it from here.
  project: ProjectDetail | null;
  // Set on an All projects route, with the projects it covers.
  scope: AllProjectsScope | null;
  scopeProjects: Project[];
  focusProject: (ref: string | null) => void;
  filteredProject: ProjectDetail | null;
  views: View[];
  editor: ReturnType<typeof useViewEditor>;
  customFields: CustomField[];
  // Opens an issue. Without `mode` the account's issueOpenMode preference decides
  // between the side panel and the issue page; pass it to force one of them.
  onOpenIssue: (id: number, mode?: IssueOpenMode) => void;
  // Opens the new-issue modal. `onCreated` runs once the issue exists.
  onAddIssue: (defaults: NewIssueDefaults, onCreated?: (created: Issue) => void) => void;
  // What the work items board's filters put on a new issue. onAddIssue applies
  // them already.
  newIssueDefaults: NewIssueDefaults;
  // Opens the side panel on a new conversation with the agent.
  onChatWithAgent: (agentId: number) => void;
  // Opens the side panel on the agent runs: on one of them, or on the list.
  onOpenRuns: (runId: number | null) => void;
};

export const ShellCtx = createContext<ShellContext | null>(null);

// The Shell's onOpenIssue on its own. ShellCtx changes on every Shell render, while
// this changes only with the project and the open-mode preference, so a component
// that every card mounts reads this one.
export const IssueOpenerCtx = createContext<ShellContext['onOpenIssue'] | null>(null);

export function useShell(): ShellContext {
  const ctx = useContext(ShellCtx);
  if (!ctx) throw new Error('useShell must be used within the project Shell');
  return ctx;
}
