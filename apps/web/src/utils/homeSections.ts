import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';

// The menu under the workspace's Home: its places and the groups of the sidebar they are listed
// in. A place with no `group` is listed at the top, under Home; one whose group the menu does not
// have is not listed. The groups follow in their order, and the favorites go where the group keyed
// `HOME_FAVORITES` is. The places an edition adds (useHomeSections in `@/cloud`) and the groups it
// adds take any position in the core's lists.
export interface HomeMenu {
  sections: HomeSection[];
  groups: HomeGroup[];
}

// The menu an edition lists, and whether it is still loading what decides it: a link straight to
// one of its places waits while `pending` rather than call the place unknown.
export interface HomeSections extends HomeMenu {
  pending: boolean;
}

// A place that belongs to no project, opened at /<workspace>/-/<slug>, with its `badge` (a count,
// hidden at 0). The core's have routes of their own; one an edition adds carries its page in
// `Component`.
export interface HomeSection {
  slug: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  group?: string;
  Component?: ComponentType;
}

export interface HomeGroup {
  key: string;
  label: string;
}

export const HOME_FAVORITES = 'favorites';

interface HomeMenuGroup extends HomeGroup {
  sections: HomeSection[];
}

// The menu as the sidebar shows it: the places at the top, then the groups that have places,
// those before the favorites and those after them.
export function homeMenuParts({ sections, groups }: HomeMenu) {
  const at = groups.findIndex((group) => group.key === HOME_FAVORITES);
  const listed = (list: HomeGroup[]): HomeMenuGroup[] =>
    list.flatMap((group) => {
      const own = sections.filter((section) => section.group === group.key);
      return own.length > 0 ? [{ ...group, sections: own }] : [];
    });
  return {
    top: sections.filter((section) => !section.group),
    beforeFavorites: listed(at < 0 ? [] : groups.slice(0, at)),
    afterFavorites: listed(at < 0 ? groups : groups.slice(at + 1)),
  };
}
