import {
  db,
  notificationDelivery,
  issue,
  issueActivity,
  documentComment,
  project,
  projectDocument,
  team,
  user,
  workspace,
  deliveryEmailConfig,
  getDeliveryConfig,
  getWebPushConfig,
  slackAppForWorkspace,
  discordAppForWorkspace,
  telegramSender,
  type DeliveryPayload,
} from '@repo/db';
import { and, eq, inArray, isNull, type SQL } from 'drizzle-orm';
import { composeEmail, isAccountDeactivated, savedLocales } from '@repo/auth';
import {
  DEFAULT_LOCALE,
  emailPhrase,
  emailWords,
  type CoreEmailKey,
  type Locale,
} from '@repo/mailer';
import { getPreferencesForUsers } from '#modules/notification-preferences/service';
import { getTelegramChatIds } from '#modules/telegram/service';
import { getSlackUserIds } from '#modules/slack/service';
import { getDiscordUserIds } from '#modules/discord/service';
import { getPushSubscriptionIds } from '#modules/push/service';
import {
  commentUrl,
  documentUrl,
  issueUrl,
  projectUrl,
  webTeamPath,
  webUrl,
} from '#modules/teams/ref';
import { readableProjectIds } from '#shared/access';
import {
  discordPayload,
  messageOf,
  pushPayload,
  quoteOf,
  slackPayload,
  telegramPayload,
} from './messages';
import type { RequestNotice } from './requests';
import type { EventType, NewNotificationRow } from './service';

// Outbound notification delivery: turns the inbox notification rows produced by an
// issue or document event, and what happens to a request (./requests), into
// notification_delivery outbox rows. Delivery is per member and per their own preferences:
// for each recipient, the member's notification-preferences decide whether it goes by email
// (to their account address), Telegram (to the account they linked with the bot that serves
// the project), Slack (to the account they connected in the Slack workspace of the app that
// serves the project), Discord (to the Discord account they connected) and/or Web Push
// (one row for each browser they subscribed). The email provider, the Telegram bot, the Slack
// app and the Discord application are the workspace's own or the instance's, and a team can
// still have an email provider and a Telegram bot of its own; push is on for the whole
// instance while its VAPID keys are set. The message text is composed at enqueue time
// (./messages) and stored on the row; the worker drains the outbox and the sender reads the credentials
// at send time.
//
// This is best-effort: enqueue never throws into the caller (a failure here must not
// break creating a comment or updating an issue), so callers wrap it in try/catch.

interface OutboxRow {
  projectId: number;
  channel: 'email' | 'telegram' | 'slack' | 'discord' | 'push';
  recipient: string;
  payload: DeliveryPayload;
}

// The rows outbound delivery is given: inserted already, so the push tag can name them.
type InsertedNotification = NewNotificationRow & { id: number };

// The issue reference shown in messages, e.g. "IAP-42".
function issueRef(projectKey: string, seq: number): string {
  return `${projectKey}-${seq}`;
}

interface StateChange {
  from: string;
  to: string;
}

async function readStateChange(activityId: number): Promise<StateChange | null> {
  const [row] = await db
    .select({ payload: issueActivity.payload })
    .from(issueActivity)
    .where(eq(issueActivity.id, activityId));
  const from = row?.payload.from?.value;
  const to = row?.payload.to?.value;
  if (!from || !to) return null;
  return { from, to };
}

const ISSUE_TEMPLATE: Record<EventType, CoreEmailKey> = {
  assigned: 'assigned',
  mentioned: 'mentioned',
  commented: 'commented',
  state_changed: 'stateChanged',
  reacted: 'reacted',
};

// The due date as the reader's language writes it, with the year when it is not this one.
function dueIn(locale: Locale, dueDate: string | null): string {
  if (!dueDate) return '';
  const isThisYear = dueDate.startsWith(`${new Date().getUTCFullYear()}-`);
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: isThisYear ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(new Date(dueDate));
  return emailPhrase('due', locale, { date });
}

// What one recipient is told: the email template that says it, its variables, and where it opens.
interface Notice {
  template: string;
  vars: (locale: Locale) => Record<string, string>;
  url: string;
}

