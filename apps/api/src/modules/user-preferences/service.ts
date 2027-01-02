import { db, userPreference } from '@repo/db';
import { DEFAULT_LOCALE, type Locale } from '@repo/mailer';
import { eq, sql } from 'drizzle-orm';
import { HttpError } from '#shared/lib';

// A user's own interface preferences, held per account so the same choices apply on
// every device. One row per user; absent means nothing was changed yet and the
// request's browser-localized defaults apply, so a read never fails. Timestamps stay
// UTC everywhere in the API — `timezone` and `timeFormat` tell the web app how to render them,
// and a team its owner creates starts in `timezone`.

// The zone a user reads timestamps in until they choose one.
export const DEFAULT_TIMEZONE = 'UTC';

export const TIME_FORMATS = ['system', '12h', '24h'] as const;
export const THEMES = ['light', 'dark', 'system'] as const;
export const PALETTES = [
  'default',
  'github',
  'nord',
  'catppuccin',
  'one',
  'tomorrow',
  'nightfox',
  'dracula',
  'tokyo-night',
  'gruvbox',
  'rose-pine',
  'everforest',
  'custom',
] as const;
export const ISSUE_OPEN_MODES = ['panel', 'dialog', 'page'] as const;
export const START_PAGES = [
  'home',
  'inbox',
  'work-items',
  'cycles',
  'initiatives',
  'documents',
  'notes',
  'dashboard',
] as const;
export const AGENT_RUNS_VIEWS = ['full', 'compact'] as const;
export const ISSUE_STATS_VIEWS = ['compact', 'timeline'] as const;
export const ISSUE_ACTIVITY_VIEWS = ['flat', 'grouped'] as const;
export const DOCUMENT_COMMENTS_SORTS = ['position', 'created'] as const;

export type TimeFormat = (typeof TIME_FORMATS)[number];
export type Theme = (typeof THEMES)[number];
export type Palette = (typeof PALETTES)[number];
export interface CustomTheme {
  accent: string;
  background: string;
  // 0–100: how far text and borders stand out from the background.
  contrast: number;
}
export type IssueOpenMode = (typeof ISSUE_OPEN_MODES)[number];
export type StartPage = (typeof START_PAGES)[number];
export type AgentRunsView = (typeof AGENT_RUNS_VIEWS)[number];
export type IssueStatsView = (typeof ISSUE_STATS_VIEWS)[number];
export type IssueActivityView = (typeof ISSUE_ACTIVITY_VIEWS)[number];
export type DocumentCommentsSort = (typeof DOCUMENT_COMMENTS_SORTS)[number];

export interface UserPreferenceDto {
  timezone: string;
  // The clock the web app writes times on. 'system' follows the browser's convention.
  timeFormat: TimeFormat;
  // The interface language, also used for this user's emails and bot messages.
  locale: Locale;
  theme: Theme;
  // The color theme drawn in the light or dark mode `theme` picks. 'custom' draws
  // customTheme instead, and its background decides light or dark.
  palette: Palette;
  // Kept when the user switches to another palette, so switching back restores it.
  customTheme: CustomTheme | null;
  issueOpenMode: IssueOpenMode;
  startPage: StartPage;
  // Opens the side panel on the AI chat in a project the user has not opened or closed
  // it in yet.
  showChatByDefault: boolean;
  // Where a run opens in the side panel: beside the list or in place of it.
  agentRunsView: AgentRunsView;
  // How the status stats section of an issue starts out, and the shape the activity
  // log below it starts in. Switching either on an issue is not stored.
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
  // on or are mentioned in. Off means they only ever subscribe by hand.
  autoWatch: boolean;
  // Whether the user closed the tour of the product the web app shows once.
  onboardingSeen: boolean;
  // Whether the instance owner closed the request to list the company on itsaplan.dev.
  showcaseSeen: boolean;
  // Whether the user turned off the notice that a comment on a synced issue stays here
  // until they connect their account on the repository host.
  unsentCommentNoticeHidden: boolean;
  // Whether the user turned off the "what's new" screen shown once after each upgrade.
  whatsNewHidden: boolean;
  // The project the user was in last, or null before they opened one. The app root
  // reopens it; a deleted project clears it through the FK.
  lastProjectId: number | null;
  // The workspace the user was in last, or null before they opened one. The web app opens
  // it where a path names no workspace; a deleted workspace clears it through the FK.
  lastWorkspaceId: number | null;
  // The keyboard shortcuts this user rebound, as { commandId: combo }. Only the
  // changed ones are stored; the rest come from the instance settings and then the
  // web app's built-in bindings.
  hotkeys: Record<string, string>;
}

export type UserPreferencePatch = Partial<UserPreferenceDto>;

export function defaults(locale: Locale = DEFAULT_LOCALE): UserPreferenceDto {
  return {
    timezone: DEFAULT_TIMEZONE,
    timeFormat: 'system',
    locale,
    theme: 'system',
    palette: 'default',
    customTheme: null,
    issueOpenMode: 'panel',
    startPage: 'home',
    showChatByDefault: false,
    agentRunsView: 'full',
    issueStatsOpen: true,
    issueStatsView: 'compact',
    issueActivityView: 'flat',
    documentCommentsSort: 'position',
    discussionPreviewOpen: true,
    autoWatch: true,
    onboardingSeen: false,
    showcaseSeen: false,
    unsentCommentNoticeHidden: false,
    whatsNewHidden: false,
    lastProjectId: null,
    lastWorkspaceId: null,
    hotkeys: {},
  };
}

