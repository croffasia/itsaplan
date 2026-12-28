import type { ComponentType } from 'react';
import {
  Bot,
  Clock3,
  Columns3,
  FileText,
  GitPullRequest,
  Import,
  Info,
  ListPlus,
  type LucideIcon,
  Shapes,
  SlidersHorizontal,
  Tags,
  Webhook,
  Zap,
} from 'lucide-react';
import type { PermissionAction, PermissionResource } from '@/lib/api/endpoints/roles';

// The project settings sections, each mounted as its own page at
// /:team/:projectKey/settings/:section, except the 'ai-team' group, which is
// mounted at /:team/:projectKey/agents/:section, and the 'work' group, mounted at
// /:team/:projectKey/:section and below it, and listed in the main sidebar's top group after
// the entry named in `after`, the inbox when unset, with its `badge` (a count, hidden at 0).
// The slug is the route param; the tab components live in features/settings/components and
// take { project }. `resource` is the permission resource that gates the section:
// `viewAction` (read unless set) to view it, and the create/edit/delete actions gate the
// controls inside. `group` is the heading the settings sidebar lists it under, named in
// `nav.groups`; the 'ai-team' and 'ai' sections are listed in the main sidebar's AI Team group
// instead. The name and the blurb of a section are messages under `sections.settings`. A
// section the hosted build adds (`useProjectSettingsSections` in `@/cloud`) carries its page in
// `Component`. AI Team sections naming the same `menu` are listed as one entry that opens to
// them, named by the `sections.settings` messages of the menu, with the icon of its first
// section; each keeps its own page. A 'work' section with `subpages` also answers the paths
// below its own and reads them itself.
export type SettingsSection = {
  slug: string;
  icon: LucideIcon;
  resource: PermissionResource;
  viewAction?: PermissionAction;
  group: string;
  menu?: string;
  after?: WorkAnchor;
  subpages?: boolean;
  badge?: number;
  Component?: ComponentType;
  // The slugs the section had before in its group, which a link still opens it by (see
  // formerSectionHref).
  formerly?: { slug: string; query?: Record<string, string> }[];
};

// Where a link to the former slug `slug` of one of `sections` (those of one group) goes: that
// section's address (`href`) with the former slug's `query`, then the rest of the link's query,
// whose keys the former slug's `query` sets win over. Null when no section had that slug.
export function formerSectionHref(
  sections: SettingsSection[],
  slug: string,
  linkQuery: URLSearchParams,
  href: (section: string) => string,
): string | null {
  for (const section of sections) {
    const former = section.formerly?.find((one) => one.slug === slug);
    if (!former) continue;
    const query = new URLSearchParams(former.query);
    linkQuery.forEach((value, key) => {
      if (!query.has(key)) query.append(key, value);
    });
    const search = query.toString();
    return search ? `${href(section.slug)}?${search}` : href(section.slug);
  }
  return null;
}

// The entries of a project's panel a 'work' section can follow, in their group. A section follows
// its entry even while that entry is hidden, so it keeps its place.
export type WorkAnchor =
  | 'inbox'
  | 'dashboards'
  | 'reports'
  | 'work-items'
  | 'initiatives'
  | 'cycles'
  | 'documents'
  | 'notes';

export const workSectionsAfter = (sections: SettingsSection[], anchor: WorkAnchor) =>
  sections.filter((s) => (s.after ?? 'inbox') === anchor);

export const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    slug: 'general',
    icon: Info,
    resource: 'danger_zone',
    group: 'project',
  },
  {
    slug: 'states',
    icon: Columns3,
    resource: 'states',
    group: 'workflow',
  },
  {
    slug: 'issue-types',
    icon: Shapes,
    resource: 'issue_types',
    group: 'workflow',
  },
  {
    slug: 'labels',
    icon: Tags,
    resource: 'labels',
    group: 'workflow',
  },
  {
    slug: 'custom-fields',
    icon: ListPlus,
    resource: 'custom_fields',
    group: 'workflow',
  },
  {
    slug: 'issue-templates',
    icon: FileText,
    resource: 'issue_templates',
    group: 'workflow',
  },
  {
    slug: 'configuration',
    icon: SlidersHorizontal,
    resource: 'workflow_config',
    group: 'workflow',
  },
  {
    slug: 'actions',
    icon: Zap,
    resource: 'actions',
    group: 'automation',
  },
  {
    slug: 'schedules',
    icon: Clock3,
    resource: 'agent_schedules',
    group: 'ai-team',
  },
  {
    slug: 'webhooks',
    icon: Webhook,
    resource: 'webhooks',
    group: 'automation',
  },
  {
    slug: 'git',
    icon: GitPullRequest,
    resource: 'repositories',
    viewAction: 'edit',
    group: 'automation',
  },
  {
    slug: 'import-export',
    icon: Import,
    resource: 'import_export',
    group: 'automation',
  },
];

// The agents section is its own nav route (not a /settings/:section page), but
// reuses the SettingsSection shape for its page header and permission resource. It
// is listed in the main sidebar's AI Team group.
export const AI_AGENTS_SECTION: SettingsSection = {
  slug: 'ai-agents',
  icon: Bot,
  resource: 'ai_agents',
  group: 'ai',
};

// The entries of the main sidebar's AI Team group: a section, or the sections of one `menu`,
// listed where the first of them is.
export type AiTeamEntry =
  { section: SettingsSection } | { menu: string; sections: SettingsSection[] };

export function aiTeamEntries(sections: SettingsSection[]): AiTeamEntry[] {
  const entries: AiTeamEntry[] = [];
  const menus = new Map<string, SettingsSection[]>();
  for (const section of sections) {
    if (!section.menu) {
      entries.push({ section });
      continue;
    }
    const listed = menus.get(section.menu);
    if (listed) {
      listed.push(section);
    } else {
      const grouped = [section];
      menus.set(section.menu, grouped);
      entries.push({ menu: section.menu, sections: grouped });
    }
  }
  return entries;
}

// The groups mounted at a route of their own, which the settings sidebar leaves out.
export const ROUTED_GROUPS = ['ai-team', 'work'];

// The core's AI Team sections; useAiTeamSections adds the hosted build's.
export const AI_TEAM_SECTIONS = SETTINGS_SECTIONS.filter((s) => s.group === 'ai-team');

const BY_SLUG = new Map(SETTINGS_SECTIONS.map((s) => [s.slug, s]));

// The section config for a known slug. Throws on an unknown slug (a routing or
// typo bug); callers pass a literal slug matching a SETTINGS_SECTIONS entry.
export function settingsSection(slug: string): SettingsSection {
  const section = BY_SLUG.get(slug);
  if (!section) throw new Error(`Unknown settings section: ${slug}`);
  return section;
}
