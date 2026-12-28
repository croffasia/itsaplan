export type GuideIssue =
  | 'board'
  | 'signUp'
  | 'email'
  | 'team'
  | 'project'
  | 'initiatives'
  | 'cycles'
  | 'agent'
  | 'repository';

export type GuidePage = 'basics' | 'teams' | 'access' | 'agents' | 'setup' | 'instance' | 'hosting';

// Web paths the issues and pages link to. They depend on the team's slug and on the ids of the
// sample initiative and cycle.
export interface GuideLinks {
  workspaceSettings: string;
  teamSettings: string;
  teamProjects: string;
  teamMembers: string;
  projectRoles: string;
  integrations: string;
  agents: string;
  agentTools: string;
  agentSkills: string;
  agentRuns: string;
  agentUsage: string;
  authentication: string;
  authProvider: string;
  emailProvider: string;
  users: string;
  systemRoles: string;
  storage: string;
  instanceGeneral: string;
  initiative: string;
  cycle: string;
}

export interface GuideIssueText {
  title: string;
  // Markdown, one entry per paragraph.
  description: string[];
  steps: string[];
}

export interface GuidePageText {
  title: string;
  // Markdown, one entry per block. A list or a table is the array of its lines.
  content: (string | string[])[];
}

// Screens and buttons are named as the web messages of the same language name them. Columns keep
// their English names: every new project gets them in English.
export interface GuideTexts {
  project: { name: string; description: string };
  initiative: { title: string; description: string[] };
  cycle: { name: string; goal: string };
  checklist: string;
  issues: (links: GuideLinks) => Record<GuideIssue, GuideIssueText>;
  pages: (links: GuideLinks) => Record<GuidePage, GuidePageText>;
}
