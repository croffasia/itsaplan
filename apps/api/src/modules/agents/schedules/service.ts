import {
  db,
  agentRun,
  agentSchedule,
  aiAgent,
  integrationCredential,
  projectColumn,
  user,
} from '@repo/db';
import { isEmailIntegrationKey } from '@repo/agent-tools';
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { HttpError, iso, likePattern, rethrowDuplicate } from '#shared/lib';
import { getTeamLimits } from '#shared/limits';
import { isOpenOnlyWork } from '#modules/issues/internal-comments';
import { minCronIntervalSeconds, nextCronRun } from './cron';
import { readEmailBaseline } from './email-baseline';
import { isScheduleSupported, type ScheduleOptions } from './extension';
import { agentWorksInProject, canTriggerAgent, inProject, isTriggerableBy } from '../core/service';
import { contextTokensOf, executionState, rootRunOf } from '../core/run-queue';
import { runOrigin } from '../core/run-initiator';
import { emitRunsCanceled } from '../core/run-finished';
import { runVisibleTo } from '../core/run-visibility';
import { deleteThreadsWhere } from '../core/runtime/memory';
import { runThreadId } from '../core/runtime/thread-ids';

export type AgentScheduleStatus = 'active' | 'paused';
// 'cron', 'status', 'email', or a type an extension adds (./extension).
export type AgentScheduleType = string;

const EMAIL_POLL_INTERVAL_MS = 60_000;

export interface AgentScheduleRow {
  id: number;
  projectId: number;
  agentId: number;
  agentName: string;
  agentImage: string | null;
  name: string;
  type: AgentScheduleType;
  prompt: string;
  // Set on a 'cron' schedule only, as is nextRunAt.
  cron: string | null;
  timezone: 'UTC';
  // Set on a 'status' schedule only.
  columnId: number | null;
  // Set on an 'email' schedule only.
  credentialId: number | null;
  credentialLabel: string | null;
  credentialIntegrationKey: string | null;
  delaySec: number;
  options: ScheduleOptions;
  status: AgentScheduleStatus;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastRunStatus: string | null;
  // Runs that have not been picked up yet — the ones cancelPendingScheduleRuns ends.
  pendingRuns: number;
  // Whether the member reading the schedule may send its agent a task: an 'owner'-scoped
  // runner serves its owner only, and an agent detached from the project takes none.
  canTrigger: boolean;
  supported: boolean;
  createdAt: string;
  updatedAt: string;
}

const columns = {
  id: agentSchedule.id,
  projectId: agentSchedule.projectId,
  agentId: agentSchedule.agentId,
  agentName: user.name,
  agentImage: user.image,
  name: agentSchedule.name,
  type: agentSchedule.type,
  prompt: agentSchedule.prompt,
  cron: agentSchedule.cron,
  timezone: agentSchedule.timezone,
  columnId: agentSchedule.columnId,
  credentialId: agentSchedule.credentialId,
  credentialLabel: integrationCredential.label,
  credentialIntegrationKey: integrationCredential.integrationKey,
  delaySec: agentSchedule.delaySec,
  options: agentSchedule.options,
  status: agentSchedule.status,
  nextRunAt: agentSchedule.nextRunAt,
  lastRunAt: agentSchedule.lastRunAt,
  lastRunStatus: sql<string | null>`(
    select r.status from ${agentRun} r
    where r.schedule_id = ${agentSchedule.id}
    order by r.id desc limit 1
  )`,
  pendingRuns: sql<number>`(
    select count(*)::int from ${agentRun} r
    where r.schedule_id = ${agentSchedule.id}
      and r.status = 'pending' and r.started_at is null
  )`,
  createdAt: agentSchedule.createdAt,
  updatedAt: agentSchedule.updatedAt,
  kind: aiAgent.kind,
  runnerScope: aiAgent.runnerScope,
  ownerUserId: aiAgent.ownerUserId,
  agentInProject: inProject(agentSchedule.projectId),
};

