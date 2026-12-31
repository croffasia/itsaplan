import type { ComponentType } from 'react';
import {
  Building2,
  Box,
  FileType,
  Hash,
  HardDrive,
  Keyboard,
  KeyRound,
  Mail,
  Mails,
  MessagesSquare,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
  TriangleAlert,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { godSections } from '@/cloud';

// The god mode sections, in sidebar order. God mode is instance administration,
// open only to the owner account; the sections mirror the project settings pattern
// (one slug per page under /god/<slug>), so adding one is an entry here plus a page.
// `group` is the sidebar heading a section sits under; the groups come in the order
// their first section has in the list.
// A section with `integration: true` is not listed under its group directly: it sits
// inside the "Integrations" item at the end of the group. The name and the blurb of
// a section are messages under `sections.god`, the name of a group under
// `sections.godGroups`. The hosted build gets the list through `godSections` in `@/cloud`
// and may add, replace or drop sections; one it adds carries its page in `Component`,
// opened at /god/<slug>, may open a group of its own, and its messages come with the
// hosted build's. The hosted build names the sections, and the blocks of General, that the
// instance turns off (useGodSectionsOff): they are left out of the sidebar and their pages answer 404.

export interface GodSection {
  slug: string;
  group: string;
  icon: LucideIcon;
  integration?: true;
  Component?: ComponentType;
}

export const GOD_SECTIONS: GodSection[] = godSections([
  {
    slug: 'users',
    group: 'management',
    icon: Users,
  },
  {
    slug: 'teams',
    group: 'management',
    icon: Building2,
  },
  {
    slug: 'projects',
    group: 'management',
    icon: Box,
  },
  {
    slug: 'roles',
    group: 'management',
    icon: ShieldCheck,
  },
  {
    slug: 'problems',
    group: 'instance',
    icon: TriangleAlert,
  },
  {
    slug: 'general',
    group: 'instance',
    icon: SlidersHorizontal,
  },
  {
    slug: 'authentication',
    group: 'instance',
    icon: KeyRound,
  },
  {
    slug: 'jobs',
    group: 'instance',
    icon: Timer,
  },
  {
    slug: 'storage',
    group: 'instance',
    icon: HardDrive,
  },
  {
    slug: 'email-templates',
    group: 'instance',
    icon: Mails,
  },
  {
    slug: 'hotkeys',
    group: 'instance',
    icon: Keyboard,
  },
  {
    slug: 'telegram',
    group: 'instance',
    icon: Send,
    integration: true,
  },
  {
    slug: 'slack',
    group: 'instance',
    icon: Hash,
    integration: true,
  },
  {
    slug: 'discord',
    group: 'instance',
    icon: MessagesSquare,
    integration: true,
  },
  {
    slug: 'email',
    group: 'instance',
    icon: Mail,
    integration: true,
  },
  {
    slug: 'onlyoffice',
    group: 'instance',
    icon: FileType,
    integration: true,
  },
  {
    slug: 'auth-provider',
    group: 'instance',
    icon: KeyRound,
    integration: true,
  },
  {
    slug: 'scim',
    group: 'instance',
    icon: UsersRound,
    integration: true,
  },
]);
