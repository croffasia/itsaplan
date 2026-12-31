import { db, issue, issueActivity, project, team, type ActivityPayload } from '@repo/db';
import { and, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { iso } from '#shared/lib';
import { projectRefSql } from '#modules/teams/ref';
import {
  rowSide,
  textSide,
  userName,
  userSide,
  type ActivityInput,
} from '#modules/issues/activity';
import { shownEntriesAcross } from '#modules/issues/internal-comments';
import { listReactions, type CommentReactionRow } from '#modules/issues/reactions';

// An initiative's activity feed merges two kinds of rows from issue_activity:
// events of the initiative itself (initiative_id set) and the activity of the
// issues linked to it (issue_id set, resolved through issue.initiative_id). Both
// live in one table, so the feed is one keyset-paginated query over a single id
// space. Initiative-level events are written by recordActivity/logInitiativeUpdate.

export type FeedKind = 'comment' | 'activity';

export interface InitiativeFeedItemRow {
  id: number;
  // 'initiative' for an event of the initiative itself, 'issue' for the activity
  // of a linked issue. Derived from which owner column is set.
  source: 'initiative' | 'issue';
  kind: FeedKind;
  actorUserId: string | null;
  actorName: string | null;
  body: string | null;
  action: string | null;
  payload: ActivityPayload;
  // An internal comment of a linked issue, or an entry about one.
  internal: boolean;
  createdAt: string;
  // Set only for 'issue' rows, so the UI can link the entry to its issue.
  issueId: number | null;
  issueIdentifier: string | null;
  projectRef: string | null;
  // The emoji reactions of a comment; empty on a change-log entry.
  reactions: CommentReactionRow[];
}

// Opaque page cursor: the (created_at, id) of the last returned item. id breaks
// ties when two entries share a created_at (bulk activity from one edit).
export interface FeedCursor {
  ts: string;
  id: number;
}

export interface FeedPage {
  items: InitiativeFeedItemRow[];
  nextCursor: FeedCursor | null;
}

// One page of an initiative's feed, newest first. limit is clamped to 1..100.
// `projectIds` keeps the issues to the projects the reader sees, `internalProjects` are those
// whose internal comments they see.
export async function listFeed(
  initiativeId: number,
  opts: {
    before?: FeedCursor | null;
    limit?: number;
    projectIds?: number[];
    internalProjects?: number[];
    changesOnly?: boolean;
  } = {},
): Promise<FeedPage> {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 100);
  const before = opts.before ?? null;
  const linkedIssueIds = db
    .select({ id: issue.id })
    .from(issue)
    .where(
      and(
        eq(issue.initiativeId, initiativeId),
        isNull(issue.deletedAt),
        opts.projectIds ? inArray(issue.projectId, opts.projectIds) : undefined,
      ),
    );
  const rows = await db
    .select({
      id: issueActivity.id,
      issueId: issueActivity.issueId,
      initiativeId: issueActivity.initiativeId,
      kind: issueActivity.kind,
      actorUserId: issueActivity.actorUserId,
      actorName: issueActivity.actorName,
      body: issueActivity.body,
      action: issueActivity.action,
      payload: issueActivity.payload,
      internal: issueActivity.internal,
      createdAt: issueActivity.createdAt,
      cursorTs: sql<string>`${issueActivity.createdAt}::text`,
      seq: issue.sequenceNumber,
      projectKey: project.key,
      projectRef: sql<
        string | null
      >`case when ${project.id} is null then null else ${projectRefSql} end`,
    })
    .from(issueActivity)
    .leftJoin(issue, eq(issue.id, issueActivity.issueId))
    .leftJoin(project, eq(project.id, issue.projectId))
    .leftJoin(team, eq(team.id, project.teamId))
    .where(
      and(
        isNull(issueActivity.deletedAt),
        or(
          eq(issueActivity.initiativeId, initiativeId),
          inArray(issueActivity.issueId, linkedIssueIds),
        ),
        shownEntriesAcross(opts.internalProjects ?? []),
        before
          ? sql`(${issueActivity.createdAt}, ${issueActivity.id}) < (${before.ts}::timestamptz, ${before.id}::integer)`
          : undefined,
        opts.changesOnly ? ne(issueActivity.kind, 'comment') : undefined,
      ),
    )
    .orderBy(desc(issueActivity.createdAt), desc(issueActivity.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  const reactions = await listReactions(
    page.filter((row) => row.kind === 'comment').map((row) => row.id),
  );
  return {
    items: page.map((row) => ({
      id: row.id,
      source: row.initiativeId != null ? ('initiative' as const) : ('issue' as const),
      kind: row.kind as FeedKind,
      actorUserId: row.actorUserId,
      actorName: row.actorName,
      body: row.body,
      action: row.action,
      payload: row.payload,
      internal: row.internal,
      createdAt: iso(row.createdAt),
      issueId: row.issueId,
      issueIdentifier: row.seq != null && row.projectKey ? `${row.projectKey}-${row.seq}` : null,
      projectRef: row.projectRef,
      reactions: reactions.get(row.id) ?? [],
    })),
    nextCursor: hasMore && last ? { ts: last.cursorTs, id: last.id } : null,
  };
}

// --- Activity log ----------------------------------------------------------------
// recordActivity writes initiative-level change-log entries (kind 'activity',
// initiative_id set). The initiative mutation functions call it.

export async function recordActivity(
  initiativeId: number,
  events: ActivityInput[],
  actorUserId?: string | null,
): Promise<void> {
  if (!events.length) return;
  const resolvedActorId = actorUserId ?? null;
  const actorName = await userName(resolvedActorId);
  await db.insert(issueActivity).values(
    events.map(({ action, ...payload }) => ({
      issueId: null,
      initiativeId,
      kind: 'activity' as const,
      actorUserId: resolvedActorId,
      actorName,
      action,
      payload,
    })),
  );
}

// The subset of an initiative's fields the change log diffs.
export interface InitiativeSnapshot {
  id: number;
  teamId: number | null;
  title: string;
  description: string;
  status: string;
  ownerUserId: string | null;
  priority: string | null;
  startDate: string | null;
  targetDate: string | null;
}

// Diffs an initiative's before/after state and records one event per changed
// field. Owner resolves to a name snapshot (kept correct after a rename/delete);
// the rest store their raw value (the UI formats status/priority/dates).
export async function logInitiativeUpdate(
  before: InitiativeSnapshot,
  after: InitiativeSnapshot,
  actorUserId?: string | null,
): Promise<void> {
  const events: ActivityInput[] = [];
  if (before.title !== after.title)
    events.push({ action: 'title', from: textSide(before.title), to: textSide(after.title) });
  if (before.description !== after.description)
    events.push({ action: 'description', to: textSide(after.description) });
  if (before.status !== after.status)
    events.push({ action: 'status', from: textSide(before.status), to: textSide(after.status) });
  if (before.ownerUserId !== after.ownerUserId)
    events.push({
      action: 'owner',
      from: await userSide(before.ownerUserId),
      to: await userSide(after.ownerUserId),
    });
  if ((before.priority ?? '') !== (after.priority ?? ''))
    events.push({
      action: 'priority',
      from: textSide(before.priority),
      to: textSide(after.priority),
    });
  if (before.startDate !== after.startDate)
    events.push({
      action: 'start_date',
      from: textSide(before.startDate),
      to: textSide(after.startDate),
    });
  if (before.targetDate !== after.targetDate)
    events.push({
      action: 'target_date',
      from: textSide(before.targetDate),
      to: textSide(after.targetDate),
    });
  if (before.teamId !== after.teamId)
    events.push({
      action: 'team',
      from: await teamSide(before.teamId),
      to: await teamSide(after.teamId),
    });
  await recordActivity(after.id, events, actorUserId);
}

async function teamSide(id: number | null) {
  if (id == null) return undefined;
  const [row] = await db.select({ name: team.name }).from(team).where(eq(team.id, id));
  return rowSide(row?.name, id);
}
