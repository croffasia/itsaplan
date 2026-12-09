import type { ComponentType } from 'react';

export interface HomeAsideTabProps {
  // The projects of the home page's scope, or null for every project.
  projectIds: number[] | null;
  // Each project's workspace, team and name by its id, as useHomeScope gives them.
  paths: Map<number, string[]>;
}

// One tab of the column beside the home page's lists, each showing a short list of its own:
// `link` opens the whole of it, `badge` counts what waits in the scope (hidden at 0). With one
// tab the column shows its title in place of tabs. The hosted build adds its own through
// useHomeAsideTabs in `@/cloud`, given the scope's projects.
export interface HomeAsideTab {
  id: string;
  label: string;
  badge?: number;
  link: { href: string; label: string } | null;
  Component: ComponentType<HomeAsideTabProps>;
}
