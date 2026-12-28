import type { ComponentType } from 'react';
import type { AnimatedIcon } from '@/lib/animatedIcon';

export const HOME_SPACE = 'home';
export const PROJECTS_SPACE = 'projects';
export const AI_TEAM_SPACE = 'ai-team';
// The open project's own panel. It has no button on the rail: the project's tile shows it when the
// project is starred, the Projects button stands for it when not.
export const PROJECT_SPACE = 'project';

// A place of the workspace's menu, at /<ws>/-/<slug>. In a group it is listed in the panel of the
// group's space. With no group it is a link of its own on the rail, after the first space.
export interface HomeSection {
  slug: string;
  label: string;
  icon: AnimatedIcon;
  badge?: number;
  group?: string;
  // The page of a place without a route of its own.
  Component?: ComponentType;
}

// A group of a space's panel: its places under the label, or what its Component draws instead.
export interface HomeGroup {
  key: string;
  space: string;
  label?: string;
  Component?: ComponentType;
}

// A button on the rail that shows the panel of its space. With `href` it also opens that page.
// `live` marks a space where something works now, such as an agent run. `title` heads the panel
// where it says more than the button's label, with `subtitle` under it.
export interface HomeSpace {
  key: string;
  label: string;
  title?: string;
  subtitle?: string;
  icon: AnimatedIcon;
  href?: string;
  live?: boolean;
}

export interface HomeMenu {
  spaces: HomeSpace[];
  groups: HomeGroup[];
  sections: HomeSection[];
}

// `pending` while the edition still loads what decides its places.
export interface HomeSections extends HomeMenu {
  pending: boolean;
}

export type HomeRailItem = { space: HomeSpace } | { section: HomeSection };

// The rail from the top: the first space, the places with no group, then the other spaces.
export function homeRail(menu: HomeMenu): HomeRailItem[] {
  const links = menu.sections.filter((one) => !one.group).map((section) => ({ section }));
  const [first, ...rest] = menu.spaces.map((space) => ({ space }));
  return first ? [first, ...links, ...rest] : links;
}

export type HomePanelGroup = HomeGroup & { sections: HomeSection[] };

// The groups of a space's panel in their order, each with its places. A group with no places and
// nothing to draw is left out.
export function spaceGroups(menu: HomeMenu, space: string): HomePanelGroup[] {
  return menu.groups
    .filter((group) => group.space === space)
    .map((group) => ({
      ...group,
      sections: menu.sections.filter((one) => one.group === group.key),
    }))
    .filter((group) => group.Component || group.sections.length > 0);
}

// The space of a page under Home: that of its place's group, none for a place of its own on the
// rail, else Home.
export function sectionSpace(menu: HomeMenu, slug: string | null): string | null {
  const place = menu.sections.find((one) => one.slug === slug);
  if (!place) return HOME_SPACE;
  if (!place.group) return null;
  return menu.groups.find((one) => one.key === place.group)?.space ?? HOME_SPACE;
}
