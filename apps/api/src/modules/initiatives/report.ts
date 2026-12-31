import { db, initiative } from '@repo/db';
import { eq, inArray, sql } from 'drizzle-orm';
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
// day of its burnup counts, in the projects its reader sees. Over several projects its report
// leaves out what reads one project's columns and labels.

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

// `visible` keeps the issues to the projects the reader sees.
const SCOPE = (initiativeId: number, visible: number[]) => sql`
  SELECT i.id AS issue_id, i.project_id, i.assignee_user_id, s.state_type,
         coalesce(i.estimate_points, 0) AS points
    FROM issue i
    LEFT JOIN issue_status s ON s.issue_id = i.id AND s.left_at IS NULL
   WHERE i.initiative_id = ${initiativeId}
     AND i.deleted_at IS NULL
     AND ${inArray(sql`i.project_id`, visible)}
     AND s.state_type IS DISTINCT FROM 'canceled'
     AND (i.archived_at IS NULL OR s.state_type = 'completed')`;

type Scope = ReturnType<typeof SCOPE>;

const initiativeWith = (scope: Scope) => sql`scope AS (${scope})`;

async function summary(scope: Scope): Promise<InitiativeReport['summary']> {
  const [row] = await rows<InitiativeReport['summary']>(sql`
    WITH ${initiativeWith(scope)}
    SELECT ${tally()} AS scope, ${tally(COMPLETED)} AS completed
      FROM scope`);
  return row!;
}

function issueIds(scope: Scope): Promise<{ issue_id: number }[]> {
  return rows(sql`SELECT issue_id FROM (${scope}) scope ORDER BY issue_id`);
}

// The time parts over the scope as it is now. Every worklog of its issues counts, so the
// scope starts at the epoch. There are no earlier scopes to read a usual workload from.
// Issues in columns of several projects read neither the time per column nor the issues
// waiting in one.
async function timeParts(projectId: number | null, scope: Scope): Promise<CycleTimes> {
  const at = new Date().toISOString();
  const ids = (await issueIds(scope)).map((r) => r.issue_id);
  const range = { at, start: new Date(0).toISOString(), timezone: 'UTC', issueIds: ids };
  return cycleTimes(projectId, range, new Map(), projectId != null);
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

async function readDates(initiativeId: number, visible: number[]) {
  const [found] = await db
    .select({
      startDate: initiative.startDate,
      createdAt: initiative.createdAt,
    })
    .from(initiative)
    .where(eq(initiative.id, initiativeId));
  if (!found) throw new HttpError(404, 'Initiative not found');
  if (visible.length === 0)
    throw new HttpError(403, 'You do not have permission to read work items');
  return found;
}

const initiativeBurnup = (
  initiativeId: number,
  visible: number[],
  found: { startDate: string | null; createdAt: Date },
) =>
  getBurnup(visible, {
    days: burnupDays(found.startDate, found.createdAt),
    initiativeId,
    forecastWeeks: FORECAST_WEEKS,
  });

// The summary and the burnup of the report alone, as a dashboard shows them.
export async function getInitiativeProgress(
  initiativeId: number,
  visible: number[],
): Promise<Pick<InitiativeReport, 'summary' | 'burnup'>> {
  const found = await readDates(initiativeId, visible);
  const [counts, burnup] = await Promise.all([
    summary(SCOPE(initiativeId, visible)),
    initiativeBurnup(initiativeId, visible, found),
  ]);
  return { summary: counts, burnup };
}

export async function getInitiativeReport(
  initiativeId: number,
  visible: number[],
): Promise<InitiativeReport> {
  const found = await readDates(initiativeId, visible);
  const scope = SCOPE(initiativeId, visible);
  // Labels and columns belong to one project: they are read while the issues are in one.
  const held = await rows<{ project_id: number }>(
    sql`SELECT DISTINCT project_id FROM (${scope}) scope`,
  );
  const single = held.length === 1 ? held[0]!.project_id : null;

  const [counts, burnup, byPerson, byLabel, times] = await Promise.all([
    summary(scope),
    initiativeBurnup(initiativeId, visible, found),
    scopePeople(initiativeWith(scope)),
    single != null ? scopeLabels(initiativeWith(scope)) : [],
    timeParts(single, scope),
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
