import type { Locale } from '@/i18n/locales';
import { request } from '@/lib/api/core/client';
import type { HotkeyOverrides } from '@/lib/api/endpoints/settings';
import type { Palette } from '@/utils/colorThemes';
import type { CustomTheme } from '@/utils/customTheme';

// The signed-in user's interface preferences, held per account so they apply on
// every device. timezone is an IANA zone name the app renders stored UTC timestamps
// in; issueOpenMode decides whether a clicked issue opens in the side panel, a dialog,
// or on its own page; startPage is where the app root lands: the home page or a section of the
// project the user was in last; showChatByDefault opens the side panel on the AI chat in a
// project the user has not opened or closed it in yet; lastProjectId is that last project
// (null until the user has opened one).
export type ThemePreference = 'light' | 'dark' | 'system';

// The clock times are written on. 'system' follows the browser's convention.
export type TimeFormat = 'system' | '12h' | '24h';

export type IssueOpenMode = 'panel' | 'dialog' | 'page';

export type StartPage =
  'home' | 'inbox' | 'work-items' | 'cycles' | 'initiatives' | 'documents' | 'notes' | 'dashboard';

export type AgentRunsView = 'full' | 'compact';

export type IssueStatsView = 'compact' | 'timeline';

export type IssueActivityView = 'flat' | 'grouped';

export type DocumentCommentsSort = 'position' | 'created';

export interface AccountPreferences {
  timezone: string;
  timeFormat: TimeFormat;
  // The interface language. Mirrored into the NEXT_LOCALE cookie, which is what the
  // server renders with; also the language of this user's emails and bot messages.
  locale: Locale;
  theme: ThemePreference;
  // The color theme drawn in the light or dark version `theme` picks. 'custom' draws
  // customTheme, which stays stored when another palette is picked.
  palette: Palette;
  customTheme: CustomTheme | null;
  issueOpenMode: IssueOpenMode;
  startPage: StartPage;
  showChatByDefault: boolean;
  // Where a run opens in the side panel: beside the list or in place of it.
  agentRunsView: AgentRunsView;
  // How the status stats section of an issue starts out, and the shape its activity
  // log starts in. Switching either on an issue is not saved — it lasts as long as
  // that issue stays open.
  issueStatsOpen: boolean;
  issueStatsView: IssueStatsView;
  issueActivityView: IssueActivityView;
  // The order of the threads in the comments panel of every page: where their text is in
  // the page, or when they were started, oldest first.
  documentCommentsSort: DocumentCommentsSort;
  // Whether the object pinned above a discussion shows its text. Folding or unfolding it in
  // any discussion sets it for all of them.
  discussionPreviewOpen: boolean;
  // Whether the user is subscribed to the issues they create, are assigned, comment
  // on or are mentioned in, and to the pages and initiatives they comment on, are
  // mentioned in a comment on, or own once someone comments. Off means they only ever
  // subscribe by hand.
  autoWatch: boolean;
  // Whether the user closed the tour of the product, shown once to every account.
  onboardingSeen: boolean;
  // Whether the instance owner closed the request to list the company on itsaplan.dev.
  showcaseSeen: boolean;
  // Whether the user turned off the notice that a comment on a synced issue stays here
  // until they connect their account on the repository host.
  unsentCommentNoticeHidden: boolean;
  // Whether the user turned off the "what's new" screen shown once after each upgrade.
  whatsNewHidden: boolean;
  lastProjectId: number | null;
  // The workspace the user was in last; the pages whose path names no workspace open it.
  lastWorkspaceId: number | null;
  // The keyboard shortcuts this user rebound, as { commandId: combo }. Only the
  // changed ones; the rest come from the instance settings, then the built-in
  // bindings (see lib/hotkeys).
  hotkeys: HotkeyOverrides;
}

export type AccountPreferencesPatch = Partial<AccountPreferences>;

// The session user's own interface preferences, held per account. A read returns
// the defaults when nothing was saved; a write patches only the fields it carries.
export const getAccountPreferences = (locale: Locale) =>
  request<AccountPreferences>('/account/preferences', {
    headers: { 'Accept-Language': locale },
  });

export const updateAccountPreferences = (input: AccountPreferencesPatch, locale: Locale) =>
  request<AccountPreferences>('/account/preferences', {
    method: 'PATCH',
    headers: { 'Accept-Language': locale },
    body: JSON.stringify(input),
  });