function baseQuery() {
  return db
    .select(columns)
    .from(agentSchedule)
    .innerJoin(aiAgent, eq(aiAgent.id, agentSchedule.agentId))
    .innerJoin(user, eq(user.id, aiAgent.userId))
    .leftJoin(integrationCredential, eq(integrationCredential.id, agentSchedule.credentialId));
}

type SelectedSchedule = Awaited<ReturnType<typeof baseQuery>>[number];

function mapSchedule(row: SelectedSchedule, actorUserId: string): AgentScheduleRow {
  const { kind, runnerScope, ownerUserId, agentInProject, ...schedule } = row;
  return {
    ...schedule,
    timezone: 'UTC',
    status: schedule.status as AgentScheduleStatus,
    nextRunAt: schedule.nextRunAt ? iso(schedule.nextRunAt) : null,
    lastRunAt: schedule.lastRunAt ? iso(schedule.lastRunAt) : null,
    canTrigger: agentInProject && isTriggerableBy({ kind, runnerScope, ownerUserId }, actorUserId),
    supported: isScheduleSupported(schedule),
    createdAt: iso(schedule.createdAt),
    updatedAt: iso(schedule.updatedAt),
  };
}

// What narrows a list of schedules: text in the name or the task, and the types, agents and
// statuses it keeps. A schedule matches any value of a filter and every filter given.
export interface ScheduleFilter {
  search?: string;
  types?: string[];
  agentIds?: number[];
  statuses?: AgentScheduleStatus[];
}

function filterWhere(projectIds: number[], filter: ScheduleFilter): SQL | undefined {
  const term = filter.search?.trim();
  return and(
    inArray(agentSchedule.projectId, projectIds),
    term
      ? or(
          ilike(agentSchedule.name, likePattern(term)),
          ilike(agentSchedule.prompt, likePattern(term)),
        )
      : undefined,
    filter.types?.length ? inArray(agentSchedule.type, filter.types) : undefined,
    filter.agentIds?.length ? inArray(agentSchedule.agentId, filter.agentIds) : undefined,
    filter.statuses?.length ? inArray(agentSchedule.status, filter.statuses) : undefined,
  );
}