// Whether a string is an IANA zone this runtime knows ('Europe/Berlin', 'UTC').
// Intl throws a RangeError for anything it cannot resolve.
export function isValidTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function toDto(row: {
  timezone: string;
  timeFormat: string;
  locale: string;
  theme: string;
  palette: string;
  customTheme: CustomTheme | null;
  issueOpenMode: string;
  startPage: string;
  showChatByDefault: boolean;
  agentRunsView: string;
  issueStatsOpen: boolean;
  issueStatsView: string;
  issueActivityView: string;
  documentCommentsSort: string;
  discussionPreviewOpen: boolean;
  autoWatch: boolean;
  onboardingSeen: boolean;
  showcaseSeen: boolean;
  unsentCommentNoticeHidden: boolean;
  whatsNewHidden: boolean;
  lastProjectId: number | null;
  lastWorkspaceId: number | null;
  hotkeys: Record<string, string> | null;
}): UserPreferenceDto {
  return {
    timezone: row.timezone,
    timeFormat: row.timeFormat as TimeFormat,
    locale: row.locale as Locale,
    theme: row.theme as Theme,
    palette: row.palette as Palette,
    customTheme: row.customTheme,
    issueOpenMode: row.issueOpenMode as IssueOpenMode,
    startPage: row.startPage as StartPage,
    showChatByDefault: row.showChatByDefault,
    agentRunsView: row.agentRunsView as AgentRunsView,
    issueStatsOpen: row.issueStatsOpen,
    issueStatsView: row.issueStatsView as IssueStatsView,
    issueActivityView: row.issueActivityView as IssueActivityView,
    documentCommentsSort: row.documentCommentsSort as DocumentCommentsSort,
    discussionPreviewOpen: row.discussionPreviewOpen,
    autoWatch: row.autoWatch,
    onboardingSeen: row.onboardingSeen,
    showcaseSeen: row.showcaseSeen,
    unsentCommentNoticeHidden: row.unsentCommentNoticeHidden,
    whatsNewHidden: row.whatsNewHidden,
    lastProjectId: row.lastProjectId,
    lastWorkspaceId: row.lastWorkspaceId,
    hotkeys: row.hotkeys ?? {},
  };
}

const preferenceColumns = {
  timezone: userPreference.timezone,
  timeFormat: userPreference.timeFormat,
  locale: userPreference.locale,
  theme: userPreference.theme,
  palette: userPreference.palette,
  customTheme: userPreference.customTheme,
  issueOpenMode: userPreference.issueOpenMode,
  startPage: userPreference.startPage,
  showChatByDefault: userPreference.showChatByDefault,
  agentRunsView: userPreference.agentRunsView,
  issueStatsOpen: userPreference.issueStatsOpen,
  issueStatsView: userPreference.issueStatsView,
  issueActivityView: userPreference.issueActivityView,
  documentCommentsSort: userPreference.documentCommentsSort,
  discussionPreviewOpen: userPreference.discussionPreviewOpen,
  autoWatch: userPreference.autoWatch,
  onboardingSeen: userPreference.onboardingSeen,
  showcaseSeen: userPreference.showcaseSeen,
  unsentCommentNoticeHidden: userPreference.unsentCommentNoticeHidden,
  whatsNewHidden: userPreference.whatsNewHidden,
  lastProjectId: userPreference.lastProjectId,
  lastWorkspaceId: userPreference.lastWorkspaceId,
  hotkeys: userPreference.hotkeys,
};

// A user's preferences, or the defaults when they have no row yet.
export async function getPreferences(
  userId: string,
  defaultLocale: Locale = DEFAULT_LOCALE,
): Promise<UserPreferenceDto> {
  const rows = await db
    .select(preferenceColumns)
    .from(userPreference)
    .where(eq(userPreference.userId, userId));
  return rows[0] ? toDto(rows[0]) : defaults(defaultLocale);
}

// Applies a partial update and returns the full result. Fields left out keep their
// stored value, or take the default when there is no row yet.
export async function updatePreferences(
  userId: string,
  patch: UserPreferencePatch,
  defaultLocale: Locale = DEFAULT_LOCALE,
): Promise<UserPreferenceDto> {
  return db.transaction(async (tx) => {
    // The row is read under a lock so a patch made at the same moment from another tab or
    // device is merged, not overwritten with the values read before it.
    await tx
      .insert(userPreference)
      .values({ userId, ...defaults(defaultLocale) })
      .onConflictDoNothing();
    const [row] = await tx
      .select(preferenceColumns)
      .from(userPreference)
      .where(eq(userPreference.userId, userId))
      .for('update');
    const next = { ...toDto(row), ...patch };
    if (next.palette === 'custom' && !next.customTheme) {
      throw new HttpError(400, 'A custom palette needs its colors');
    }
    await tx
      .update(userPreference)
      .set({ ...next, updatedAt: sql`now()` })
      .where(eq(userPreference.userId, userId));
    return next;
  });
}
