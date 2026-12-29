import { t } from 'elysia';
import { LOCALES } from '@repo/mailer';
import { HotkeyCombosSchema } from '#modules/settings/model';
import { PALETTES, TIME_FORMATS } from './service';

// t.UnionEnum defaults to its first value, which would reset the setting on a patch that
// leaves it out.
const Locale = t.UnionEnum([...LOCALES], { default: undefined });
const TimeFormat = t.UnionEnum([...TIME_FORMATS], { default: undefined });
const Theme = t.Union([t.Literal('light'), t.Literal('dark'), t.Literal('system')]);
const Palette = t.UnionEnum([...PALETTES], { default: undefined });
// Lowercase only: the web app puts the colors in a cookie the server reads as written.
const Hex = t.String({ pattern: '^#[0-9a-f]{6}$' });
const CustomTheme = t.Object({
  accent: Hex,
  background: Hex,
  contrast: t.Integer({ minimum: 0, maximum: 100 }),
});
const IssueOpenMode = t.Union([t.Literal('panel'), t.Literal('dialog'), t.Literal('page')]);
const StartPage = t.Union([
  t.Literal('home'),
  t.Literal('inbox'),
  t.Literal('work-items'),
  t.Literal('cycles'),
  t.Literal('initiatives'),
  t.Literal('documents'),
  t.Literal('notes'),
  t.Literal('dashboard'),
]);
const AgentRunsView = t.Union([t.Literal('full'), t.Literal('compact')]);
const IssueStatsView = t.Union([t.Literal('compact'), t.Literal('timeline')]);
const IssueActivityView = t.Union([t.Literal('flat'), t.Literal('grouped')]);
const DocumentCommentsSort = t.Union([t.Literal('position'), t.Literal('created')]);

export const PreferenceResponse = t.Object({
  timezone: t.String(),
  timeFormat: TimeFormat,
  locale: Locale,
  theme: Theme,
  palette: Palette,
  customTheme: t.Nullable(CustomTheme),
  issueOpenMode: IssueOpenMode,
  startPage: StartPage,
  showChatByDefault: t.Boolean(),
  agentRunsView: AgentRunsView,
  issueStatsOpen: t.Boolean(),
  issueStatsView: IssueStatsView,
  issueActivityView: IssueActivityView,
  documentCommentsSort: DocumentCommentsSort,
  discussionPreviewOpen: t.Boolean(),
  autoWatch: t.Boolean(),
  onboardingSeen: t.Boolean(),
  showcaseSeen: t.Boolean(),
  unsentCommentNoticeHidden: t.Boolean(),
  whatsNewHidden: t.Boolean(),
  lastProjectId: t.Nullable(t.Number()),
  lastWorkspaceId: t.Nullable(t.Number()),
  hotkeys: HotkeyCombosSchema,
});

export const PreferencePatch = t.Object({
  timezone: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
  timeFormat: t.Optional(TimeFormat),
  locale: t.Optional(Locale),
  theme: t.Optional(Theme),
  palette: t.Optional(Palette),
  customTheme: t.Optional(t.Nullable(CustomTheme)),
  issueOpenMode: t.Optional(IssueOpenMode),
  startPage: t.Optional(StartPage),
  showChatByDefault: t.Optional(t.Boolean()),
  agentRunsView: t.Optional(AgentRunsView),
  issueStatsOpen: t.Optional(t.Boolean()),
  issueStatsView: t.Optional(IssueStatsView),
  issueActivityView: t.Optional(IssueActivityView),
  documentCommentsSort: t.Optional(DocumentCommentsSort),
  discussionPreviewOpen: t.Optional(t.Boolean()),
  autoWatch: t.Optional(t.Boolean()),
  onboardingSeen: t.Optional(t.Boolean()),
  showcaseSeen: t.Optional(t.Boolean()),
  unsentCommentNoticeHidden: t.Optional(t.Boolean()),
  whatsNewHidden: t.Optional(t.Boolean()),
  lastProjectId: t.Optional(t.Nullable(t.Number())),
  lastWorkspaceId: t.Optional(t.Nullable(t.Number())),
  hotkeys: t.Optional(HotkeyCombosSchema),
});
