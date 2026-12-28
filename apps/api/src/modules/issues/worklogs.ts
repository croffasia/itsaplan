import { db, issue, issueWorklog, project, user, type DbExecutor } from '@repo/db';
import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { HttpError, iso } from '#shared/lib';
import { recordActivity, timeText } from './activity';

// The time members logged on an issue, one row per entry. The time an issue took is
// the sum of its entries, computed on read.

export interface WorklogRow {
  id: number;
  issueId: number;
  userId: string;
  userName: string | null;
  userImage: string | null;
  minutes: number;
  spentOn: string;
  note: string | null;
  createdAt: string;
}

export interface WorklogInput {
  minutes: number;
  spentOn: string;
  note?: string | null;
}

const worklogColumns = {
  id: issueWorklog.id,
  issueId: issueWorklog.issueId,
  userId: issueWorklog.userId,
  userName: user.name,
  userImage: user.image,
  minutes: issueWorklog.minutes,
  spentOn: issueWorklog.spentOn,
  note: issueWorklog.note,
  createdAt: issueWorklog.createdAt,
};

function mapWorklog(row: Omit<WorklogRow, 'createdAt'> & { createdAt: Date }): WorklogRow {
  return { ...row, createdAt: iso(row.createdAt) };
}

function worklogSide(entry: { id: number; minutes: number; spentOn: string }) {
  return { value: timeText(entry.minutes), id: entry.id, date: entry.spentOn };
}

// Rejects a day that has not started anywhere yet. The request does not say which day it is
// for the member, and the earliest time zone is 14 hours ahead of UTC.
function assertNotFuture(spentOn: string): void {
  const latest = new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (spentOn > latest) throw new HttpError(400, 'Time cannot be logged on a future day');
}

// Refuses an entry that takes the person past the project's daily limit on the issue. The
// lock makes two entries saved at the same moment count each other.
async function assertWithinDailyLimit(
  tx: DbExecutor,
  entry: { issueId: number; userId: string; minutes: number; spentOn: string },
  replacedId?: number,
): Promise<void> {
  const [settings] = await tx
    .select({ limit: project.dailyLogLimitMinutes })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .where(eq(issue.id, entry.issueId))
    .for('no key update', { of: issue });
  if (settings?.limit == null) return;

  const [day] = await tx
    .select({ logged: sql<number>`coalesce(sum(${issueWorklog.minutes}), 0)::float8` })
    .from(issueWorklog)
    .where(
      and(
        eq(issueWorklog.issueId, entry.issueId),
        eq(issueWorklog.userId, entry.userId),
        eq(issueWorklog.spentOn, entry.spentOn),
        replacedId === undefined ? undefined : ne(issueWorklog.id, replacedId),
      ),
    );
  if (day.logged + entry.minutes <= settings.limit) return;
  const already = day.logged > 0 ? `, and ${timeText(day.logged)} is already logged` : '';
  throw new HttpError(
    400,
    `One person can log up to ${timeText(settings.limit)} a day on this issue${already}`,
  );
}

// Every entry of an issue, the newest day first and the newest entry first within a
// day. The author's name and picture come along, so the section names them without
// a lookup of its own.
export async function listWorklogs(issueId: number): Promise<WorklogRow[]> {
  const rows = await db
    .select(worklogColumns)
    .from(issueWorklog)
    .innerJoin(user, eq(user.id, issueWorklog.userId))
    .where(eq(issueWorklog.issueId, issueId))
    .orderBy(desc(issueWorklog.spentOn), desc(issueWorklog.id));
  return rows.map(mapWorklog);
}

// The entry a route guard resolves: the issue it hangs on, the project behind that
// issue, and the member who logged it, which decides whether the caller may touch
// it. Null when there is no such entry.
export async function getWorklogRef(
  worklogId: number,
): Promise<{ issueId: number; projectId: number; userId: string } | null> {
  const rows = await db
    .select({
      issueId: issueWorklog.issueId,
      projectId: issue.projectId,
      userId: issueWorklog.userId,
    })
    .from(issueWorklog)
    .innerJoin(issue, eq(issue.id, issueWorklog.issueId))
    .where(and(eq(issueWorklog.id, worklogId), isNull(issue.deletedAt)));
  return rows[0] ?? null;
}

