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
  emailSource,
  getProjectEmailConfig,
  getWebPushConfig,
  slackAppForWorkspace,
  discordAppForWorkspace,
  type DeliveryPayload,
} from '@repo/db';
import { eq, inArray } from 'drizzle-orm';
import { composeEmail, isAccountDeactivated, savedLocales } from '@repo/auth';
import {
  DEFAULT_LOCALE,
  emailWords,
  eventPhrase,
  type CoreEmailKey,
  type Locale,
} from '@repo/mailer';
import { readRedactedSettings } from '#modules/notification-settings/service';
import { getPreferencesForUsers } from '#modules/notification-preferences/service';
import { getTelegramChatIds, hasUsableInstanceBot } from '#modules/telegram/service';
import { getSlackUserIds } from '#modules/slack/service';
import { getDiscordUserIds } from '#modules/discord/service';
import { getPushSubscriptionIds } from '#modules/push/service';
import { escapeHtml } from '#shared/lib';
import { commentUrl, documentUrl, issueUrl, webTeamPath } from '#modules/teams/ref';
import type { EventType, NewNotificationRow } from './service';

// Outbound notification delivery: turns the inbox notification rows produced by an
// issue or document event into notification_delivery outbox rows. Delivery is per
// member and per their own preferences: for each inbox row (already one per
// recipient), the member's notification-preferences decide whether it goes by email
// (to their account address), Telegram (to the chat of the Telegram account they
// linked), Slack (to the account they connected in the Slack workspace of the app that
// serves the project), Discord (to the Discord account they connected) and/or Web Push
// (one row for each browser they subscribed). The team that owns the project supplies the
// provider credentials (SMTP/Resend, and optionally its own bot token — Telegram otherwise
// goes through the instance bot); the Slack app and the Discord application are the
// workspace's own or the instance's; push is on for the whole instance while its VAPID
// keys are set. The message text is composed here at enqueue time and
// stored on the row; the worker drains the outbox and the sender reads the credentials at
// send time.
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

const EMAIL_TEMPLATE: Record<EventType, CoreEmailKey> = {
  assigned: 'assigned',
  mentioned: 'mentioned',
  commented: 'commented',
  state_changed: 'stateChanged',
  reacted: 'reacted',
};

// What happened, as the Telegram, Slack and Discord messages and the push notification say
// it, in the reader's language.
function eventAction(
  type: EventType,
  locale: Locale,
  actorName: string | null,
  stateChange: StateChange | null,
  emoji: string,
): string {
  const actor = actorName ?? emailWords(locale).someone;
  if (type !== 'state_changed') return eventPhrase(type, locale, { actor, emoji });
  return stateChange
    ? eventPhrase('stateChanged', locale, { actor, ...stateChange })
    : eventPhrase('stateChangedPlain', locale, { actor });
}

const EVENT_EMOJI: Record<EventType, string> = {
  assigned: '📌',
  mentioned: '💬',
  commented: '💬',
  state_changed: '🔄',
  reacted: '🙂',
};

// Telegram copy. Rendered as HTML (parse_mode HTML) with the issue reference as a
// clickable link, plus a plain-text fallback.
function telegramPayload(
  type: EventType,
  ref: string,
  title: string,
  action: string,
  url: string,
): DeliveryPayload {
  const emoji = EVENT_EMOJI[type];

  // HTML (parse_mode=HTML): the issue reference is the clickable link, so no raw URL
  // is shown. A blank line (\n\n) separates the title line from the action line. The
  // plain-text fallback carries no URL here; the sender appends it once.
  const refLink = `<a href="${escapeHtml(url)}"><b>${escapeHtml(ref)}</b></a>`;
  const html = `${emoji} ${refLink} ${escapeHtml(title)}\n\n<i>${escapeHtml(action)}</i>`;
  const text = `${emoji} ${ref} ${title}\n\n${action}`;
  return { text, html, url };
}

// A document only sends 'mentioned'. The title is the link in Telegram, as the issue
// reference is.
function documentTelegramPayload(title: string, action: string, url: string): DeliveryPayload {
  const titleLink = `<a href="${escapeHtml(url)}"><b>${escapeHtml(title)}</b></a>`;
  return {
    text: `💬 ${title}\n\n${action}`,
    html: `💬 ${titleLink}\n\n<i>${escapeHtml(action)}</i>`,
    url,
  };
}