// What one event says, by its type, about the issue or the document its rows point at. Null when
// that is gone.
async function composeNotices(
  notifications: InsertedNotification[],
  projectRow: DeliveryProject,
  actorName: string | null,
  commentId: number | null,
): Promise<((type: EventType) => Notice) | null> {
  const first = notifications[0];
  const teamPath = webTeamPath({
    id: projectRow.teamId,
    slug: projectRow.teamSlug,
    workspaceSlug: projectRow.workspaceSlug,
  });
  const actorIn = (locale: Locale) => actorName ?? emailWords(locale).someone;
  if (first.documentId != null) {
    const documentId = first.documentId;
    const [documentRow] = await db
      .select({ title: projectDocument.title })
      .from(projectDocument)
      .where(eq(projectDocument.id, documentId));
    if (!documentRow) return null;
    const title = documentRow.title.trim();
    const documentCommentId = first.documentCommentId;
    const [commentRow] =
      documentCommentId != null
        ? await db
            .select({ body: documentComment.body })
            .from(documentComment)
            .where(eq(documentComment.id, documentCommentId))
        : [];
    const comment = quoteOf(commentRow?.body);
    const pageUrl = documentUrl(teamPath, projectRow.key, documentId);
    const notice: Notice = {
      template: documentCommentId != null ? 'documentCommentMentioned' : 'documentMentioned',
      vars: (locale) => ({
        actor: actorIn(locale),
        document: title || emailWords(locale).untitled,
        project: projectRow.name,
        comment,
      }),
      url: documentCommentId != null ? `${pageUrl}?comment=${documentCommentId}` : pageUrl,
    };
    return () => notice;
  }
  if (first.issueId == null) return null;
  const [issueRow] = await db
    .select({
      seq: issue.sequenceNumber,
      title: issue.title,
      dueDate: issue.dueDate,
      projectId: issue.projectId,
    })
    .from(issue)
    .where(and(eq(issue.id, first.issueId), isNull(issue.deletedAt)));
  if (!issueRow || issueRow.projectId !== first.projectId) return null;
  // One issue event, so every 'state_changed' row points at the same activity row.
  const statusActivityId =
    notifications.find((n) => n.type === 'state_changed')?.sourceActivityId ?? null;
  const stateChange = statusActivityId != null ? await readStateChange(statusActivityId) : null;
  // The comment the event is about: the new one, the one that mentions, or the one reacted to.
  const [commentRow] =
    commentId != null
      ? await db
          .select({ body: issueActivity.body })
          .from(issueActivity)
          .where(and(eq(issueActivity.id, commentId), isNull(issueActivity.deletedAt)))
      : [];
  if (commentId != null && !commentRow) return null;
  const comment = quoteOf(commentRow?.body);
  const vars = (locale: Locale) => ({
    actor: actorIn(locale),
    ref: issueRef(projectRow.key, issueRow.seq),
    title: issueRow.title,
    project: projectRow.name,
    due: dueIn(locale, issueRow.dueDate),
    from: stateChange?.from ?? '-',
    to: stateChange?.to ?? '-',
    // A reaction is one event with one row.
    emoji: first.reactionEmoji ?? '',
    comment,
  });
  const url =
    commentId != null
      ? commentUrl(teamPath, projectRow.key, issueRow.seq, commentId)
      : issueUrl(teamPath, projectRow.key, issueRow.seq);
  return (type) => ({
    template: type === 'mentioned' && commentId != null ? 'commentMentioned' : ISSUE_TEMPLATE[type],
    vars,
    url,
  });
}

type DeliveryProject = NonNullable<Awaited<ReturnType<typeof deliveryProject>>>;

async function deliveryProject(which: SQL) {
  const [row] = await db
    .select({
      id: project.id,
      key: project.key,
      name: project.name,
      teamId: project.teamId,
      teamName: team.name,
      teamSlug: team.slug,
      workspaceId: team.workspaceId,
      workspaceSlug: workspace.slug,
    })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .innerJoin(workspace, eq(workspace.id, team.workspaceId))
    .where(which)
    .orderBy(project.id)
    .limit(1);
  return row;
}

