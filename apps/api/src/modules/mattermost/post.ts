import { db, mattermostChannelLink, project, team, user } from '@repo/db';
import { and, eq, sql } from 'drizzle-orm';
import { onProjectEvent, type ProjectEvent } from '#modules/webhooks/emit';
import { actorId } from '#modules/issues/activity';
import { createPost, userByEmail } from './client';
import { connectionOf, emailOf, type MattermostConnection } from './service';

// Posts the events of linked projects to their Mattermost channels. A post is sent after
// the request that caused it, so a slow or unreachable server never delays it; a failed post
// is logged and not retried.

interface Named {
  id?: string | null;
  name: string | null;
}
interface IssuePayload {
  identifier?: string;
  title?: string;
  url?: string | null;
  state?: { name: string } | null;
  assignee?: Named | null;
  assigneeUserId?: string | null;
  labelChange?: { added: { name: string }[]; removed: { name: string }[] };
}
interface CommentPayload {
  body?: string;
  url?: string | null;
  issue?: { identifier: string; title: string; url: string | null } | null;
}
interface RunPayload {
  status?: string;
  agent?: { name: string };
  issueIdentifier?: string | null;
}

const BODY_CHARS = 300;

// User-written text goes into a Markdown post: a mention in it would notify the channel, and
// brackets could make a link, so both are taken apart.
export function plain(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/@/g, '@​')
    .replace(/([[\]()`*_~|>#\\])/g, '\\$1');
}

function link(label: string, url: string | null | undefined): string {
  return url ? `[${label}](${url})` : label;
}

function issueRef(issue: IssuePayload): string {
  return `${link(issue.identifier ?? 'Issue', issue.url)} ${plain(issue.title ?? '')}`;
}

function excerpt(body: string): string {
  const text = plain(body);
  return text.length > BODY_CHARS ? `${text.slice(0, BODY_CHARS - 1)}…` : text;
}

export function messageFor(
  type: string,
  payload: unknown,
  actorName: string | null,
  mention: string | null,
): string | null {
  const by = actorName ? ` by ${plain(actorName)}` : '';
  const issue = payload as IssuePayload;
  switch (type) {
    case 'issue.created':
      return `:new: ${issueRef(issue)} created${by}`;
    case 'issue.updated':
      return `:pencil2: ${issueRef(issue)} updated${by}`;
    case 'issue.deleted':
      return `:wastebasket: ${issue.identifier ?? 'Issue'} ${plain(issue.title ?? '')} deleted${by}`;
    case 'issue.assigned': {
      const to = mention ?? (issue.assignee?.name ? plain(issue.assignee.name) : null);
      return `:bust_in_silhouette: ${issueRef(issue)} ${to ? `assigned to ${to}` : 'unassigned'}${by}`;
    }
    case 'issue.state_changed':
      return `:arrow_right: ${issueRef(issue)} moved to **${plain(issue.state?.name ?? '?')}**${by}`;
    case 'issue.label_changed': {
      const added = issue.labelChange?.added.map((one) => `+${plain(one.name)}`) ?? [];
      const removed = issue.labelChange?.removed.map((one) => `-${plain(one.name)}`) ?? [];
      return `:label: ${issueRef(issue)} labels ${[...added, ...removed].join(' ')}${by}`;
    }
    case 'issue.link_changed':
      return `:link: ${issueRef(issue)} links changed${by}`;
    case 'comment.created':
    case 'comment.updated': {
      const comment = payload as CommentPayload;
      const on = comment.issue
        ? `${link(comment.issue.identifier, comment.url ?? comment.issue.url)} ${plain(comment.issue.title)}`
        : 'an issue';
      const verb = type === 'comment.created' ? 'commented on' : 'edited a comment on';
      return `:speech_balloon: ${actorName ? plain(actorName) : 'Someone'} ${verb} ${on}\n> ${excerpt(comment.body ?? '')}`;
    }
    case 'comment.deleted':
      return null;
    case 'agent_run.finished': {
      const run = payload as RunPayload;
      const icon = run.status === 'success' ? ':white_check_mark:' : ':x:';
      const on = run.issueIdentifier ? ` on ${run.issueIdentifier}` : '';
      return `${icon} Agent ${plain(run.agent?.name ?? '?')} finished${on}: ${run.status ?? '?'}`;
    }
    default:
      return null;
  }
}

// The channels of the project's links that take the event. The workspace is checked again,
// so a link stops when its project moves to another workspace.
function linksFor(projectId: number, type: string) {
  return db
    .select({
      workspaceId: mattermostChannelLink.workspaceId,
      channelId: mattermostChannelLink.channelId,
    })
    .from(mattermostChannelLink)
    .innerJoin(project, eq(project.id, mattermostChannelLink.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .where(
      and(
        eq(mattermostChannelLink.projectId, projectId),
        eq(team.workspaceId, mattermostChannelLink.workspaceId),
        sql`${mattermostChannelLink.events} @> ${JSON.stringify([type])}::jsonb`,
      ),
    );
}

async function mentionOf(
  connection: MattermostConnection,
  userId: string | null | undefined,
): Promise<string | null> {
  if (!connection.matchByEmail || !userId) return null;
  const email = await emailOf(userId);
  if (!email) return null;
  const account = await userByEmail(connection.server, email);
  return account ? `@${account.username}` : null;
}

async function actorNameOf(event: ProjectEvent): Promise<string | null> {
  if (typeof event.actor === 'object' && event.actor) return event.actor.system;
  const id = actorId(event.actor);
  if (!id) return null;
  const [row] = await db.select({ name: user.name }).from(user).where(eq(user.id, id));
  return row?.name ?? null;
}

async function post(
  event: ProjectEvent,
  links: { workspaceId: number; channelId: string }[],
  loaded: Promise<unknown[]>,
): Promise<void> {
  const connection = await connectionOf(links[0]!.workspaceId);
  if (!connection) return;
  const [payloads, actorName] = await Promise.all([loaded, actorNameOf(event)]);
  for (const payload of payloads) {
    const mention =
      event.type === 'issue.assigned'
        ? await mentionOf(connection, (payload as IssuePayload).assigneeUserId)
        : null;
    const message = messageFor(event.type, payload, actorName, mention);
    if (!message) continue;
    for (const { channelId } of links) await createPost(connection.server, channelId, message);
  }
}

const pending = new Set<Promise<void>>();

// For a test: resolves once the posts already started are sent or failed.
export async function settleMattermostPosts(): Promise<void> {
  await Promise.all([...pending]);
}

let installed: (() => void) | null = null;

export function installMattermostPosts(): void {
  installed ??= onProjectEvent(async (event) => {
    // The links and the payloads are read inside the request, before a delete removes what
    // they name; only the posts wait for the server.
    const links = await linksFor(event.projectId, event.type);
    if (links.length === 0) return;
    const loaded = event.load();
    const posting = post(event, links, loaded)
      .catch((error: unknown) => console.error('[mattermost] could not post an event:', error))
      .finally(() => pending.delete(posting));
    pending.add(posting);
  });
}

export function removeMattermostPosts(): void {
  installed?.();
  installed = null;
}