// Slack mrkdwn treats only these three as markup.
function escapeMrkdwn(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// A comment quoted in a Slack or Discord message is cut here; the link opens the rest.
const QUOTE_MAX = 300;

function excerptOf(comment: string | null): string {
  const chars = [...(comment ?? '').trim()];
  return chars.length > QUOTE_MAX
    ? `${chars.slice(0, QUOTE_MAX).join('').trimEnd()}…`
    : chars.join('');
}

// Slack copy: the Telegram words, with the issue reference or the document title as the
// link. The action is not set in italics: an underscore in a name would end them early.
// An event about a comment quotes its text under the action. `text` is the plain
// fallback; the sender appends the URL to it once.
function slackPayload(
  emoji: string,
  label: string,
  title: string,
  action: string,
  url: string,
  comment: string | null,
): DeliveryPayload {
  const head = `<${url}|*${escapeMrkdwn(label)}*>`;
  const plainHead = title ? `${label} ${title}` : label;
  const markedHead = title ? `${head} ${escapeMrkdwn(title)}` : head;
  const excerpt = excerptOf(comment);
  const quote = excerpt
    .split('\n')
    .map((line) => `>${escapeMrkdwn(line)}`)
    .join('\n');
  return {
    text: `${emoji} ${plainHead}\n\n${action}${excerpt ? `\n\n${excerpt}` : ''}`,
    mrkdwn: `${emoji} ${markedHead}\n\n${escapeMrkdwn(action)}${excerpt ? `\n${quote}` : ''}`,
    url,
  };
}

// Discord shows these as markup, and <@id> as a mention; a backslash shows them as typed.
function escapeMarkdown(value: string): string {
  return value.replace(/[\\*_~`|>#\-[\]()<]/g, '\\$&');
}

// The most Discord takes in one message.
const DISCORD_MAX = 2000;

// Discord copy: the Slack message in Discord markdown. A quote that would take the message
// past what Discord takes is left out; the link opens the comment.
function discordPayload(
  emoji: string,
  label: string,
  title: string,
  action: string,
  url: string,
  comment: string | null,
): DeliveryPayload {
  const head = `[**${escapeMarkdown(label)}**](${url})`;
  const plainHead = title ? `${label} ${title}` : label;
  const message = `${emoji} ${title ? `${head} ${escapeMarkdown(title)}` : head}\n\n${escapeMarkdown(action)}`;
  const excerpt = excerptOf(comment);
  const quote = excerpt
    .split('\n')
    .map((line) => `> ${escapeMarkdown(line)}`)
    .join('\n');
  const quoted = excerpt ? `${message}\n${quote}` : message;
  return {
    text: `${emoji} ${plainHead}\n\n${action}${excerpt ? `\n\n${excerpt}` : ''}`,
    markdown: quoted.length <= DISCORD_MAX ? quoted : message,
    url,
  };
}

// Push copy: the issue or the document as the title, what happened as the body. The tag
// names the inbox item as the in-page desktop notification's tag does, so a second push
// for the same item replaces the first.
function pushPayload(
  title: string,
  action: string,
  url: string,
  notificationId: number,
): DeliveryPayload {
  return { title, text: action, url, tag: `inbox-${notificationId}` };
}

interface Messages {
  email: (type: EventType, locale: Locale) => Promise<DeliveryPayload>;
  telegram: (type: EventType, locale: Locale) => DeliveryPayload;
  slack: (type: EventType, locale: Locale) => DeliveryPayload;
  discord: (type: EventType, locale: Locale) => DeliveryPayload;
  push: (type: EventType, locale: Locale, notificationId: number) => DeliveryPayload;
}

// The copy of one event, about the issue or the document its rows point at. Null when
// that is gone. A comment's event links to the comment.
async function composeMessages(
  notifications: InsertedNotification[],
  projectRow: { key: string; teamId: number; teamSlug: string | null; workspaceSlug: string },
  actorName: string | null,
  commentId: number | null,
): Promise<Messages | null> {
  const first = notifications[0];
  const teamPath = webTeamPath({
    id: projectRow.teamId,
    slug: projectRow.teamSlug,
    workspaceSlug: projectRow.workspaceSlug,
  });
  if (first.documentId != null) {
    const documentId = first.documentId;
    const [documentRow] = await db
      .select({ title: projectDocument.title })
      .from(projectDocument)
      .where(eq(projectDocument.id, documentId));
    if (!documentRow) return null;
    const title = documentRow.title.trim();
    const url = documentUrl(teamPath, projectRow.key, documentId);
    const [commentRow] =
      first.documentCommentId != null
        ? await db
            .select({ body: documentComment.body })
            .from(documentComment)
            .where(eq(documentComment.id, first.documentCommentId))
        : [];
    const template =
      first.documentCommentId != null ? 'documentCommentMentioned' : 'documentMentioned';
    const comment = commentRow?.body ?? null;
    const titleIn = (locale: Locale) => title || emailWords(locale).untitled;
    const actionIn = (locale: Locale) => eventAction('mentioned', locale, actorName, null, '');
    return {
      email: async (_type, locale) => {
        const vars = {
          actor: actorName ?? emailWords(locale).someone,
          document: titleIn(locale),
        };
        return { ...(await composeEmail(template, locale, vars, url)), url };
      },
      telegram: (_type, locale) => documentTelegramPayload(titleIn(locale), actionIn(locale), url),
      slack: (_type, locale) =>
        slackPayload('💬', titleIn(locale), '', actionIn(locale), url, comment),
      discord: (_type, locale) =>
        discordPayload('💬', titleIn(locale), '', actionIn(locale), url, comment),
      push: (_type, locale, notificationId) =>
        pushPayload(titleIn(locale), actionIn(locale), url, notificationId),
    };
  }
  if (first.issueId == null) return null;
  const [issueRow] = await db
    .select({ seq: issue.sequenceNumber, title: issue.title, projectId: issue.projectId })
    .from(issue)
    .where(eq(issue.id, first.issueId));
  if (!issueRow || issueRow.projectId !== first.projectId) return null;
  const issueKey = issueRef(projectRow.key, issueRow.seq);
  const url =
    commentId != null
      ? commentUrl(teamPath, projectRow.key, issueRow.seq, commentId)
      : issueUrl(teamPath, projectRow.key, issueRow.seq);
  // One issue event, so every 'state_changed' row points at the same activity row.
  const statusActivityId =
    notifications.find((n) => n.type === 'state_changed')?.sourceActivityId ?? null;
  const stateChange = statusActivityId != null ? await readStateChange(statusActivityId) : null;
  // A reaction is one event with one row.
  const emoji = first.reactionEmoji ?? '';
  // The comment the event is about: the new one, the one that mentions, or the one reacted to.
  const [commentRow] =
    commentId != null
      ? await db
          .select({ body: issueActivity.body })
          .from(issueActivity)
          .where(eq(issueActivity.id, commentId))
      : [];
  const actionIn = (type: EventType, locale: Locale) =>
    eventAction(type, locale, actorName, stateChange, emoji);
  return {
    email: async (type, locale) => {
      const vars = {
        actor: actorName ?? emailWords(locale).someone,
        ref: issueKey,
        title: issueRow.title,
        from: stateChange?.from ?? '—',
        to: stateChange?.to ?? '—',
        emoji,
      };
      return { ...(await composeEmail(EMAIL_TEMPLATE[type], locale, vars, url)), url };
    },
    telegram: (type, locale) =>
      telegramPayload(type, issueKey, issueRow.title, actionIn(type, locale), url),
    slack: (type, locale) =>
      slackPayload(
        EVENT_EMOJI[type],
        issueKey,
        issueRow.title,
        actionIn(type, locale),
        url,
        commentRow?.body ?? null,
      ),
    discord: (type, locale) =>
      discordPayload(
        EVENT_EMOJI[type],
        issueKey,
        issueRow.title,
        actionIn(type, locale),
        url,
        commentRow?.body ?? null,
      ),
    push: (type, locale, notificationId) =>
      pushPayload(`${issueKey} ${issueRow.title}`, actionIn(type, locale), url, notificationId),
  };
}

// Enqueues outbound delivery rows for the inbox notifications just created for one
// event. All rows in `notifications` share the same issue or document and actor (every
// call site operates on one of them). No-op when no channel is enabled or no member
// wants any of the event types present.
export async function enqueueOutbound(
  notifications: InsertedNotification[],
  actorName: string | null,
  commentId: number | null,
): Promise<void> {
  if (notifications.length === 0) return;
  const projectId = notifications[0].projectId;
  // A page of a team or of the workspace and an initiative are told in the app alone: delivery
  // reads its channels and preferences through a project.
  if (projectId === null) return;
  // The channels carry a page's mentions only: its new comments and reactions are read in the app.
  if (notifications[0].documentId != null && notifications[0].type !== 'mentioned') return;

  const [projectRow] = await db
    .select({
      key: project.key,
      name: project.name,
      teamId: project.teamId,
      teamSlug: team.slug,
      workspaceId: team.workspaceId,
      workspaceSlug: workspace.slug,
    })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .innerJoin(workspace, eq(workspace.id, team.workspaceId))
    .where(eq(project.id, projectId));
  if (!projectRow) return;

  const settings = await readRedactedSettings(projectRow.teamId);

  // The team's own provider when it configured one, otherwise the instance
  // provider when the team asked for it and the instance shares it.
  const source = emailSource(settings);
  const emailEnabled =
    source === 'smtp'
      ? settings.smtp.host.length > 0 && settings.smtp.hasPassword
      : source === 'resend'
        ? settings.resend.hasApiKey
        : source === 'system'
          ? (await getProjectEmailConfig()) !== null
          : false;
  // The team turns Telegram on; the bot that sends is either its own or, when it
  // set no token, the instance bot.
  const telegramEnabled =
    settings.telegram.enabled && (settings.telegram.hasBotToken || (await hasUsableInstanceBot()));
  // The app of the workspace, or the instance's; null while Slack is off for the workspace.
  const slackApp = await slackAppForWorkspace(projectRow.workspaceId);
  // The same for Discord: the workspace's application, or the instance's.
  const discordOn = (await discordAppForWorkspace(projectRow.workspaceId)) !== null;
  // The instance's VAPID keys; null while push is off.
  const vapid = getWebPushConfig();
  if (!emailEnabled && !telegramEnabled && !slackApp && !discordOn && !vapid) return;

  const messages = await composeMessages(notifications, projectRow, actorName, commentId);
  if (!messages) return;

  const userIds = [...new Set(notifications.map((n) => n.userId))];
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
    getPreferencesForUsers(projectId, userIds),
    telegramEnabled ? getTelegramChatIds(userIds) : Promise.resolve(new Map<string, string>()),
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
  const emailFor = (type: EventType, locale: Locale) => {
    const key = `${type}:${locale}`;
    const email = emails.get(key) ?? messages.email(type, locale);
    emails.set(key, email);
    return email;
  };

  const out: OutboxRow[] = [];
  for (const n of notifications) {
    const prefs = prefsByUser.get(n.userId);
    const email = emailById.get(n.userId);
    if (!prefs || !email) continue; // not opted in, or deactivated
    const locale = localeByUser.get(n.userId) ?? DEFAULT_LOCALE;

    if (emailEnabled && prefs.emailEvents[n.type]) {
      out.push({
        projectId,
        channel: 'email',
        recipient: email,
        payload: await emailFor(n.type, locale),
      });
    }
    if (telegramEnabled && prefs.telegramEvents[n.type]) {
      // No linked Telegram account means nowhere to send; the member sees the prompt
      // to link one in their notification settings.
      const chatId = chatIdByUser.get(n.userId);
      if (chatId) {
        out.push({
          projectId,
          channel: 'telegram',
          recipient: chatId,
          payload: messages.telegram(n.type, locale),
        });
      }
    }
    if (slackApp && prefs.slackEvents[n.type]) {
      // No connected account in that Slack workspace means nowhere to send; the member
      // sees the prompt to connect one in their notification settings.
      const slackUserId = slackIdByUser.get(n.userId);
      if (slackUserId) {
        out.push({
          projectId,
          channel: 'slack',
          recipient: slackUserId,
          payload: messages.slack(n.type, locale),
        });
      }
    }
    if (discordOn && prefs.discordEvents[n.type]) {
      // No connected Discord account means nowhere to send.
      const discordUserId = discordIdByUser.get(n.userId);
      if (discordUserId) {
        out.push({
          projectId,
          channel: 'discord',
          recipient: discordUserId,
          payload: messages.discord(n.type, locale),
        });
      }
    }
    if (vapid && prefs.pushEvents[n.type]) {
      // One row per browser, so a retry or a failure stays with that browser.
      for (const subscriptionId of pushByUser.get(n.userId) ?? []) {
        out.push({
          projectId,
          channel: 'push',
          recipient: String(subscriptionId),
          payload: messages.push(n.type, locale, n.id),
        });
      }
    }
  }

  if (out.length === 0) return;
  await db.insert(notificationDelivery).values(out);
}