// A member can be mentioned in an issue their role does not let them read, or assigned to it. The
// Inbox hides such a notification.
async function issueReaders(
  projectId: number,
  notifications: InsertedNotification[],
): Promise<InsertedNotification[]> {
  const kept = await Promise.all(
    notifications.map(async ({ userId, type }) => {
      if (type !== 'mentioned' && type !== 'assigned') return true;
      const access = { projectIds: [projectId] };
      return (await readableProjectIds(userId, [['work_items', 'read']], access)).length > 0;
    }),
  );
  return notifications.filter((_, index) => kept[index]);
}

// Enqueues outbound delivery rows for the inbox notifications just created for one
// event. All rows in `notifications` share the same issue or document and actor (every
// call site operates on one of them).
export async function enqueueOutbound(
  inserted: InsertedNotification[],
  actorName: string | null,
  commentId: number | null,
): Promise<void> {
  if (inserted.length === 0) return;
  const projectId = inserted[0].projectId;
  // A page of a team or of the workspace and an initiative are told in the app alone: delivery
  // reads its channels and preferences through a project.
  if (projectId === null) return;
  // The channels carry a page's mentions only: its new comments and reactions are read in the app.
  if (inserted[0].documentId != null && inserted[0].type !== 'mentioned') return;
  const notifications =
    inserted[0].issueId != null ? await issueReaders(projectId, inserted) : inserted;
  if (notifications.length === 0) return;

  const projectRow = await deliveryProject(eq(project.id, projectId));
  if (!projectRow) return;
  await deliver(
    projectRow,
    projectId,
    // The in-page desktop notification of an inbox item has the same tag.
    notifications.map(({ id, userId, type }) => ({ userId, type, tag: `inbox-${id}` })),
    () => composeNotices(notifications, projectRow, actorName, commentId),
  );
}

// Enqueues outbound delivery rows for what happened to a request. One of no project goes out by
// the channels of its team, which every project of the team has, and by the reader's defaults.
export async function enqueueRequest(
  { event, template, userId, of, vars, url, tag }: RequestNotice,
  actorName: string | null,
): Promise<void> {
  const isOfProject = 'projectId' in of;
  const projectRow = await deliveryProject(
    isOfProject ? eq(project.id, of.projectId) : eq(project.teamId, of.teamId),
  );
  if (!projectRow) return;
  const { teamId, teamSlug, workspaceSlug, key, name, teamName } = projectRow;
  const notice: Notice = {
    template,
    vars: (locale) => ({
      actor: actorName ?? emailWords(locale).someone,
      project: isOfProject ? name : teamName,
      ...vars(locale),
    }),
    url: url({
      workspace: webUrl(`/${workspaceSlug}`),
      project: projectUrl(webTeamPath({ id: teamId, slug: teamSlug, workspaceSlug }), key),
    }),
  };
  await deliver(
    projectRow,
    isOfProject ? of.projectId : null,
    [{ userId, type: event, tag }],
    async () => () => notice,
  );
}

async function emailPayload(
  { template, vars, url }: Notice,
  locale: Locale,
): Promise<DeliveryPayload> {
  return { ...(await composeEmail(template, locale, vars(locale), url)), url };
}

