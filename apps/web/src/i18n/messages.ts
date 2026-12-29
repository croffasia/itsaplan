import account from '../../messages/en/account.json';
import agentAnalytics from '../../messages/en/agentAnalytics.json';
import aiChat from '../../messages/en/aiChat.json';
import apiKeys from '../../messages/en/apiKeys.json';
import approvals from '../../messages/en/approvals.json';
import auth from '../../messages/en/auth.json';
import common from '../../messages/en/common.json';
import cycles from '../../messages/en/cycles.json';
import dashboards from '../../messages/en/dashboards.json';
import discussions from '../../messages/en/discussions.json';
import display from '../../messages/en/display.json';
import documents from '../../messages/en/documents.json';
import filters from '../../messages/en/filters.json';
import god from '../../messages/en/god.json';
import home from '../../messages/en/home.json';
import inbox from '../../messages/en/inbox.json';
import initiatives from '../../messages/en/initiatives.json';
import invite from '../../messages/en/invite.json';
import issue from '../../messages/en/issue.json';
import issueLinks from '../../messages/en/issueLinks.json';
import mcp from '../../messages/en/mcp.json';
import members from '../../messages/en/members.json';
import meta from '../../messages/en/meta.json';
import nav from '../../messages/en/nav.json';
import newProject from '../../messages/en/newProject.json';
import notes from '../../messages/en/notes.json';
import onboarding from '../../messages/en/onboarding.json';
import palette from '../../messages/en/palette.json';
import permissions from '../../messages/en/permissions.json';
import projects from '../../messages/en/projects.json';
import responsibilities from '../../messages/en/responsibilities.json';
import sections from '../../messages/en/sections.json';
import settings from '../../messages/en/settings.json';
import shell from '../../messages/en/shell.json';
import teams from '../../messages/en/teams.json';
import updates from '../../messages/en/updates.json';
import views from '../../messages/en/views.json';
import whatsNew from '../../messages/en/whatsNew.json';
import workItems from '../../messages/en/workItems.json';
import { cloudMessages, loadCloudMessages } from '@/cloud';
import { DEFAULT_LOCALE, type Locale } from './locales';

// English is static: it is the fallback for every other language and the shape the
// `t('…')` keys are typed against. The hosted build's English is merged in, so its keys
// are typed too.
const coreMessages = {
  meta,
  auth,
  common,
  nav,
  palette,
  views,
  shell,
  sections,
  issueLinks,
  issue,
  display,
  documents,
  filters,
  workItems,
  apiKeys,
  approvals,
  invite,
  mcp,
  projects,
  responsibilities,
  aiChat,
  inbox,
  discussions,
  permissions,
  members,
  cycles,
  dashboards,
  initiatives,
  notes,
  account,
  settings,
  god,
  newProject,
  teams,
  agentAnalytics,
  updates,
  whatsNew,
  onboarding,
  home,
};

const NAMESPACES = Object.keys(coreMessages) as (keyof typeof coreMessages)[];

const defaultMessages = mergeMessages(coreMessages, cloudMessages) as typeof coreMessages &
  typeof cloudMessages;

export type Messages = typeof defaultMessages;

export async function loadMessages(locale: Locale): Promise<Messages> {
  if (locale === DEFAULT_LOCALE) return defaultMessages;

  const [translated, cloud] = await Promise.all([
    Promise.all(
      NAMESPACES.map(async (ns) => [
        ns,
        (await import(`../../messages/${locale}/${ns}.json`)).default,
      ]),
    ),
    loadCloudMessages(locale),
  ]);

  // A key still untranslated renders its English text instead of the raw key path.
  return mergeMessages(
    defaultMessages,
    mergeMessages(Object.fromEntries(translated), cloud),
  ) as Messages;
}

export type MessageTree = { [key: string]: string | MessageTree };

function mergeMessages(base: MessageTree, override: MessageTree): MessageTree {
  const result: MessageTree = { ...base };
  for (const [key, value] of Object.entries(override)) {
    const current = result[key];
    result[key] =
      typeof value === 'object' && typeof current === 'object'
        ? mergeMessages(current, value)
        : value;
  }
  return result;
}
