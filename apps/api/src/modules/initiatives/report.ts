import { db, initiative } from '@repo/db';
import { eq, sql } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { getBurnup, MAX_BURNUP_DAYS, type BurnupDto } from '#modules/analytics/service';
import {
  COMPLETED,
  rows,
  scopeLabels,
  scopePeople,
  tally,
  type Count,
} from '#modules/cycles/report';
import { cycleTimes, type CycleTimes } from '#modules/cycles/report-time';

// An initiative's progress report, read now. Its scope is the issues linked to it, not
// canceled, not archived unfinished and still in its project, the same issues the last
// day of its burnup counts.

export interface InitiativeReport extends CycleTimes {
  initiativeId: number;
  summary: { scope: Count; completed: Count };
  burnup: BurnupDto;
  people: { userId: string | null; total: Count; completed: Count }[];
  labels: { labelId: number; total: Count; completed: Count }[];
}

// The burnup starts at the initiative's start, at least this many days back so a new
// initiative still shows its issues' recent history, and at most the project burnup's cap.
const MIN_DAYS = 14;
const FORECAST_WEEKS = 4;
const DAY_MS = 86_400_000;

const SCOPE = (initiativeId: number) => sql`
  SELECT i.id AS issue_id, i.project_id, i.assignee_user_id, s.state_type,
         coalesce(i.estimate_points, 0) AS points
    FROM issue i
    JOIN initiative n ON n.id = i.initiative_id AND n.project_id = i.project_id
    LEFT JOIN issue_status s ON s.issue_id = i.id AND s.left_at IS NULL
   WHERE i.initiative_id = ${initiativeId}
     AND s.state_type IS DISTINCT FROM 'canceled'
     AND (i.archived_at IS NULL OR s.state_type = 'completed')`;

const initiativeWith = (initiativeId: number) => sql`scope AS (${SCOPE(initiativeId)})`;

async function summary(initiativeId: number): Promise<InitiativeReport['summary']> {
  const [row] = await rows<InitiativeReport['summary']>(sql`
    WITH ${initiativeWith(initiativeId)}
    SELECT ${tally()} AS scope, ${tally(COMPLETED)} AS completed
      FROM scope`);
  return row!;
}

function issueIds(initiativeId: number): Promise<{ issue_id: number }[]> {
  return rows(sql`SELECT issue_id FROM (${SCOPE(initiativeId)}) scope ORDER BY issue_id`);
}

// The time parts over the scope as it is now. Every worklog of its issues counts, so the
// scope starts at the epoch. There are no earlier scopes to read a usual workload from.
async function timeParts(projectId: number, initiativeId: number): Promise<CycleTimes> {
  const at = new Date();
  const ids = (await issueIds(initiativeId)).map((r) => r.issue_id);
  return cycleTimes(projectId, { at, start: new Date(0), end: at, issueIds: ids }, [], true);
}

// Days from the initiative's start, or from its creation when it starts later, to today.
function burnupDays(startDate: string | null, createdAt: Date): number {
  const created = Date.UTC(
    createdAt.getUTCFullYear(),
    createdAt.getUTCMonth(),
    createdAt.getUTCDate(),
  );
  const start = startDate ? Math.min(Date.parse(startDate), created) : created;
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.floor((today - start) / DAY_MS) + 1;
  return Math.min(Math.max(days, MIN_DAYS), MAX_BURNUP_DAYS);
}

export async function getInitiativeReport(initiativeId: number): Promise<InitiativeReport> {
  const [found] = await db
    .select({
      projectId: initiative.projectId,
      startDate: initiative.startDate,
      createdAt: initiative.createdAt,
    })
    .from(initiative)
    .where(eq(initiative.id, initiativeId));
  if (!found) throw new HttpError(404, 'Initiative not found');

  const [counts, burnup, byPerson, byLabel, times] = await Promise.all([
    summary(initiativeId),
    getBurnup(found.projectId, {
      days: burnupDays(found.startDate, found.createdAt),
      initiativeId,
      forecastWeeks: FORECAST_WEEKS,
    }),
    scopePeople(initiativeWith(initiativeId)),
    scopeLabels(initiativeWith(initiativeId)),
    timeParts(found.projectId, initiativeId),
  ]);
  return {
    initiativeId,
    summary: counts,
    burnup,
    people: byPerson,
    labels: byLabel,
    ...times,
  };
}