// Enqueues one event for its recipients, by the channels of the project they turned on for it in
// the preferences of `preferencesOf`, their defaults when it is null. No-op when no channel is
// enabled or nobody wants the event.
async function deliver<Type extends string>(
  projectRow: DeliveryProject,
  preferencesOf: number | null,
  recipients: { userId: string; type: Type; tag: string }[],
  compose: () => Promise<((type: Type) => Notice) | null>,
): Promise<void> {
  const projectId = projectRow.id;
  const config = await getDeliveryConfig(projectRow.teamId);
  const emailEnabled = (await deliveryEmailConfig(config)) !== null;
  const telegramBot = await telegramSender(config);
  // The app of the workspace, or the instance's; null while Slack is off for the workspace.
  const slackApp = await slackAppForWorkspace(projectRow.workspaceId);
  // The same for Discord: the workspace's application, or the instance's.
  const discordOn = (await discordAppForWorkspace(projectRow.workspaceId)) !== null;
  // The instance's VAPID keys; null while push is off.
  const vapid = getWebPushConfig();
  if (!emailEnabled && !telegramBot && !slackApp && !discordOn && !vapid) return;

  const noticeOf = await compose();
  if (!noticeOf) return;

  const userIds = [...new Set(recipients.map((one) => one.userId))];
  const [
    users,
    prefsByUser,
    chatIdByUser,
    slackIdByUser,
    discordIdByUser,
    localeByUser,
    pushByUser,
  ] = await Promise.all([
    db
      .select({ id: user.id, email: user.email, active: user.active })
      .from(user)
      .where(inArray(user.id, userIds)),
    getPreferencesForUsers(preferencesOf, userIds),
    telegramBot
      ? getTelegramChatIds(userIds, telegramBot.bot)
      : Promise.resolve(new Map<string, string>()),
    slackApp
      ? getSlackUserIds(userIds, slackApp.slackTeamId)
      : Promise.resolve(new Map<string, string>()),
    discordOn ? getDiscordUserIds(userIds) : Promise.resolve(new Map<string, string>()),
    savedLocales(userIds),
    vapid
      ? getPushSubscriptionIds(userIds, vapid.publicKey)
      : Promise.resolve(new Map<string, number[]>()),
  ]);
  // A deactivated account keeps its projects, but nothing from them reaches it.
  const emailById = new Map(
    users.filter((u) => !isAccountDeactivated(u)).map((u) => [u.id, u.email]),
  );

  // Everyone told the same thing in one language gets the same email, composed once.
  const emails = new Map<string, Promise<DeliveryPayload>>();
  const emailFor = (type: Type, locale: Locale) => {
    const key = `${type}:${locale}`;
    const email = emails.get(key) ?? emailPayload(noticeOf(type), locale);
    emails.set(key, email);
    return email;
  };

  const out: OutboxRow[] = [];
  for (const { userId, type, tag } of recipients) {
    const prefs = prefsByUser.get(userId);
    const email = emailById.get(userId);
    if (!prefs || !email) continue; // not opted in, or deactivated
    const locale = localeByUser.get(userId) ?? DEFAULT_LOCALE;
    const { template, vars, url } = noticeOf(type);
    const message = messageOf(template, locale, vars(locale), url);

    if (emailEnabled && prefs.emailEvents[type]) {
      out.push({
        projectId,
        channel: 'email',
        recipient: email,
        payload: await emailFor(type, locale),
      });
    }
    if (telegramBot && prefs.telegramEvents[type]) {
      // No linked Telegram account means nowhere to send; the member sees the prompt
      // to link one in their notification settings.
      const chatId = chatIdByUser.get(userId);
      if (chatId) {
        out.push({
          projectId,
          channel: 'telegram',
          recipient: chatId,
          payload: telegramPayload(message),
        });
      }
    }
    if (slackApp && prefs.slackEvents[type]) {
      // No connected account in that Slack workspace means nowhere to send; the member
      // sees the prompt to connect one in their notification settings.
      const slackUserId = slackIdByUser.get(userId);
      if (slackUserId) {
        out.push({
          projectId,
          channel: 'slack',
          recipient: slackUserId,
          payload: slackPayload(message),
        });
      }
    }
    if (discordOn && prefs.discordEvents[type]) {
      // No connected Discord account means nowhere to send.
      const discordUserId = discordIdByUser.get(userId);
      if (discordUserId) {
        out.push({
          projectId,
          channel: 'discord',
          recipient: discordUserId,
          payload: discordPayload(message),
        });
      }
    }
    if (vapid && prefs.pushEvents[type]) {
      // One row per browser, so a retry or a failure stays with that browser.
      for (const subscriptionId of pushByUser.get(userId) ?? []) {
        out.push({
          projectId,
          channel: 'push',
          recipient: String(subscriptionId),
          payload: pushPayload(message, tag),
        });
      }
    }
  }

  if (out.length === 0) return;
  await db.insert(notificationDelivery).values(out);
}
