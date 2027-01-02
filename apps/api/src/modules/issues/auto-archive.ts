import { db } from '@repo/db';
import { sql, type SQL } from 'drizzle-orm';
import { lockedProjectIds, lockedWorkspaceIds } from '#shared/workspace-locks';
import { recordActivityForIssues } from './activity';
import { getIssues } from './service';
import { emitIssueEvents } from './webhook-payload';

// Whether the issue has had no activity for `days`: no field edit (issue.updated_at, which
// moving to a terminal column bumps) and no feed entry, so a comment, a reply, a comment
// edit or a work log also resets the clock. Editing or reordering checklist items writes no
// entry and does not.
function quietFor(days: SQL): SQL {
  const since = sql`now() - make_interval(days => ${days})`;
  return sql`i.updated_at < ${since}
    AND NOT EXISTS (
      SELECT 1 FROM issue_activity a
      WHERE a.issue_id = i.id AND a.created_at >= ${since})`;
}

// Archives active issues that have sat in a completed/canceled column with no activity
// (quietFor) for their project's threshold.
export async function sweepStaleIssues(): Promise<number> {
  // A locked workspace changes nothing by itself.
  const locked = await lockedWorkspaceIds();
  const open = locked.size > 0 ? sql`AND p.id NOT IN ${lockedProjectIds(locked)}` : sql``;
  // The threshold lives in project_setting under key 'auto_archive' as
  // { completedDays, canceledDays } (kept in sync with getAutoArchiveSettings in
  // modules/projects/service.ts); a positive day count enables archiving for that state
  // group, null/absent disables it. The numeric-string regex guards the cast, so a
  // malformed value is treated as disabled rather than raising.
  const rows = await db.execute(sql`
    UPDATE issue i
    SET archived_at = now()
    FROM project_column c, project_setting s, project p
    WHERE i.column_id = c.id
      AND i.project_id = s.project_id
      AND p.id = i.project_id
      AND p.archived_at IS NULL
      ${open}
      AND s.key = 'auto_archive'
      AND i.archived_at IS NULL
      AND (
        (c.state_type = 'completed'
          AND (s.value->>'completedDays') ~ '^[0-9]{1,4}$'
          AND ${quietFor(sql`(s.value->>'completedDays')::int`)})
        OR
        (c.state_type = 'canceled'
          AND (s.value->>'canceledDays') ~ '^[0-9]{1,4}$'
          AND ${quietFor(sql`(s.value->>'canceledDays')::int`)})
      )
    RETURNING i.id, i.project_id
  `);
  const archivedRows = rows as unknown as Array<{ id: number; project_id: number }>;
  const archived = archivedRows.map((row) => row.id);
  const actor = { system: 'Auto-archive' };
  await recordActivityForIssues(archived, { action: 'archived' }, actor);
  const idsByProject = new Map<number, number[]>();
  for (const row of archivedRows) {
    const ids = idsByProject.get(row.project_id) ?? [];
    ids.push(row.id);
    idsByProject.set(row.project_id, ids);
  }
  for (const [projectId, ids] of idsByProject)
    await emitIssueEvents(projectId, 'issue.updated', () => getIssues(ids), actor);
  return archived.length;
}