export async function createWorklog(
  issueId: number,
  userId: string,
  input: WorklogInput,
): Promise<WorklogRow> {
  assertNotFuture(input.spentOn);
  const row = await db.transaction(async (tx) => {
    await assertWithinDailyLimit(tx, { issueId, userId, ...input });
    const [created] = await tx
      .insert(issueWorklog)
      .values({
        issueId,
        userId,
        minutes: input.minutes,
        spentOn: input.spentOn,
        note: input.note ?? null,
      })
      .returning({ id: issueWorklog.id });
    return created;
  });

  await recordActivity(
    issueId,
    [{ action: 'worklog', to: worklogSide({ id: row.id, ...input }) }],
    userId,
  );
  return requireWorklog(row.id);
}

// One entry with its author, for the routes that return the row they wrote.
async function requireWorklog(worklogId: number): Promise<WorklogRow> {
  const rows = await db
    .select(worklogColumns)
    .from(issueWorklog)
    .innerJoin(user, eq(user.id, issueWorklog.userId))
    .where(eq(issueWorklog.id, worklogId));
  if (!rows[0]) throw new HttpError(404, 'Time entry not found');
  return mapWorklog(rows[0]);
}

// Changes an entry. The feed keeps what it held before, so a correction can be read
// against the time it replaced. Who may change whose is settled by the route guard.
export async function updateWorklog(
  worklogId: number,
  patch: Partial<WorklogInput>,
  actorUserId?: string | null,
): Promise<WorklogRow> {
  // Every field is optional, so a patch can carry none. Drizzle rejects an empty
  // `set`, and there would be nothing to write anyway.
  if (Object.keys(patch).length === 0) return requireWorklog(worklogId);
  if (patch.spentOn !== undefined) assertNotFuture(patch.spentOn);

  const { previous, row } = await db.transaction(async (tx) => {
    // Lock the issue and entry before combining a partial edit with the stored day and minutes.
    const [previous] = await tx
      .select({
        id: issueWorklog.id,
        issueId: issueWorklog.issueId,
        userId: issueWorklog.userId,
        minutes: issueWorklog.minutes,
        spentOn: issueWorklog.spentOn,
      })
      .from(issue)
      .innerJoin(issueWorklog, eq(issueWorklog.issueId, issue.id))
      .where(eq(issueWorklog.id, worklogId))
      .for('no key update');
    if (!previous) throw new HttpError(404, 'Time entry not found');

    const next = { ...previous, ...patch };
    // A day already past the limit can still have its notes corrected and its time lowered.
    if (next.minutes > previous.minutes || next.spentOn !== previous.spentOn)
      await assertWithinDailyLimit(tx, next, worklogId);
    const [updated] = await tx
      .update(issueWorklog)
      .set(patch)
      .where(eq(issueWorklog.id, worklogId))
      .returning({ minutes: issueWorklog.minutes, spentOn: issueWorklog.spentOn });
    return { previous, row: updated };
  });

  if (row.minutes !== previous.minutes || row.spentOn !== previous.spentOn) {
    await recordActivity(
      previous.issueId,
      [
        {
          action: 'worklog',
          from: worklogSide(previous),
          to: worklogSide({ id: worklogId, ...row }),
        },
      ],
      actorUserId,
    );
  }
  return requireWorklog(worklogId);
}

// Deletes an entry, lowering the issue's logged time by that entry alone. Returns
// false when there is no such entry.
export async function deleteWorklog(
  worklogId: number,
  actorUserId?: string | null,
): Promise<boolean> {
  const [removed] = await db.delete(issueWorklog).where(eq(issueWorklog.id, worklogId)).returning({
    id: issueWorklog.id,
    issueId: issueWorklog.issueId,
    minutes: issueWorklog.minutes,
    spentOn: issueWorklog.spentOn,
  });
  if (!removed) return false;

  await recordActivity(
    removed.issueId,
    [{ action: 'worklog', from: worklogSide(removed) }],
    actorUserId,
  );
  return true;
}
