import type { ComponentType } from 'react';

// Days as "YYYY-MM-DD" in the account's time zone.
export interface HomeDates {
  today: string;
  weekEnd: string;
  // The days a running cycle ends in for its open issues to wait for the user.
  cycleEnd: { from: string; to: string };
}

export interface HomeTabProps {
  user: { id: string; email: string; emailVerified: boolean };
  // The projects of the workspace the home page lists, or null for every project.
  projectIds: number[] | null;
  // Each project's part of a link by its id.
  refs: Map<number, string>;
  dates: HomeDates;
}

// One main tab of the home page, a list of what waits for the user. `count` is hidden at 0, and
// the page opens on the first tab that has one. An edition returns its own through useHomeTabs in
// `@/cloud`.
export interface HomeTab {
  id: string;
  label: string;
  count?: number;
  Component: ComponentType<HomeTabProps>;
}

export interface HomeTabs {
  tabs: HomeTab[];
  // While the edition's tabs or counts still load, the page does not pick the tab it opens on.
  pending: boolean;
}
