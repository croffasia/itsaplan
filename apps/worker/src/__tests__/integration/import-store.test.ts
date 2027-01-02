import { describe, it, expect, afterEach } from 'bun:test';
import { randomUUID } from 'node:crypto';
import {
  db,
  userPreference,
  team,
  workspace,
  project,
  projectColumn,
  cycle,
  issue,
  issueStatus,
  issueCycle,
  issueAttachment,
  issueLink,
  issueLabel,
  label,
  initiative,
  initiativeAttachment,
  importJob,
  user,
  getStorageSettings,
  setSetting,
  STORAGE_SETTING_KEY,
  type StorageSettings,
  projectTeamId,
  projectWorkspaceId,
} from '@repo/db';
import { eq, inArray } from 'drizzle-orm';
import { encryptSecret } from '@repo/crypto';
import { getObject } from '@repo/storage';
import { importSourceNames, readerForJob, sourceProjectKeyForJob } from '../../import-sources';
import { MAX_ATTEMPTS, tickErrorOutcome } from '../../import-retry';
import { SourceRateLimitedError } from '../../reader';
import { PlaneReader } from '../../plane-adapter';
import {
  claimDueImportJobs,
  completeImportJob,
  failImportJob,
  saveImportJobCursor,
  decryptImportCredential,
  createLocalStateAndRecord,
  createLocalCycleAndRecord,
  createLocalIssueAndRecord,
  createLocalAttachmentAndRecord,
  createLocalLabel,
  setIssueLabels,
  importedAttachmentPaths,
  createIssueLink,
  findImportRecord,
  retryImportJobLater,
  saveImportJobSourceProject,
  AttachmentRejectedError,
  setIssueParentIfUnset,
  type NewLocalIssue,
} from '../../import-store';
import { ImportLogBuffer } from '../../import-log';

const log = new ImportLogBuffer();

// Nothing here calls resetDb (the worker has no api to reset for), so every
// helper below makes its own isolated team/project/user with a random key,
// matching notification-send.test.ts's own convention.

async function makeProject(): Promise<{ projectId: number; columnId: number; userId: string }> {
  const [ws] = await db
    .insert(workspace)
    .values({ name: 'Importers', slug: `importers-${crypto.randomUUID()}` })
    .returning({ id: workspace.id });
  const [teamRow] = await db
    .insert(team)
    .values({ workspaceId: ws!.id, name: 'Importers' })
    .returning({ id: team.id });
  const [projectRow] = await db
    .insert(project)
    .values({ teamId: teamRow!.id, key: randomUUID().slice(0, 8), name: 'Imported' })
    .returning({ id: project.id });
  const [columnRow] = await db
    .insert(projectColumn)
    .values({ projectId: projectRow!.id, name: 'Backlog', position: 1 })
    .returning({ id: projectColumn.id });
  const userId = randomUUID();
  await db.insert(user).values({ id: userId, name: 'Importer', email: `${userId}@example.test` });
  return { projectId: projectRow!.id, columnId: columnRow!.id, userId };
}

async function makeImportJob(projectId: number, userId: string): Promise<number> {
  const [row] = await db
    .insert(importJob)
    .values({ projectId, createdByUserId: userId, source: 'plane' })
    .returning({ id: importJob.id });
  return row!.id;
}

async function makeIssue(projectId: number, columnId: number, title = 'Task'): Promise<number> {
  const [row] = await db
    .insert(issue)
    .values({ projectId, columnId, sequenceNumber: Math.floor(Math.random() * 1_000_000), title })
    .returning({ id: issue.id });
  return row!.id;
}

function newIssue(projectId: number, columnId: number, title: string): NewLocalIssue {
  return {
    projectId,
    columnId,
    cycleId: null,
    parentId: null,
    assigneeUserId: null,
    title,
    description: '',
    priority: null,
    startDate: null,
    dueDate: null,
  };
}

