import { useRouter } from 'next/navigation';
import {
  File,
  Braces,
  CirclePlay,
  Globe,
  House,
  Inbox,
  LayoutDashboard,
  Server,
  Shield,
  Copy,
  Navigation2,
  StickyNote,
  Users,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import { useApiDocsVisibilityQuery } from '@/services/apiDocs.service';
import {
  aiAgentsPath,
  aiTeamPath,
  apiDocsPath,
  cyclesPath,
  dashboardsPath,
  documentsPath,
  godPath,
  homePath,
  inboxPath,
  initiativesPath,
  manageTeamsPath,
  mcpServerPath,
  membersPath,
  notesPath,
  projectPath,
  publicSharesPath,
  workSectionPath,
} from '@/utils/paths';
import { accountPath, ACCOUNT_SECTIONS } from '@/utils/accountSections';
import { AI_AGENTS_SECTION, workSectionsAfter, type WorkAnchor } from '@/utils/settingsSections';
import { useAiTeamSections, useWorkSections } from '@/hooks/useSettingsNavGroups';
import { GOD_SECTIONS } from '@/utils/godSections';
import { useGodSectionOn } from '@/hooks/useGodSectionOn';
import { usePermissions } from '@/hooks/usePermissions';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { useSettingsNavGroups } from '@/hooks/useSettingsNavGroups';
import {
  useAccountSectionLabel,
  useGodSectionText,
  useSettingsSectionText,
} from '@/hooks/useSectionLabels';
import type { Command, CommandSection } from '@/utils/commands';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';

// Every place the palette can navigate to, filtered by what the viewer may read.
// The destinations mirror the sidebars one-to-one: the project panel, the project
// settings nav (useSettingsNavGroups, which already applies the permission gate),
// the rail tools, the account pages and god mode. Grouped under one "Sections"
// heading so a search separates them from commands and issues.
export function useNavigationCommands(projectKey: string | null): CommandSection | null {
  const t = useTranslations('nav');
  const sectionText = useSettingsSectionText();
  const godText = useGodSectionText();
  const accountLabel = useAccountSectionLabel();
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const { can } = usePermissions();
  const aiTeamSections = useAiTeamSections();
  const workSections = useWorkSections();
  const features = useProjectFeatures();
  const { data: session } = useSession();
  const { groups } = useSettingsNavGroups(projectKey);
  const isGod = session?.user.role === 'god';
  const godSectionOn = useGodSectionOn();
  const showApiDocs = useApiDocsVisibilityQuery().data?.visible === true;

  const items: Command[] = [];

  function add(id: string, label: string, icon: Command['icon'], href: string, keywords?: string) {
    items.push({ id, label, icon, keywords, run: () => router.push(href) });
  }

  add('nav.home', t('home'), <House />, homePath(ws), 'start workspace');

  if (projectKey) {
    const key = projectKey;
    add('nav.inbox', t('inbox'), <Inbox />, inboxPath(ws, key), 'notifications unread');
    const addWork = (anchor: WorkAnchor) => {
      for (const s of workSectionsAfter(workSections, anchor)) {
        if (can(s.resource, s.viewAction ?? 'read'))
          add(
            `nav.work.${s.slug}`,
            sectionText(s.slug).label,
            <s.icon />,
            workSectionPath(ws, key, s.slug),
          );
      }
    };
    addWork('inbox');
    if (features.dashboards && can('dashboards', 'read'))
      add(
        'nav.dashboards',
        t('dashboards'),
        <LayoutDashboard />,
        dashboardsPath(ws, key),
        'charts',
      );
    addWork('dashboards');
    if (can('work_items', 'read'))
      add('nav.work-items', t('workItems'), <Copy />, projectPath(ws, key), 'board issues kanban');
    addWork('work-items');
    if (features.cycles && can('cycles', 'read'))
      add('nav.cycles', t('cycles'), <CirclePlay />, cyclesPath(ws, key), 'sprints iterations');
    addWork('cycles');
    if (features.initiatives && can('initiatives', 'read'))
      add('nav.initiatives', t('initiatives'), <Navigation2 />, initiativesPath(ws, key), 'epics');
    addWork('initiatives');
    if (features.documents && can('documents', 'read'))
      add(
        'nav.documents',
        t('documents'),
        <File />,
        documentsPath(ws, key),
        'docs pages documentation',
      );
    addWork('documents');
    if (features.notes && can('note_boards', 'read'))
      add('nav.notes', t('notes'), <StickyNote />, notesPath(ws, key), 'boards sticky');
    addWork('notes');
    for (const s of aiTeamSections) {
      if (can(s.resource, 'read'))
        add(
          `nav.ai-team.${s.slug}`,
          sectionText(s.slug).label,
          <s.icon />,
          aiTeamPath(ws, key, s.slug),
          'ai team',
        );
    }
    if (can(AI_AGENTS_SECTION.resource, 'read'))
      add(
        `nav.ai.${AI_AGENTS_SECTION.slug}`,
        sectionText(AI_AGENTS_SECTION.slug).label,
        <AI_AGENTS_SECTION.icon />,
        aiAgentsPath(ws, key),
        'ai team agents',
      );
    if (can('members_manage', 'read'))
      add('nav.members', t('members'), <Users />, membersPath(ws, key), 'team people invite');
    add('nav.public', t('public'), <Globe />, publicSharesPath(ws, key), 'share links revoke');
    // The settings destinations, already permission-filtered by the hook the
    // settings sidebar uses. The group label is a keyword so "workflow" or
    // "automation" finds its sections.
    for (const group of groups) {
      for (const item of group.items) {
        items.push({
          id: `nav.settings.${item.key}`,
          label: item.label,
          icon: <item.icon />,
          keywords: `settings ${group.label}`,
          run: () => router.push(item.href),
        });
      }
    }
    add('nav.mcp', t('mcpServer'), <Server />, mcpServerPath(ws, key), 'model context protocol');
  }

  if (showApiDocs) add('nav.api', t('apiDocs'), <Braces />, apiDocsPath(ws), 'rest openapi');
  add(
    'nav.manage-teams',
    t('manageTeams'),
    <Users />,
    manageTeamsPath(),
    'account rename leave projects delete copy',
  );
  for (const s of ACCOUNT_SECTIONS) {
    add(
      `nav.account.${s.slug}`,
      accountLabel(s.slug),
      <s.icon />,
      accountPath(s.slug),
      `account ${s.keywords ?? ''}`,
    );
  }

  // Instance administration, owner account only. The API enforces the same, so
  // hiding it here is about noise, not access.
  if (isGod && godSectionOn) {
    for (const s of GOD_SECTIONS.filter((section) => godSectionOn(section.slug))) {
      add(
        `nav.god.${s.slug}`,
        t('godModeSection', { section: godText.section(s.slug).label }),
        <Shield />,
        godPath(s.slug),
        'instance admin',
      );
    }
  }

  if (items.length === 0) return null;
  return { id: 'sections', heading: t('sections'), items };
}
