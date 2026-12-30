import { assertGodSectionOn } from '#shared/god-sections';

// The god mode sections and blocks each route serves, by the path's segment after /god/. A route
// left out belongs to no section and stays open. The names match the sections the web lists, the
// blocks of its General page and 'updates', the check for a newer release in the sidebar.
const ROUTE_SECTIONS: Record<string, string[]> = {
  users: ['users'],
  teams: ['teams'],
  projects: ['projects'],
  roles: ['roles'],
  'auth-settings': ['authentication', 'general.workspaces', 'general.invites'],
  'join-targets': ['authentication'],
  'project-defaults': ['general.project-defaults'],
  'sharing-settings': ['general.sharing'],
  'agent-settings': ['general.agents'],
  'api-docs-settings': ['general.api-docs'],
  'api-key-settings': ['general.api-keys'],
  'embed-sites': ['general.embed-sites'],
  'job-settings': ['jobs'],
  'storage-settings': ['storage'],
  'email-templates': ['email-templates'],
  'hotkey-settings': ['hotkeys'],
  'telegram-settings': ['telegram'],
  'slack-settings': ['slack'],
  'discord-settings': ['discord'],
  'email-settings': ['email'],
  'onlyoffice-settings': ['onlyoffice'],
  'google-settings': ['auth-provider'],
  'oidc-settings': ['auth-provider'],
  scim: ['scim'],
  updates: ['updates'],
  problems: ['problems'],
};

export function assertRouteSectionOn(path: string): void {
  const sections = ROUTE_SECTIONS[path.split('/')[2] ?? ''];
  if (sections) assertGodSectionOn(...sections);
}

// The auth settings hold the fields of the Authentication section and of two blocks of General;
// a change to a field needs the part that edits it.
export function assertAuthFieldsOn(body: Record<string, unknown>): void {
  for (const [field, value] of Object.entries(body)) {
    if (value === undefined) continue;
    if (field === 'personalWorkspaces') assertGodSectionOn('general.workspaces');
    else if (field === 'inviteSearch') assertGodSectionOn('general.invites');
    else assertGodSectionOn('authentication');
  }
}