// One page of the schedules of the projects given that the filter keeps, newest first, with
// how many it keeps in total.
export async function listAgentSchedules(
  projectIds: number[],
  actorUserId: string,
  window: { limit: number; offset: number },
  filter: ScheduleFilter = {},
): Promise<{ items: AgentScheduleRow[]; total: number }> {
  if (projectIds.length === 0) return { items: [], total: 0 };
  const where = filterWhere(projectIds, filter);
  const [rows, counted] = await Promise.all([
    baseQuery()
      .where(where)
      .orderBy(desc(agentSchedule.id))
      .limit(window.limit)
      .offset(window.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(agentSchedule)
      .where(where),
  ]);
  return {
    items: rows.map((row) => mapSchedule(row, actorUserId)),
    total: counted[0]?.count ?? 0,
  };
}

// The agents of the schedules of the projects given, by name.
export async function scheduleAgents(projectIds: number[]) {
  if (projectIds.length === 0) return [];
  return db
    .selectDistinct({ id: aiAgent.id, name: user.name, image: user.image })
    .from(agentSchedule)
    .innerJoin(aiAgent, eq(aiAgent.id, agentSchedule.agentId))
    .innerJoin(user, eq(user.id, aiAgent.userId))
    .where(inArray(agentSchedule.projectId, projectIds))
    .orderBy(asc(user.name), asc(aiAgent.id));
}

// Every schedule of the project, newest first. Not exposed over HTTP — a project copy
// carries all of them over.
export async function listAllAgentSchedules(
  projectId: number,
  actorUserId: string,
): Promise<AgentScheduleRow[]> {
  const rows = await baseQuery()
    .where(eq(agentSchedule.projectId, projectId))
    .orderBy(desc(agentSchedule.id));
  return rows.map((row) => mapSchedule(row, actorUserId));
}

export async function getAgentSchedule(
  projectId: number,
  scheduleId: number,
  actorUserId: string,
): Promise<AgentScheduleRow | null> {
  const rows = await baseQuery().where(
    and(eq(agentSchedule.projectId, projectId), eq(agentSchedule.id, scheduleId)),
  );
  return rows[0] ? mapSchedule(rows[0], actorUserId) : null;
}

// A schedule is a trigger like a mention, so it obeys the same rule: an agent scoped
// to its owner takes tasks from that member only, otherwise anyone in the project
// could send a task to someone else's runner.
async function assertTriggerable(agentId: number, actorUserId: string): Promise<void> {
  if (!(await canTriggerAgent(agentId, actorUserId))) {
    throw new HttpError(403, 'This agent only takes tasks from its owner');
  }
}

// Refuses a cron that fires more often than the workspace's floor allows.
async function assertScheduleInterval(teamId: number, cron: string): Promise<void> {
  const { minScheduleIntervalSeconds } = await getTeamLimits(teamId);
  if (minScheduleIntervalSeconds === 0) return;
  if (minCronIntervalSeconds(cron) < minScheduleIntervalSeconds) {
    const minutes = Math.ceil(minScheduleIntervalSeconds / 60);
    throw new HttpError(400, `A schedule runs at most once every ${minutes} minutes`);
  }
}

// What starts the schedule's runs, as its columns store it.
interface ScheduleTrigger {
  prompt: string;
  cron: string | null;
  nextRunAt: Date | null;
  columnId: number | null;
  credentialId: number | null;
  emailUidValidity: string | null;
  emailLastUid: number | null;
  emailNextCheckAt: Date | null;
  delaySec: number;
}

interface ScheduleTriggerInput {
  prompt?: string;
  cron?: string;
  columnId?: number;
  credentialId?: number;
  delaySec?: number;
}

export function requiredText(value: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new HttpError(400, `${field} is required`);
  return trimmed;
}

async function assertProjectColumn(projectId: number, columnId: number): Promise<void> {
  const [row] = await db
    .select({ id: projectColumn.id })
    .from(projectColumn)
    .where(and(eq(projectColumn.id, columnId), eq(projectColumn.projectId, projectId)));
  if (!row) throw new HttpError(400, 'Select a column of this project');
}

async function assertTeamEmailCredential(teamId: number, credentialId: number): Promise<void> {
  const [row] = await db
    .select({
      id: integrationCredential.id,
      integrationKey: integrationCredential.integrationKey,
    })
    .from(integrationCredential)
    .where(
      and(eq(integrationCredential.id, credentialId), eq(integrationCredential.teamId, teamId)),
    );
  if (!row || !isEmailIntegrationKey(row.integrationKey)) {
    throw new HttpError(400, 'Select an email integration of this team');
  }
}

async function emailWatermarkFor(
  credentialId: number,
  teamId: number,
): Promise<Pick<ScheduleTrigger, 'emailUidValidity' | 'emailLastUid' | 'emailNextCheckAt'>> {
  const baseline = await readEmailBaseline(credentialId, teamId);
  if (baseline) {
    return {
      emailUidValidity: baseline.uidValidity,
      emailLastUid: baseline.lastUid,
      emailNextCheckAt: new Date(Date.now() + EMAIL_POLL_INTERVAL_MS),
    };
  }
  return { emailUidValidity: null, emailLastUid: null, emailNextCheckAt: new Date() };
}

// Checks the fields of the given type that a write sets, and returns them as stored. A
// field of another type is refused rather than ignored, so a caller that mixes them up
// learns it. An extension's type takes the fields of a 'status' one but the column.
export async function scheduleTriggerFields(
  project: { id: number; teamId: number },
  type: AgentScheduleType,
  input: ScheduleTriggerInput,
): Promise<Partial<ScheduleTrigger>> {
  if (type === 'cron') {
    if (
      input.columnId !== undefined ||
      input.delaySec !== undefined ||
      input.credentialId !== undefined
    ) {
      throw new HttpError(400, 'A cron schedule takes no column, credential or delay');
    }
    const out: Partial<ScheduleTrigger> = {};
    if (input.prompt !== undefined) out.prompt = requiredText(input.prompt, 'Task');
    if (input.cron !== undefined) {
      const cron = input.cron.trim();
      await assertScheduleInterval(project.teamId, cron);
      out.cron = cron;
      out.nextRunAt = nextCronRun(cron);
    }
    return out;
  }
  if (input.cron !== undefined) throw new HttpError(400, 'Only a cron schedule takes a cron');
  if (type === 'email') {
    if (input.columnId !== undefined || input.delaySec !== undefined) {
      throw new HttpError(400, 'An email schedule takes no column and no delay');
    }
    const out: Partial<ScheduleTrigger> = {};
    if (input.prompt !== undefined) out.prompt = input.prompt.trim();
    if (input.credentialId !== undefined) {
      await assertTeamEmailCredential(project.teamId, input.credentialId);
      out.credentialId = input.credentialId;
    }
    return out;
  }
  if (input.credentialId !== undefined) {
    throw new HttpError(400, 'Only an email schedule takes an email integration');
  }
  const out: Partial<ScheduleTrigger> = {};
  if (input.prompt !== undefined) out.prompt = input.prompt.trim();
  if (input.columnId !== undefined) {
    if (type !== 'status') throw new HttpError(400, 'Only a status schedule takes a column');
    await assertProjectColumn(project.id, input.columnId);
    out.columnId = input.columnId;
  }
  if (input.delaySec !== undefined) out.delaySec = input.delaySec;
  return out;
}

// The trigger of a new schedule: the fields its type requires, with the rest left empty.
export async function newScheduleTrigger(
  project: { id: number; teamId: number },
  type: AgentScheduleType,
  input: ScheduleTriggerInput,
): Promise<ScheduleTrigger> {
  if (type === 'cron') {
    if (input.prompt === undefined) throw new HttpError(400, 'Task is required');
    if (input.cron === undefined) throw new HttpError(400, 'Cron is required');
  } else if (type === 'status' && input.columnId === undefined) {
    throw new HttpError(400, 'Column is required');
  } else if (type === 'email' && input.credentialId === undefined) {
    throw new HttpError(400, 'Email integration is required');
  }
  const fields = await scheduleTriggerFields(project, type, input);
  return {
    prompt: fields.prompt ?? '',
    cron: fields.cron ?? null,
    nextRunAt: fields.nextRunAt ?? null,
    columnId: fields.columnId ?? null,
    credentialId: fields.credentialId ?? null,
    emailUidValidity: fields.emailUidValidity ?? null,
    emailLastUid: fields.emailLastUid ?? null,
    emailNextCheckAt: fields.emailNextCheckAt ?? null,
    delaySec: fields.delaySec ?? 0,
  };
}

export async function createAgentSchedule(
  input: {
    projectId: number;
    teamId?: number;
    agentId: number;
    actorUserId: string;
    name: string;
    type: AgentScheduleType;
    status: AgentScheduleStatus;
    options: ScheduleOptions;
  } & ScheduleTrigger,
): Promise<AgentScheduleRow | null> {
  if (!(await agentWorksInProject(input.agentId, input.projectId))) return null;
  await assertTriggerable(input.agentId, input.actorUserId);
  let watermark = {
    emailUidValidity: input.emailUidValidity,
    emailLastUid: input.emailLastUid,
    emailNextCheckAt: input.emailNextCheckAt,
  };
  if (input.type === 'email') {
    if (input.status === 'paused') {
      watermark = { emailUidValidity: null, emailLastUid: null, emailNextCheckAt: null };
    } else if (input.credentialId != null && input.teamId != null) {
      watermark = await emailWatermarkFor(input.credentialId, input.teamId);
    }
  }
  const [row] = await db
    .insert(agentSchedule)
    .values({
      agentId: input.agentId,
      projectId: input.projectId,
      name: input.name,
      type: input.type,
      prompt: input.prompt,
      cron: input.cron,
      timezone: 'UTC',
      columnId: input.columnId,
      credentialId: input.credentialId,
      emailUidValidity: watermark.emailUidValidity,
      emailLastUid: watermark.emailLastUid,
      emailNextCheckAt: watermark.emailNextCheckAt,
      delaySec: input.delaySec,
      options: input.options,
      status: input.status,
      nextRunAt: input.nextRunAt,
    })
    .returning({ id: agentSchedule.id })
    .catch((err) => rethrowDuplicate(err, 'schedule for this agent'));
  return getAgentSchedule(input.projectId, row.id, input.actorUserId);
}

export async function updateAgentSchedule(
  projectId: number,
  scheduleId: number,
  patch: Partial<ScheduleTrigger> & {
    agentId?: number;
    name?: string;
    options?: ScheduleOptions;
    status?: AgentScheduleStatus;
  },
  actorUserId: string,
  teamId?: number,
): Promise<AgentScheduleRow | null> {
  const current = await getAgentSchedule(projectId, scheduleId, actorUserId);
  if (!current) return null;
  if (patch.agentId !== undefined) {
    if (!(await agentWorksInProject(patch.agentId, projectId))) return null;
    await assertTriggerable(patch.agentId, actorUserId);
  }
  const updates = { ...patch };
  if (current.type === 'email') {
    const credentialChanged =
      updates.credentialId != null && updates.credentialId !== current.credentialId;
    // A trigger is not polled while it is paused or its agent is out of the project.
    const held =
      current.status === 'paused' ||
      (patch.agentId !== undefined && !(await agentWorksInProject(current.agentId, projectId)));
    if ((updates.status ?? current.status) === 'paused') {
      Object.assign(updates, {
        emailUidValidity: null,
        emailLastUid: null,
        emailNextCheckAt: null,
      });
    } else if ((held || credentialChanged) && teamId != null) {
      const credentialId = updates.credentialId ?? current.credentialId;
      if (credentialId != null) {
        Object.assign(updates, await emailWatermarkFor(credentialId, teamId));
      }
    }
  }
  await db
    .update(agentSchedule)
    .set({ ...updates, updatedAt: new Date() })
    .where(eq(agentSchedule.id, scheduleId))
    .catch((err) => rethrowDuplicate(err, 'schedule for this agent'));
  return getAgentSchedule(projectId, scheduleId, actorUserId);
}

// Deletes a schedule and the conversation threads its runs shared, one per agent that
// ran it, which live outside the database cascades (see ../core/runtime/memory).
export async function deleteAgentSchedule(
  projectId: number,
  scheduleId: number,
  actorUserId: string,
): Promise<boolean> {
  const current = await getAgentSchedule(projectId, scheduleId, actorUserId);
  if (!current) return false;
  await db.transaction(async (tx) => {
    await tx.delete(agentSchedule).where(eq(agentSchedule.id, scheduleId));
    await deleteThreadsWhere(tx, 'scheduleId', [scheduleId]);
  });
  return true;
}

export async function enqueueManualScheduleRun(
  projectId: number,
  scheduleId: number,
  actorUserId: string,
): Promise<number | null> {
  const schedule = await getAgentSchedule(projectId, scheduleId, actorUserId);
  if (!schedule) return null;
  if (schedule.type !== 'cron') {
    throw new HttpError(400, 'Only a cron schedule runs on demand');
  }
  await assertTriggerable(schedule.agentId, actorUserId);
  if (!(await agentWorksInProject(schedule.agentId, projectId))) {
    throw new HttpError(409, 'The agent no longer works in this project');
  }
  const { startedByUserId, parentRunId } = await runOrigin(actorUserId);
  const openOnly = await isOpenOnlyWork();
  const [run] = await db
    .insert(agentRun)
    .values({
      agentId: schedule.agentId,
      projectId,
      scheduleId,
      trigger: 'manual',
      threadId: runThreadId({ agentId: schedule.agentId, projectId, scheduleId, openOnly }),
      openOnly,
      startedByUserId,
      parentRunId,
      rootRunId: rootRunOf(parentRunId),
      prompt: schedule.prompt,
    })
    .returning({ id: agentRun.id });
  return run.id;
}

// Ends runs that no worker or runner has picked up yet: a claim stamps started_at, and
// a run already being executed has to finish on its own. 'canceled' is terminal — every
// claim, retry, and result path filters on 'pending'. Null when the schedule is not in
// the project, otherwise how many runs were ended.
export async function cancelPendingScheduleRuns(
  projectId: number,
  scheduleId: number,
  actorUserId: string,
  runId?: number,
): Promise<number | null> {
  const schedule = await getAgentSchedule(projectId, scheduleId, actorUserId);
  if (!schedule) return null;
  await assertTriggerable(schedule.agentId, actorUserId);
  const rows = await db
    .update(agentRun)
    .set({
      status: 'canceled',
      canceledByUserId: actorUserId,
      executionStartedAt: null,
      finishedAt: new Date(),
    })
    .where(
      and(
        eq(agentRun.scheduleId, scheduleId),
        eq(agentRun.status, 'pending'),
        isNull(agentRun.startedAt),
        // One run is addressed only while the actor may see it, as the run list shows it.
        runId != null ? and(eq(agentRun.id, runId), await runVisibleTo(actorUserId)) : undefined,
      ),
    )
    .returning({ id: agentRun.id });
  await emitRunsCanceled(
    rows.map((row) => row.id),
    actorUserId,
  );
  return rows.length;
}

export interface ScheduleRunRow {
  kind: string;
  id: number;
  status: string;
  executionState: 'queued' | 'running' | 'success' | 'failed' | 'canceled';
  trigger: string;
  prompt: string;
  attempts: number;
  lastError: string | null;
  output: string | null;
  // What the last model call of the run read and wrote. Absent for a run that finished
  // before this was recorded and for one whose agent reports no counts.
  contextTokens?: number;
  scheduledFor: string | null;
  startedAt: string | null;
  receivedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export async function listScheduleRuns(
  projectId: number,
  scheduleId: number,
  actorUserId: string,
): Promise<ScheduleRunRow[] | null> {
  const schedule = await getAgentSchedule(projectId, scheduleId, actorUserId);
  if (!schedule) return null;
  const rows = await db
    .select({ ...getTableColumns(agentRun), executionState, kind: aiAgent.kind })
    .from(agentRun)
    .innerJoin(aiAgent, eq(aiAgent.id, agentRun.agentId))
    .where(and(eq(agentRun.scheduleId, scheduleId), await runVisibleTo(actorUserId)))
    .orderBy(desc(agentRun.id))
    .limit(50);
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    status: row.status,
    executionState: row.executionState,
    trigger: row.trigger,
    prompt: row.prompt,
    attempts: row.attempts,
    lastError: row.lastError,
    output: row.output,
    ...contextTokensOf(row),
    scheduledFor: row.scheduledFor ? iso(row.scheduledFor) : null,
    startedAt: row.startedAt ? iso(row.startedAt) : null,
    receivedAt: row.receivedAt ? iso(row.receivedAt) : null,
    finishedAt: row.finishedAt ? iso(row.finishedAt) : null,
    createdAt: iso(row.createdAt),
  }));
}