describe('claimDueImportJobs', () => {
  it('claims a due pending job, bumps attempts, and clears a stale last_error', async () => {
    const { projectId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);
    await db
      .update(importJob)
      .set({ attempts: 3, lastError: 'rate limited', nextAttemptAt: new Date(Date.now() - 1000) })
      .where(eq(importJob.id, jobId));

    // A large limit, not 1: other due jobs can be sitting in the shared test
    // database from earlier runs of this same suite (nothing here truncates
    // import_job between runs), and claimDueImportJobs orders by next_attempt_at
    // with no per-test scope to filter on.
    const claimed = await claimDueImportJobs(importSourceNames(), 1000);
    const job = claimed.find((j) => j.id === jobId);

    expect(job).toBeDefined();
    expect(job!.attempts).toBe(4);
    const [row] = await db.select().from(importJob).where(eq(importJob.id, jobId));
    expect(row!.lastError).toBeNull();
    expect(row!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('gives the job the time zone of who started it, UTC when they saved none', async () => {
    const saved = await makeProject();
    await db.insert(userPreference).values({ userId: saved.userId, timezone: 'Asia/Tokyo' });
    const unsaved = await makeProject();
    const savedJob = await makeImportJob(saved.projectId, saved.userId);
    const unsavedJob = await makeImportJob(unsaved.projectId, unsaved.userId);

    const claimed = await claimDueImportJobs(importSourceNames(), 1000);
    expect(claimed.find((j) => j.id === savedJob)!.timezone).toBe('Asia/Tokyo');
    expect(claimed.find((j) => j.id === unsavedJob)!.timezone).toBe('UTC');
  });

  it('leaves a job of a source this build does not read to a worker that reads it', async () => {
    const { projectId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);
    await db
      .update(importJob)
      .set({ source: 'elsewhere', nextAttemptAt: new Date(Date.now() - 1000) })
      .where(eq(importJob.id, jobId));

    expect((await claimDueImportJobs(['plane'], 1000)).some((j) => j.id === jobId)).toBe(false);
    expect((await claimDueImportJobs(['elsewhere'], 1000)).some((j) => j.id === jobId)).toBe(true);
  });

  it('does not claim a job whose next attempt is still in the future', async () => {
    const { projectId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);
    await db
      .update(importJob)
      .set({ nextAttemptAt: new Date(Date.now() + 60_000) })
      .where(eq(importJob.id, jobId));

    const claimed = await claimDueImportJobs(importSourceNames(), 50);
    expect(claimed.some((j) => j.id === jobId)).toBe(false);
  });

  it('does not claim a paused job', async () => {
    const { projectId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);
    await db
      .update(importJob)
      .set({ status: 'paused', nextAttemptAt: new Date(Date.now() - 1000) })
      .where(eq(importJob.id, jobId));

    const claimed = await claimDueImportJobs(importSourceNames(), 50);
    expect(claimed.some((j) => j.id === jobId)).toBe(false);
  });
});

describe('import_job source', () => {
  it('accepts a Linear job and claims it with its source', async () => {
    const { projectId, userId } = await makeProject();
    const [row] = await db
      .insert(importJob)
      .values({
        projectId,
        createdByUserId: userId,
        source: 'linear',
        config: { teamId: 'team-1', teamKey: 'ATO', projectFilter: 'none', projectId: null },
        nextAttemptAt: new Date(Date.now() - 1000),
      })
      .returning({ id: importJob.id });

    const job = (await claimDueImportJobs(importSourceNames(), 1000)).find((j) => j.id === row!.id);

    expect(job?.source).toBe('linear');
  });

  it('stores a source the core has no adapter for, which a build can register', async () => {
    const { projectId, userId } = await makeProject();
    const [row] = await db
      .insert(importJob)
      .values({ projectId, createdByUserId: userId, source: 'jira', status: 'paused' })
      .returning({ source: importJob.source });
    expect(row!.source).toBe('jira');
  });
});

async function claimJob(jobId: number): Promise<number> {
  await db
    .update(importJob)
    .set({ nextAttemptAt: new Date(Date.now() - 1000) })
    .where(eq(importJob.id, jobId));
  const claimed = await claimDueImportJobs(importSourceNames(), 1000);
  return claimed.find((j) => j.id === jobId)!.attempts;
}

async function attemptsOf(jobId: number): Promise<number> {
  const [row] = await db.select().from(importJob).where(eq(importJob.id, jobId));
  return row!.attempts;
}

describe('saveImportJobSourceProject', () => {
  async function saved(name: string, url: string | null) {
    const { projectId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);
    await saveImportJobSourceProject(jobId, { name, url });
    const [row] = await db.select().from(importJob).where(eq(importJob.id, jobId));
    return { name: row!.sourceProjectName, url: row!.sourceProjectUrl };
  }

  it('keeps the name and an http(s) address', async () => {
    expect(await saved('  Mobile App ', 'https://acme.atlassian.net/browse/MOB')).toEqual({
      name: 'Mobile App',
      url: 'https://acme.atlassian.net/browse/MOB',
    });
  });

  it('drops an address the card could not link safely', async () => {
    expect((await saved('Board', 'javascript:alert(1)')).url).toBeNull();
    expect((await saved('Board', 'not a url')).url).toBeNull();
  });

  it('cuts a long name and stores none for a blank one', async () => {
    expect((await saved('x'.repeat(500), null)).name).toHaveLength(200);
    expect((await saved('   ', null)).name).toBeNull();
  });
});

describe('an import tick finishing after a user action', () => {
  for (const outcome of ['success', 'failure'] as const) {
    it(`keeps a paused job resumable after a late ${outcome}`, async () => {
      const { projectId, userId } = await makeProject();
      const id = await makeImportJob(projectId, userId);
      const attempts = await claimJob(id);
      const paused = {
        status: 'paused',
        credentialCiphertext: 'ciphertext',
        credentialIv: 'iv',
        credentialAuthTag: 'tag',
      };
      await db.update(importJob).set(paused).where(eq(importJob.id, id));

      if (outcome === 'success') await completeImportJob(id);
      else await failImportJob({ id, attempts }, 'Out of retries');

      const [row] = await db.select().from(importJob).where(eq(importJob.id, id));
      expect(row).toMatchObject({ ...paused, lastError: null });
    });
  }

  it('clears the credential on a failure of the current attempt', async () => {
    const { projectId, userId } = await makeProject();
    const id = await makeImportJob(projectId, userId);
    await db
      .update(importJob)
      .set({ credentialCiphertext: 'ciphertext' })
      .where(eq(importJob.id, id));
    const attempts = await claimJob(id);
    expect(await failImportJob({ id, attempts }, 'Fatal error')).toBe(true);
    const [row] = await db.select().from(importJob).where(eq(importJob.id, id));
    expect(row).toMatchObject({
      status: 'failed',
      lastError: 'Fatal error',
      credentialCiphertext: null,
    });
  });

  it('rejects a final failure from before pause and resume reset the retry count', async () => {
    const { projectId, userId } = await makeProject();
    const id = await makeImportJob(projectId, userId);
    await db
      .update(importJob)
      .set({ attempts: MAX_ATTEMPTS - 1, credentialCiphertext: 'ciphertext' })
      .where(eq(importJob.id, id));
    const attempts = await claimJob(id);
    expect(attempts).toBe(MAX_ATTEMPTS);
    await db.update(importJob).set({ status: 'paused' }).where(eq(importJob.id, id));
    await db.update(importJob).set({ status: 'pending', attempts: 0 }).where(eq(importJob.id, id));

    expect(await failImportJob({ id, attempts }, 'Out of retries')).toBe(false);
    const [row] = await db.select().from(importJob).where(eq(importJob.id, id));
    expect(row).toMatchObject({
      status: 'pending',
      attempts: 0,
      credentialCiphertext: 'ciphertext',
    });
  });

  it('keeps cancellation intact when a late tick saves progress, retries or fails', async () => {
    const { projectId, userId } = await makeProject();
    const id = await makeImportJob(projectId, userId);
    const job = (await claimDueImportJobs(importSourceNames(), 1000)).find((j) => j.id === id)!;
    const [canceled] = await db
      .update(importJob)
      .set({ status: 'failed', lastError: 'Canceled' })
      .where(eq(importJob.id, id))
      .returning();

    expect(await saveImportJobCursor(job, { page: 2 })).toBe(false);
    expect(await retryImportJobLater(id, 1000, 'rate limited', false)).toBe(false);
    expect(await failImportJob(job, 'Out of retries')).toBe(false);
    expect(await completeImportJob(id)).toBe(false);

    const [row] = await db.select().from(importJob).where(eq(importJob.id, id));
    expect(row).toEqual(canceled);
  });
});

describe('retryImportJobLater', () => {
  it('undoes the claim bump when the tick does not count as an attempt', async () => {
    const { projectId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);

    expect(await claimJob(jobId)).toBe(1);
    await retryImportJobLater(jobId, 1000, 'rate limited', false);
    expect(await attemptsOf(jobId)).toBe(0);

    expect(await claimJob(jobId)).toBe(1);
    await retryImportJobLater(jobId, 1000, 'HTTP 502', true);
    expect(await attemptsOf(jobId)).toBe(1);
  });

  it('never takes attempts below zero', async () => {
    const { projectId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);

    await retryImportJobLater(jobId, 1000, 'rate limited', false);
    expect(await attemptsOf(jobId)).toBe(0);
  });

  it('keeps a rate-limited run from exhausting the attempt limit', async () => {
    const { projectId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);

    for (let i = 0; i < 10; i++) {
      const attempts = await claimJob(jobId);
      const outcome = tickErrorOutcome(new SourceRateLimitedError(1000), attempts);
      if (outcome.action !== 'retry') throw new Error('rate limit must retry');
      await retryImportJobLater(jobId, outcome.delayMs, outcome.lastError, outcome.countsAsAttempt);
    }
    expect(await attemptsOf(jobId)).toBe(0);

    const attempts = await claimJob(jobId);
    expect(tickErrorOutcome(new Error('HTTP 502'), attempts).action).toBe('retry');
  });
});

describe('decryptImportCredential', () => {
  it('resumes a Plane job the api created, mid-phase, with the same reader and key', async () => {
    const { projectId, userId } = await makeProject();
    const credential = {
      baseUrl: 'https://plane.example.test',
      workspaceSlug: 'acme',
      apiKey: 'plane-api-key',
    };
    const encrypted = encryptSecret(JSON.stringify(credential));
    const [row] = await db
      .insert(importJob)
      .values({
        projectId,
        createdByUserId: userId,
        source: 'plane',
        phase: 'create',
        config: {
          planeProjectId: 'project-1',
          planeProjectKey: 'ROOMS',
          unmatchedUserPolicy: 'unassigned',
        },
        cursor: { lastRecordId: 41 },
        credentialCiphertext: encrypted.ciphertext,
        credentialIv: encrypted.iv,
        credentialAuthTag: encrypted.authTag,
        nextAttemptAt: new Date(Date.now() - 1000),
      })
      .returning({ id: importJob.id });

    const job = (await claimDueImportJobs(importSourceNames(), 1000)).find((j) => j.id === row!.id);

    expect(job).toMatchObject({ source: 'plane', phase: 'create', cursor: { lastRecordId: 41 } });
    const decrypted = decryptImportCredential(job!);
    expect(decrypted).toEqual(credential);
    expect(readerForJob(job!, decrypted, log)).toBeInstanceOf(PlaneReader);
    expect(sourceProjectKeyForJob(job!)).toBe('ROOMS');
  });
});

describe('createLocalStateAndRecord', () => {
  it('creates a new column and records the mapping', async () => {
    const { projectId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);

    const columnId = await createLocalStateAndRecord(jobId, 'plane-state-1', projectId, {
      sourceId: 'plane-state-1',
      name: 'In Review',
      category: 'started',
    });

    const [row] = await db.select().from(projectColumn).where(eq(projectColumn.id, columnId));
    expect(row?.name).toBe('In Review');
    expect(row?.stateType).toBe('started');
    expect(await findImportRecord(jobId, 'state', 'plane-state-1')).toEqual({ localId: columnId });
  });

  it('reuses an existing column by name without changing its hand-configured state type', async () => {
    const { projectId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);
    const [existing] = await db
      .insert(projectColumn)
      .values({ projectId, name: 'Done', stateType: 'completed', position: 2 })
      .returning({ id: projectColumn.id });

    const columnId = await createLocalStateAndRecord(jobId, 'plane-state-2', projectId, {
      sourceId: 'plane-state-2',
      name: 'Done',
      category: 'canceled',
    });

    expect(columnId).toBe(existing!.id);
    const [row] = await db.select().from(projectColumn).where(eq(projectColumn.id, columnId));
    expect(row?.stateType).toBe('completed');
  });
});

describe('createLocalCycleAndRecord', () => {
  const sprint = (name: string) => ({
    sourceId: `plane-cycle-${randomUUID()}`,
    name,
    startDate: '2024-03-04',
    endDate: '2024-03-15',
  });

  it('creates a cycle of the project, then reuses it by name', async () => {
    const { projectId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);
    const made = await createLocalCycleAndRecord(jobId, 'plane-cycle-1', projectId, sprint('S1'));
    const again = await createLocalCycleAndRecord(jobId, 'plane-cycle-2', projectId, sprint('S1'));
    expect(again).toEqual(made);
    const [row] = await db.select().from(cycle).where(eq(cycle.id, made!.id));
    expect(row).toMatchObject({ projectId, teamId: null, name: 'S1' });
  });

  it("runs in the team's time zone, which its issues join it in", async () => {
    const { projectId, userId, columnId } = await makeProject();
    const teamId = await projectTeamId(projectId);
    await db.update(team).set({ timezone: 'America/New_York' }).where(eq(team.id, teamId!));
    const jobId = await makeImportJob(projectId, userId);
    const made = await createLocalCycleAndRecord(jobId, 'c1', projectId, sprint('S1'));
    const [row] = await db.select().from(cycle).where(eq(cycle.id, made!.id));
    expect(row!.timezone).toBe('America/New_York');

    const issueId = await createLocalIssueAndRecord(jobId, 'i1', 'ROOMS-1', {
      ...newIssue(projectId, columnId, 'Made before the start'),
      cycleId: made!.id,
      createdAt: '2024-03-01T09:30:00.000Z',
    });
    const [joined] = await db.select().from(issueCycle).where(eq(issueCycle.issueId, issueId));
    expect(joined!.enteredAt).toEqual(new Date('2024-03-04T05:00:00.000Z'));

    const before = Date.now() - 60_000;
    const lateId = await createLocalIssueAndRecord(jobId, 'i2', 'ROOMS-2', {
      ...newIssue(projectId, columnId, 'Made after the end'),
      cycleId: made!.id,
      createdAt: '2024-06-01T09:30:00.000Z',
    });
    const [late] = await db.select().from(issueCycle).where(eq(issueCycle.issueId, lateId));
    expect(late!.enteredAt.getTime()).toBeGreaterThan(before);
  });

  it('joins a cycle the project already runs in those days, up to the day it was finished', async () => {
    const { projectId, userId } = await makeProject();
    const [own] = await db
      .insert(cycle)
      .values({ projectId, name: 'Own', startDate: '2024-03-01', endDate: '2024-03-10' })
      .returning({ id: cycle.id });
    const jobId = await makeImportJob(projectId, userId);

    expect(await createLocalCycleAndRecord(jobId, 'c1', projectId, sprint('S1'))).toEqual({
      id: own!.id,
      parallelTo: 'Own',
    });
    expect((await findImportRecord(jobId, 'cycle', 'c1'))!.localId).toBe(own!.id);

    await db
      .update(cycle)
      .set({ completedAt: new Date('2024-03-04T12:00:00Z') })
      .where(eq(cycle.id, own!.id));
    const made = await createLocalCycleAndRecord(jobId, 'c2', projectId, sprint('S2'));
    expect(made).toMatchObject({ parallelTo: null });
    const [row] = await db.select().from(cycle).where(eq(cycle.id, made!.id));
    expect(row).toMatchObject({ startDate: '2024-03-04', endDate: '2024-03-15' });
  });

  it("joins the team's unfinished cycle of the same name and creates none in team mode", async () => {
    const { projectId, userId } = await makeProject();
    const teamId = await projectTeamId(projectId);
    await db.update(team).set({ teamCycles: true }).where(eq(team.id, teamId!));
    const [running] = await db
      .insert(cycle)
      .values({ teamId, name: 'Now', startDate: '2024-01-01', endDate: '2999-12-31' })
      .returning({ id: cycle.id });
    await db
      .insert(cycle)
      .values({ teamId, name: 'Past', startDate: '2024-01-01', endDate: '2024-01-14' });
    const jobId = await makeImportJob(projectId, userId);

    expect(
      await createLocalCycleAndRecord(jobId, 'plane-cycle-3', projectId, sprint('Now')),
    ).toEqual({ id: running!.id, parallelTo: null });
    expect(await createLocalCycleAndRecord(jobId, 'plane-cycle-4', projectId, sprint('Past'))).toBe(
      null,
    );
    expect(await createLocalCycleAndRecord(jobId, 'plane-cycle-5', projectId, sprint('New'))).toBe(
      null,
    );
    expect(await db.$count(cycle, eq(cycle.teamId, teamId!))).toBe(2);
    expect(await db.$count(cycle, eq(cycle.projectId, projectId))).toBe(0);
    expect(await findImportRecord(jobId, 'cycle', 'plane-cycle-5')).toBeNull();
  });
});

describe('createIssueLink', () => {
  it('drops the second insert of a pair that already exists', async () => {
    const { projectId, columnId } = await makeProject();
    const a = await makeIssue(projectId, columnId, 'A');
    const b = await makeIssue(projectId, columnId, 'B');

    // Linear returns a "related" relation from both issues, so Link sees the
    // pair once from each side.
    await createIssueLink(projectId, a, b, 'relates');
    await createIssueLink(projectId, b, a, 'relates');

    const rows = await db.select().from(issueLink).where(eq(issueLink.sourceIssueId, a));
    expect(rows).toHaveLength(1);
  });
});

describe('createLocalIssueAndRecord', () => {
  it('creates a new issue with a sequence number and records the mapping', async () => {
    const { projectId, columnId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);

    const issueId = await createLocalIssueAndRecord(jobId, 'plane-issue-1', 'ROOMS-1', {
      projectId,
      columnId,
      cycleId: null,
      parentId: null,
      assigneeUserId: null,
      title: 'Fix the leak',
      description: '',
      priority: null,
      startDate: null,
      dueDate: null,
    });

    const [row] = await db.select().from(issue).where(eq(issue.id, issueId));
    expect(row?.title).toBe('Fix the leak');
    expect(await findImportRecord(jobId, 'issue', 'plane-issue-1')).toEqual({ localId: issueId });
  });

  it('reuses an issue that already has the same title instead of duplicating it', async () => {
    const { projectId, columnId, userId } = await makeProject();
    const existingId = await makeIssue(projectId, columnId, '  Fix the LEAK  ');
    const jobId = await makeImportJob(projectId, userId);

    const issueId = await createLocalIssueAndRecord(jobId, 'plane-issue-2', 'ROOMS-2', {
      projectId,
      columnId,
      cycleId: null,
      parentId: null,
      assigneeUserId: null,
      title: 'Fix the leak',
      description: 'from Plane',
      priority: null,
      startDate: null,
      dueDate: null,
    });

    expect(issueId).toBe(existingId);
    const [row] = await db.select().from(issue).where(eq(issue.id, issueId));
    // The reused issue keeps its own content; the import does not overwrite it.
    expect(row?.description).toBe('');
  });

  it("keeps the source's created and updated dates", async () => {
    const { projectId, columnId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);

    const issueId = await createLocalIssueAndRecord(jobId, 'plane-issue-3', 'ROOMS-3', {
      ...newIssue(projectId, columnId, 'Old work'),
      createdAt: '2024-03-01T09:30:00.000Z',
      updatedAt: '2024-05-20T17:00:00.000Z',
    });

    const [row] = await db.select().from(issue).where(eq(issue.id, issueId));
    expect(row?.createdAt.toISOString()).toBe('2024-03-01T09:30:00.000Z');
    expect(row?.updatedAt.toISOString()).toBe('2024-05-20T17:00:00.000Z');
  });

  it('falls back to now for a missing or unparseable source date', async () => {
    const { projectId, columnId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);
    const before = Date.now() - 60_000;

    const issueId = await createLocalIssueAndRecord(jobId, 'plane-issue-4', 'ROOMS-4', {
      ...newIssue(projectId, columnId, 'Undated work'),
      createdAt: 'not a date',
    });

    const [row] = await db.select().from(issue).where(eq(issue.id, issueId));
    expect(row!.createdAt.getTime()).toBeGreaterThan(before);
    expect(row!.updatedAt.getTime()).toBeGreaterThan(before);
  });

  it("leaves a reused issue's own dates alone", async () => {
    const { projectId, columnId, userId } = await makeProject();
    const existingId = await makeIssue(projectId, columnId, 'Shared title');
    const [existing] = await db.select().from(issue).where(eq(issue.id, existingId));
    const jobId = await makeImportJob(projectId, userId);

    await createLocalIssueAndRecord(jobId, 'plane-issue-5', 'ROOMS-5', {
      ...newIssue(projectId, columnId, 'Shared title'),
      createdAt: '2020-01-01T00:00:00.000Z',
      updatedAt: '2020-01-02T00:00:00.000Z',
    });

    const [row] = await db.select().from(issue).where(eq(issue.id, existingId));
    expect(row?.createdAt).toEqual(existing!.createdAt);
    expect(row?.updatedAt).toEqual(existing!.updatedAt);
  });

  // The cycle reports read these rows: one that joined before the end of the first day
  // counts as planned, a later one as added.
  it('opens the column and cycle history an issue made in the app gets', async () => {
    const { projectId, columnId, userId } = await makeProject();
    const [column] = await db.select().from(projectColumn).where(eq(projectColumn.id, columnId));
    const [sprint] = await db
      .insert(cycle)
      .values({ projectId, name: 'Sprint', startDate: '2024-03-04', endDate: '2024-03-15' })
      .returning({ id: cycle.id });
    const jobId = await makeImportJob(projectId, userId);
    const early = await createLocalIssueAndRecord(jobId, 'plane-issue-6', 'ROOMS-6', {
      ...newIssue(projectId, columnId, 'Made before the start'),
      cycleId: sprint!.id,
      createdAt: '2024-03-01T09:30:00.000Z',
    });
    const late = await createLocalIssueAndRecord(jobId, 'plane-issue-7', 'ROOMS-7', {
      ...newIssue(projectId, columnId, 'Made on day three'),
      cycleId: sprint!.id,
      createdAt: '2024-03-06T12:00:00.000Z',
    });
    const loose = await createLocalIssueAndRecord(jobId, 'plane-issue-8', 'ROOMS-8', {
      ...newIssue(projectId, columnId, 'On no cycle'),
      createdAt: '2024-03-02T08:00:00.000Z',
    });
    const ids = [early, late, loose];

    const statuses = await db
      .select()
      .from(issueStatus)
      .where(inArray(issueStatus.issueId, ids))
      .orderBy(issueStatus.issueId);
    const open = { columnId, columnName: 'Backlog', stateType: column!.stateType, leftAt: null };
    expect(statuses).toMatchObject([
      { issueId: early, ...open, enteredAt: new Date('2024-03-01T09:30:00.000Z') },
      { issueId: late, ...open, enteredAt: new Date('2024-03-06T12:00:00.000Z') },
      { issueId: loose, ...open, enteredAt: new Date('2024-03-02T08:00:00.000Z') },
    ]);

    const stretches = await db
      .select()
      .from(issueCycle)
      .where(inArray(issueCycle.issueId, ids))
      .orderBy(issueCycle.issueId);
    expect(stretches).toMatchObject([
      { issueId: early, cycleId: sprint!.id, enteredAt: new Date('2024-03-04T00:00:00.000Z') },
      { issueId: late, cycleId: sprint!.id, enteredAt: new Date('2024-03-06T12:00:00.000Z') },
    ]);
    expect(stretches.every((s) => s.leftAt === null)).toBe(true);
  });
});

describe('createLocalAttachmentAndRecord', () => {
  let originalSettings: StorageSettings | null = null;

  afterEach(async () => {
    if (originalSettings) {
      await setSetting(STORAGE_SETTING_KEY, originalSettings);
      originalSettings = null;
    }
  });

  async function overrideSettings(patch: Partial<StorageSettings>) {
    originalSettings = await getStorageSettings();
    await setSetting(STORAGE_SETTING_KEY, { ...originalSettings, ...patch });
  }

  it('stores a new attachment and records the mapping', async () => {
    const { projectId, columnId, userId } = await makeProject();
    const issueId = await makeIssue(projectId, columnId);
    const jobId = await makeImportJob(projectId, userId);

    const attachmentId = await createLocalAttachmentAndRecord(jobId, 'plane-attachment-1', {
      issueId,
      filename: 'notes.txt',
      contentType: 'text/plain',
      bytes: Buffer.from('hello from plane'),
      internal: true,
    });

    const [row] = await db
      .select()
      .from(issueAttachment)
      .where(eq(issueAttachment.id, attachmentId));
    expect(row?.filename).toBe('notes.txt');
    expect(row?.internal).toBe(true);
    expect(row?.sizeBytes).toBe(Buffer.byteLength('hello from plane'));
    expect(await findImportRecord(jobId, 'attachment', 'plane-attachment-1')).toEqual({
      localId: attachmentId,
    });
    const stored = await getObject(row!.s3Key);
    expect(await new Response(stored.body).text()).toBe('hello from plane');
  });

  it('stores a file on an initiative and gives each owner the paths of its files', async () => {
    const { projectId, columnId, userId } = await makeProject();
    const issueId = await makeIssue(projectId, columnId);
    const jobId = await makeImportJob(projectId, userId);
    const [owner] = await db
      .insert(initiative)
      .values({
        workspaceId: await projectWorkspaceId(projectId),
        teamId: await projectTeamId(projectId),
        title: 'Epic',
      })
      .returning({ id: initiative.id });

    const fileId = await createLocalAttachmentAndRecord(jobId, 'jira-attachment-1', {
      initiativeId: owner!.id,
      filename: 'plan.txt',
      contentType: 'text/plain',
      bytes: Buffer.from('plan'),
    });
    await createLocalAttachmentAndRecord(jobId, 'jira-attachment-2', {
      issueId,
      filename: 'shot.txt',
      contentType: 'text/plain',
      bytes: Buffer.from('shot'),
    });

    const [row] = await db
      .select()
      .from(initiativeAttachment)
      .where(eq(initiativeAttachment.id, fileId));
    expect(row!.initiativeId).toBe(owner!.id);
    const stored = await getObject(row!.s3Key);
    expect(await new Response(stored.body).text()).toBe('plan');
    expect(await importedAttachmentPaths(jobId, { initiativeId: owner!.id })).toEqual(
      new Map([['jira-attachment-1', `/media/initiative-attachments/${row!.publicId}/raw`]]),
    );
    expect([...(await importedAttachmentPaths(jobId, { issueId })).keys()]).toEqual([
      'jira-attachment-2',
    ]);
  });

  it('reuses an existing attachment on the same issue by filename instead of re-uploading', async () => {
    const { projectId, columnId, userId } = await makeProject();
    const issueId = await makeIssue(projectId, columnId);
    const jobId = await makeImportJob(projectId, userId);
    const [existing] = await db
      .insert(issueAttachment)
      .values({
        issueId,
        s3Key: 'projects/x/attachments/existing.txt',
        filename: 'notes.txt',
        contentType: 'text/plain',
        sizeBytes: 5,
      })
      .returning({ id: issueAttachment.id });

    const attachmentId = await createLocalAttachmentAndRecord(jobId, 'plane-attachment-2', {
      issueId,
      filename: 'notes.txt',
      contentType: 'text/plain',
      bytes: Buffer.from('a different upload'),
    });

    expect(attachmentId).toBe(existing!.id);
    const rows = await db
      .select()
      .from(issueAttachment)
      .where(eq(issueAttachment.issueId, issueId));
    expect(rows).toHaveLength(1);
    expect(await findImportRecord(jobId, 'attachment', 'plane-attachment-2')).toEqual({
      localId: existing!.id,
    });
  });

  it('stores every source file of one name, and reuses each in a later job', async () => {
    const { projectId, columnId, userId } = await makeProject();
    const issueId = await makeIssue(projectId, columnId);
    const importBoth = async () => {
      const jobId = await makeImportJob(projectId, userId);
      const store = (sourceId: string) =>
        createLocalAttachmentAndRecord(jobId, sourceId, {
          issueId,
          filename: 'image.txt',
          contentType: 'text/plain',
          bytes: Buffer.from(sourceId),
        });
      return [await store('plane-image-1'), await store('plane-image-2')];
    };

    const first = await importBoth();
    expect(new Set(first).size).toBe(2);
    expect(await importBoth()).toEqual(first);
    expect(await db.$count(issueAttachment, eq(issueAttachment.issueId, issueId))).toBe(2);
  });

  it('rejects an attachment over the configured size limit', async () => {
    await overrideSettings({ maxAttachmentMb: 0.000001 });
    const { projectId, columnId, userId } = await makeProject();
    const issueId = await makeIssue(projectId, columnId);
    const jobId = await makeImportJob(projectId, userId);

    await expect(
      createLocalAttachmentAndRecord(jobId, 'plane-attachment-3', {
        issueId,
        filename: 'big.txt',
        contentType: 'text/plain',
        bytes: Buffer.from('this file is definitely too big for the limit'),
      }),
    ).rejects.toBeInstanceOf(AttachmentRejectedError);
    const rows = await db
      .select()
      .from(issueAttachment)
      .where(eq(issueAttachment.issueId, issueId));
    expect(rows).toHaveLength(0);
  });

  it('rejects an attachment whose mime type is not accepted on this instance', async () => {
    await overrideSettings({ attachmentMimeTypes: ['application/pdf'] });
    const { projectId, columnId, userId } = await makeProject();
    const issueId = await makeIssue(projectId, columnId);
    const jobId = await makeImportJob(projectId, userId);

    await expect(
      createLocalAttachmentAndRecord(jobId, 'plane-attachment-4', {
        issueId,
        filename: 'notes.txt',
        contentType: 'text/plain',
        bytes: Buffer.from('hello'),
      }),
    ).rejects.toBeInstanceOf(AttachmentRejectedError);
    const rows = await db
      .select()
      .from(issueAttachment)
      .where(eq(issueAttachment.issueId, issueId));
    expect(rows).toHaveLength(0);
  });

  it('rejects an attachment that would exceed the project storage quota', async () => {
    await overrideSettings({ projectQuotaMb: 0.00001 });
    const { projectId, columnId, userId } = await makeProject();
    const issueId = await makeIssue(projectId, columnId);
    const jobId = await makeImportJob(projectId, userId);

    await expect(
      createLocalAttachmentAndRecord(jobId, 'plane-attachment-5', {
        issueId,
        filename: 'notes.txt',
        contentType: 'text/plain',
        bytes: Buffer.from('more bytes than the tiny quota allows'),
      }),
    ).rejects.toBeInstanceOf(AttachmentRejectedError);
    const rows = await db
      .select()
      .from(issueAttachment)
      .where(eq(issueAttachment.issueId, issueId));
    expect(rows).toHaveLength(0);
  });

  it("checks an initiative's file against the quota of its workspace's initiatives", async () => {
    const { projectId, columnId, userId } = await makeProject();
    const issueId = await makeIssue(projectId, columnId);
    const jobId = await makeImportJob(projectId, userId);
    const [owner] = await db
      .insert(initiative)
      .values({ workspaceId: await projectWorkspaceId(projectId), title: 'Launch' })
      .returning();
    await createLocalAttachmentAndRecord(jobId, 'plane-attachment-5a', {
      issueId,
      filename: 'issue.txt',
      contentType: 'text/plain',
      bytes: Buffer.alloc(8 * 1024),
    });
    await overrideSettings({ projectQuotaMb: 0.01 });

    await expect(
      createLocalAttachmentAndRecord(jobId, 'plane-attachment-5b', {
        initiativeId: owner!.id,
        filename: 'brief.txt',
        contentType: 'text/plain',
        bytes: Buffer.alloc(9 * 1024),
      }),
    ).resolves.toBeNumber();
    await expect(
      createLocalAttachmentAndRecord(jobId, 'plane-attachment-5c', {
        initiativeId: owner!.id,
        filename: 'plan.txt',
        contentType: 'text/plain',
        bytes: Buffer.alloc(2 * 1024),
      }),
    ).rejects.toBeInstanceOf(AttachmentRejectedError);
  });

  it('deletes the uploaded object when a concurrent write wins the quota race', async () => {
    // A quota tight enough that either upload alone fits but both together don't:
    // the outer, unlocked check on each side sees the project as still empty and
    // lets both through to the upload; only the one that loses the advisory-lock
    // race sees the other's committed bytes and is rejected inside the transaction
    // — after its own upload already ran, which is the case this covers.
    await overrideSettings({ projectQuotaMb: 1 });
    const { projectId, columnId, userId } = await makeProject();
    const issueId = await makeIssue(projectId, columnId);
    const jobId = await makeImportJob(projectId, userId);
    const bytes = Buffer.alloc(700_000, 'x');

    const results = await Promise.allSettled([
      createLocalAttachmentAndRecord(jobId, 'plane-attachment-6a', {
        issueId,
        filename: 'a.bin',
        contentType: 'text/plain',
        bytes,
      }),
      createLocalAttachmentAndRecord(jobId, 'plane-attachment-6b', {
        issueId,
        filename: 'b.bin',
        contentType: 'text/plain',
        bytes,
      }),
    ]);

    const [aResult] = results;
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(AttachmentRejectedError);

    const rows = await db
      .select()
      .from(issueAttachment)
      .where(eq(issueAttachment.issueId, issueId));
    expect(rows).toHaveLength(1);

    // The winner's import_record points at the one row created; the loser's
    // rejection rolled back before upsertImportRecordWith ever ran for it, so it
    // has no import_record at all — which is also true of its uploaded object,
    // deleted by the same catch block once the transaction rejected it.
    const [winnerSourceId, loserSourceId] =
      aResult.status === 'fulfilled'
        ? ['plane-attachment-6a', 'plane-attachment-6b']
        : ['plane-attachment-6b', 'plane-attachment-6a'];
    expect(await findImportRecord(jobId, 'attachment', winnerSourceId)).toEqual({
      localId: rows[0]!.id,
    });
    expect(await findImportRecord(jobId, 'attachment', loserSourceId)).toBeNull();
  });
});

describe('an import whose target changed since the job created it', () => {
  let originalSettings: StorageSettings | null = null;

  afterEach(async () => {
    if (originalSettings) await setSetting(STORAGE_SETTING_KEY, originalSettings);
    originalSettings = null;
  });

  async function makeJobWithIssue() {
    const { projectId, columnId, userId } = await makeProject();
    const issueId = await makeIssue(projectId, columnId);
    const jobId = await makeImportJob(projectId, userId);
    return { projectId, userId, issueId, jobId };
  }

  const file = (issueId: number, size: number) => ({
    issueId,
    filename: 'notes.txt',
    contentType: 'text/plain',
    bytes: Buffer.alloc(size),
  });

  it('puts on an issue the labels that still exist', async () => {
    const { projectId, issueId } = await makeJobWithIssue();
    const kept = await createLocalLabel(projectId, { sourceId: 'l1', name: 'kept' });
    const deleted = await createLocalLabel(projectId, { sourceId: 'l2', name: 'deleted' });
    await db.delete(label).where(eq(label.id, deleted));

    await setIssueLabels(issueId, [kept, deleted]);

    const rows = await db.select().from(issueLabel).where(eq(issueLabel.issueId, issueId));
    expect(rows.map((row) => row.labelId)).toEqual([kept]);
  });

  it('leaves out a file of a deleted issue', async () => {
    const { issueId, jobId } = await makeJobWithIssue();
    await db.delete(issue).where(eq(issue.id, issueId));

    const error = await createLocalAttachmentAndRecord(
      jobId,
      'plane-attachment-gone',
      file(issueId, 10),
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AttachmentRejectedError);
    expect((error as Error).message).toBe('the issue of "notes.txt" was deleted');
  });

  it('counts a file against the quota of the project its issue moved to', async () => {
    const { issueId, jobId } = await makeJobWithIssue();
    const target = await makeProject();
    const other = await makeIssue(target.projectId, target.columnId);
    await createLocalAttachmentAndRecord(jobId, 'plane-attachment-there', file(other, 8 * 1024));
    await db
      .update(issue)
      .set({ projectId: target.projectId, columnId: target.columnId })
      .where(eq(issue.id, issueId));
    originalSettings = await getStorageSettings();
    await setSetting(STORAGE_SETTING_KEY, { ...originalSettings, projectQuotaMb: 0.01 });

    await expect(
      createLocalAttachmentAndRecord(jobId, 'plane-attachment-moved', file(issueId, 4 * 1024)),
    ).rejects.toBeInstanceOf(AttachmentRejectedError);
  });
});

// A chain of issues written the way an import writes them, each under the one
// before: the first is on level 1, the last on level `levels`.
async function makeChain(projectId: number, columnId: number, levels: number): Promise<number[]> {
  const ids: number[] = [];
  for (let level = 1; level <= levels; level++) {
    const id = await makeIssue(projectId, columnId, `Level ${level}`);
    if (ids.length)
      await db
        .update(issue)
        .set({ parentId: ids.at(-1)! })
        .where(eq(issue.id, id));
    ids.push(id);
  }
  return ids;
}

async function parentOf(issueId: number): Promise<number | null> {
  const [row] = await db
    .select({ parentId: issue.parentId })
    .from(issue)
    .where(eq(issue.id, issueId));
  return row!.parentId;
}

describe('imported parents', () => {
  it('creates a child without a stale parent and skips the same mapping on retry', async () => {
    const { projectId, columnId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);
    const other = await makeProject();
    const parentId = await makeIssue(other.projectId, other.columnId);
    const childId = await createLocalIssueAndRecord(jobId, 'child', '2', {
      ...newIssue(projectId, columnId, 'Child'),
      parentId,
    });
    expect(await parentOf(childId)).toBeNull();
    await setIssueParentIfUnset(projectId, childId, parentId);
    expect(await parentOf(childId)).toBeNull();
  });

  it('keeps the child when the mapped parent was deleted before Create', async () => {
    const { projectId, columnId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);
    const parentId = await makeIssue(projectId, columnId);
    await db.delete(issue).where(eq(issue.id, parentId));
    const childId = await createLocalIssueAndRecord(jobId, 'child', '2', {
      ...newIssue(projectId, columnId, 'Child'),
      parentId,
    });
    expect(await parentOf(childId)).toBeNull();
  });

  it('creates an issue under a parent on level 7 and without one under level 8', async () => {
    const { projectId, columnId, userId } = await makeProject();
    const jobId = await makeImportJob(projectId, userId);
    const levels = await makeChain(projectId, columnId, 8);

    const onEight = await createLocalIssueAndRecord(jobId, 'plane-deep-1', 'ROOMS-1', {
      ...newIssue(projectId, columnId, 'Fits'),
      parentId: levels[6]!,
    });
    const onNine = await createLocalIssueAndRecord(jobId, 'plane-deep-2', 'ROOMS-2', {
      ...newIssue(projectId, columnId, 'Too deep'),
      parentId: levels[7]!,
    });

    expect(await parentOf(onEight)).toBe(levels[6]!);
    expect(await parentOf(onNine)).toBeNull();
  });

  it('links a parent only while the issue and its subtasks stay within level 8', async () => {
    const { projectId, columnId } = await makeProject();
    const levels = await makeChain(projectId, columnId, 7);
    const [withSubtask] = await makeChain(projectId, columnId, 2);

    await setIssueParentIfUnset(projectId, withSubtask!, levels[6]!);
    expect(await parentOf(withSubtask!)).toBeNull();

    await setIssueParentIfUnset(projectId, withSubtask!, levels[5]!);
    expect(await parentOf(withSubtask!)).toBe(levels[5]!);
  });

  it('does not link an issue under one of its own subtasks', async () => {
    const { projectId, columnId } = await makeProject();
    const [top, , bottom] = await makeChain(projectId, columnId, 3);

    await setIssueParentIfUnset(projectId, top!, bottom!);
    expect(await parentOf(top!)).toBeNull();
  });
});
