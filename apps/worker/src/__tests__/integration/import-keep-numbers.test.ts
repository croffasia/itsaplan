import { describe, it, expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import {
  db,
  workspace,
  team,
  project,
  projectColumn,
  issue,
  issueKeyAlias,
  issueLink,
  initiative,
  importJob,
  importRecord,
  user,
} from '@repo/db';
import { and, eq, sql } from 'drizzle-orm';
import {
  decideKeepSourceNumbers,
  findImportRecord,
  type ClaimedImportJob,
} from '../../import-store';
import { runAttachments, runCreate, runDiscover, runLink, runRewrite } from '../../import-worker';
import { SourceNumberTakenError, tickErrorOutcome } from '../../import-retry';
import { ImportLogBuffer } from '../../import-log';
import type { SourceReader } from '../../reader';
import type { CanonicalInitiative, CanonicalIssue, CanonicalRelation } from '../../canonical';

const log = new ImportLogBuffer();

// Each test makes its own team, project and job, like import-store.test.ts. The job row is
// 'paused' so no other test's claimDueImportJobs picks it up; each phase is called directly
// with the job read back from its row, as the worker would have claimed it.

const TEAM_CONFIG = { teamId: 'team-cc', teamKey: 'CC', projectId: null };
const ALL = { ...TEAM_CONFIG, projectFilter: 'all' };

interface Target {
  projectId: number;
  columnId: number;
  teamId: number;
  userId: string;
}

async function makeProject(): Promise<Target> {
  const [ws] = await db
    .insert(workspace)
    .values({ name: 'Importers', slug: `importers-${randomUUID()}` })
    .returning({ id: workspace.id });
  const [teamRow] = await db
    .insert(team)
    .values({ workspaceId: ws!.id, name: 'Importers' })
    .returning({ id: team.id });
  const [projectRow] = await db
    .insert(project)
    .values({ teamId: teamRow!.id, key: 'CC', name: 'Imported' })
    .returning({ id: project.id });
  const [columnRow] = await db
    .insert(projectColumn)
    .values({ projectId: projectRow!.id, name: 'Backlog', position: 1 })
    .returning({ id: projectColumn.id });
  const userId = randomUUID();
  await db.insert(user).values({ id: userId, name: 'Importer', email: `${userId}@example.test` });
  return {
    projectId: projectRow!.id,
    columnId: columnRow!.id,
    teamId: teamRow!.id,
    userId,
  };
}

async function moveTarget(target: Target) {
  const [other] = await db
    .insert(project)
    .values({ teamId: target.teamId, key: 'OPS', name: 'Ops' })
    .returning();
  const [column] = await db
    .insert(projectColumn)
    .values({ projectId: other!.id, name: 'Backlog', position: 1 })
    .returning();
  return { projectId: other!.id, columnId: column!.id };
}

async function makeJob(
  target: Target,
  config: Record<string, unknown>,
  phase = 'discover',
): Promise<number> {
  const [row] = await db
    .insert(importJob)
    .values({
      projectId: target.projectId,
      createdByUserId: target.userId,
      source: 'linear',
      phase,
      status: 'paused',
      config,
    })
    .returning({ id: importJob.id });
  return row!.id;
}

async function loadJob(jobId: number): Promise<ClaimedImportJob> {
  const [row] = await db.select().from(importJob).where(eq(importJob.id, jobId));
  return {
    id: row!.id,
    projectId: row!.projectId,
    source: row!.source,
    phase: row!.phase,
    status: row!.status,
    config: row!.config as Record<string, unknown>,
    cursor: row!.cursor as Record<string, unknown>,
    attempts: row!.attempts,
    credentialCiphertext: null,
    credentialIv: null,
    credentialAuthTag: null,
    timezone: 'UTC',
  };
}

// Runs the job's ticks until it reaches `until` or completes.
async function runJob(jobId: number, reader: SourceReader, until = 'done'): Promise<void> {
  if (until === 'done') {
    await db.update(importJob).set({ status: 'pending' }).where(eq(importJob.id, jobId));
  }
  for (let tick = 0; tick < 50; tick++) {
    const job = await loadJob(jobId);
    if (job.phase === until || job.status === 'completed') return;
    if (job.phase === 'discover') await runDiscover(job, reader, log);
    else if (job.phase === 'create') await runCreate(job, reader, log);
    else if (job.phase === 'link') await runLink(job, reader, log);
    else if (job.phase === 'rewrite') await runRewrite(job, log);
    else await runAttachments(job, reader, log);
  }
  throw new Error(`import job ${jobId} did not finish`);
}

function linearIssue(number: number, overrides: Partial<CanonicalIssue> = {}): CanonicalIssue {
  return {
    sourceId: `issue-${number}`,
    sequenceId: number,
    title: `Issue ${number}`,
    descriptionMarkdown: `Imported from Linear: CC-${number}`,
    stateSourceId: 'state-1',
    initiativeSourceId: null,
    assigneeEmail: null,
    watcherEmails: [],
    labelSourceIds: [],
    cycleSourceId: null,
    parentSourceId: null,
    priority: null,
    startDate: null,
    dueDate: null,
    customFields: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    archivedAt: null,
    ...overrides,
  };
}

function linearProject(id: string, title: string): CanonicalInitiative {
  return {
    sourceId: id,
    title,
    descriptionMarkdown: '',
    status: 'active',
    ownerEmail: null,
    priority: null,
    startDate: null,
    targetDate: null,
    labelSourceIds: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

function teamReader(
  issues: CanonicalIssue[],
  initiatives: CanonicalInitiative[] = [],
  relations: CanonicalRelation[] = [],
): SourceReader {
  return {
    describeSource: async () => ({ name: 'CC', url: null }),
    listStates: async () => [],
    listLabels: async () => [],
    listCycles: async () => [],
    listCustomFields: async () => [],
    listInitiatives: async () => initiatives,
    listIssues: async () => ({ items: issues, cursor: null }),
    getIssue: async (id) => issues.find((item) => item.sourceId === id)!,
    listIssueRelations: async (id) => relations.filter((r) => r.sourceIssueSourceId === id),
    listIssueComments: async () => [],
    listIssueAttachments: async () => [],
    listIssueChecklists: async () => [],
    resolveAttachmentDownload: async () => {
      throw new Error('no attachments in these tests');
    },
  };
}

async function localIssue(jobId: number, sourceId: string) {
  const record = await findImportRecord(jobId, 'issue', sourceId);
  const [row] = await db.select().from(issue).where(eq(issue.id, record!.localId!));
  return row!;
}

async function nextSequence(projectId: number): Promise<number> {
  const [row] = await db
    .select({ next: project.nextSequence })
    .from(project)
    .where(eq(project.id, projectId));
  return row!.next;
}

// What apps/api's createIssue does: take the counter's number under the project row lock.
async function createIssueByHand(target: Target, title: string): Promise<number> {
  return db.transaction(async (tx) => {
    const [seq] = await tx
      .update(project)
      .set({ nextSequence: sql`next_sequence + 1` })
      .where(eq(project.id, target.projectId))
      .returning({ n: sql<number>`next_sequence - 1` });
    const [row] = await tx
      .insert(issue)
      .values({
        projectId: target.projectId,
        columnId: target.columnId,
        sequenceNumber: Number(seq!.n),
        title,
      })
      .returning({ sequenceNumber: issue.sequenceNumber });
    return row!.sequenceNumber;
  });
}

describe('an entire-team Linear import into an empty project', () => {
  it("keeps Linear's numbers and gaps, parents and relations across projects, and projects as initiatives", async () => {
    const target = await makeProject();
    const jobId = await makeJob(target, ALL);
    const reader = teamReader(
      [
        linearIssue(1, { initiativeSourceId: 'proj-a' }),
        linearIssue(2, {
          initiativeSourceId: 'proj-b',
          parentSourceId: 'issue-1',
          descriptionMarkdown: 'See CC-5 and CC-1.\n\nImported from Linear: CC-2',
        }),
        linearIssue(5),
      ],
      [linearProject('proj-a', 'Alpha'), linearProject('proj-b', 'Beta')],
      [{ kind: 'blocks', sourceIssueSourceId: 'issue-5', targetIssueSourceId: 'issue-1' }],
    );

    await runJob(jobId, reader);

    expect((await loadJob(jobId)).config).toMatchObject({ keepSourceNumbers: true });
    const one = await localIssue(jobId, 'issue-1');
    const two = await localIssue(jobId, 'issue-2');
    const five = await localIssue(jobId, 'issue-5');
    expect([one.sequenceNumber, two.sequenceNumber, five.sequenceNumber]).toEqual([1, 2, 5]);
    expect(await nextSequence(target.projectId)).toBe(6);
    expect(two.parentId).toBe(one.id);
    expect(two.description).toBe('See CC-5 and CC-1.\n\nImported from Linear: CC-2');

    const initiatives = await db
      .select({ id: initiative.id, title: initiative.title })
      .from(initiative)
      .where(eq(initiative.teamId, target.teamId))
      .orderBy(initiative.title);
    expect(initiatives.map((i) => i.title)).toEqual(['Alpha', 'Beta']);
    expect(one.initiativeId).toBe(initiatives[0]!.id);
    expect(two.initiativeId).toBe(initiatives[1]!.id);
    expect(five.initiativeId).toBeNull();

    const links = await db.select().from(issueLink).where(eq(issueLink.sourceIssueId, five.id));
    expect(links.map((l) => [l.targetIssueId, l.kind])).toEqual([[one.id, 'blocks']]);
  });

  it('links a relation read from its target the way it points, without a warning', async () => {
    const target = await makeProject();
    const jobId = await makeJob(target, ALL);
    const blocks: CanonicalRelation = {
      kind: 'blocks',
      sourceIssueSourceId: 'issue-2',
      targetIssueSourceId: 'issue-1',
    };
    const reader = {
      ...teamReader([linearIssue(1), linearIssue(2)]),
      listIssueRelations: async () => [blocks],
    };
    await runJob(jobId, reader, 'link');

    const log = new ImportLogBuffer();
    await runLink(await loadJob(jobId), reader, log);

    const one = await localIssue(jobId, 'issue-1');
    const two = await localIssue(jobId, 'issue-2');
    const links = await db
      .select({ target: issueLink.targetIssueId })
      .from(issueLink)
      .where(eq(issueLink.sourceIssueId, two.id));
    expect(links).toEqual([{ target: one.id }]);
    expect(log.drain()).toEqual([]);
  });

  for (const moved of ['issue-1', 'issue-2']) {
    it(`skips the parent and blocker after ${moved} leaves the project before Link`, async () => {
      const target = await makeProject();
      const jobId = await makeJob(target, ALL);
      const reader = teamReader(
        [linearIssue(2, { parentSourceId: 'issue-1' }), linearIssue(1)],
        [],
        [{ kind: 'blocks', sourceIssueSourceId: 'issue-1', targetIssueSourceId: 'issue-2' }],
      );
      await runJob(jobId, reader, 'link');
      const other = await moveTarget(target);
      const movedIssue = await localIssue(jobId, moved);
      await db
        .update(issue)
        .set({ ...other, parentId: null })
        .where(eq(issue.id, movedIssue.id));

      const warnings = new ImportLogBuffer();
      await runLink(await loadJob(jobId), reader, warnings);
      expect((await localIssue(jobId, 'issue-2')).parentId).toBeNull();
      expect(
        await db.$count(
          issueLink,
          eq(issueLink.sourceIssueId, (await localIssue(jobId, 'issue-1')).id),
        ),
      ).toBe(0);
      expect(warnings.drain()).toContainEqual(
        expect.objectContaining({ level: 'warn', message: expect.stringContaining('parent') }),
      );
    });
  }

  it('uses the original project alias after the referenced issue moves before Rewrite', async () => {
    const target = await makeProject();
    const jobId = await makeJob(target, { ...ALL, teamKey: 'SRC' });
    const reader = teamReader([
      linearIssue(1),
      linearIssue(2, { descriptionMarkdown: 'See SRC-1' }),
    ]);
    await runJob(jobId, reader, 'rewrite');
    const moved = await localIssue(jobId, 'issue-1');
    const other = await moveTarget(target);
    await db.insert(issueKeyAlias).values({
      projectId: target.projectId,
      issueId: moved.id,
      sequenceNumber: moved.sequenceNumber,
    });
    await db
      .update(issue)
      .set({ projectId: other.projectId, columnId: other.columnId, sequenceNumber: 2 })
      .where(eq(issue.id, moved.id));

    await runRewrite(await loadJob(jobId), new ImportLogBuffer());
    expect((await localIssue(jobId, 'issue-2')).description).toBe('See CC-1');
  });

  it('keeps the decision across a resume, and an issue made by hand mid-import takes a later number', async () => {
    const target = await makeProject();
    const jobId = await makeJob(target, ALL);
    const reader = teamReader([linearIssue(1), linearIssue(2), linearIssue(5)]);

    await runJob(jobId, reader, 'create');
    expect(await nextSequence(target.projectId)).toBe(6);
    // Same title as a Linear issue: with kept numbers it is not reused.
    expect(await createIssueByHand(target, 'Issue 2')).toBe(6);
    expect(await decideKeepSourceNumbers(jobId, target.projectId, false)).toBe(true);
    await runJob(jobId, reader);

    const two = await localIssue(jobId, 'issue-2');
    expect(two.sequenceNumber).toBe(2);
    const sameTitle = await db
      .select({ n: issue.sequenceNumber })
      .from(issue)
      .where(and(eq(issue.projectId, target.projectId), eq(issue.title, 'Issue 2')))
      .orderBy(issue.sequenceNumber);
    expect(sameTitle.map((r) => r.n)).toEqual([2, 6]);
    expect(await nextSequence(target.projectId)).toBe(7);
  });

  it('fails the job at once when a kept number is already taken', async () => {
    const target = await makeProject();
    const jobId = await makeJob(target, ALL);
    const reader = teamReader([linearIssue(1), linearIssue(2)]);
    await runJob(jobId, reader, 'create');
    await db.insert(issue).values({
      projectId: target.projectId,
      columnId: target.columnId,
      sequenceNumber: 2,
      title: 'In the way',
    });

    const error = await runCreate(await loadJob(jobId), reader, log).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(SourceNumberTakenError);
    expect((error as Error).message).toContain('Issue number 2 is already taken');
    expect(tickErrorOutcome(error, 1).action).toBe('fail');
    expect((await findImportRecord(jobId, 'issue', 'issue-2'))?.localId).toBeNull();
  });
});

describe('a Linear import that cannot keep numbers', () => {
  it('numbers a whole job afresh, and reuses an issue by title, when the project has an issue', async () => {
    const target = await makeProject();
    expect(await createIssueByHand(target, 'Issue 2')).toBe(1);
    const jobId = await makeJob(target, ALL);

    await runJob(jobId, teamReader([linearIssue(1), linearIssue(2), linearIssue(5)]));

    expect((await loadJob(jobId)).config).toMatchObject({ keepSourceNumbers: false });
    expect((await localIssue(jobId, 'issue-1')).sequenceNumber).toBe(2);
    expect((await localIssue(jobId, 'issue-2')).sequenceNumber).toBe(1);
    expect((await localIssue(jobId, 'issue-5')).sequenceNumber).toBe(3);
  });

  it('does not keep numbers in a project that keeps the number of an issue moved out', async () => {
    const target = await makeProject();
    const [other] = await db
      .insert(project)
      .values({ teamId: target.teamId, key: 'OTHER', name: 'Other' })
      .returning({ id: project.id });
    const [otherColumn] = await db
      .insert(projectColumn)
      .values({ projectId: other!.id, name: 'Backlog', position: 1 })
      .returning({ id: projectColumn.id });
    const [moved] = await db
      .insert(issue)
      .values({ projectId: other!.id, columnId: otherColumn!.id, sequenceNumber: 1, title: 'M' })
      .returning({ id: issue.id });
    await db
      .insert(issueKeyAlias)
      .values({ projectId: target.projectId, sequenceNumber: 3, issueId: moved!.id });
    const jobId = await makeJob(target, ALL);

    expect(await decideKeepSourceNumbers(jobId, target.projectId, true)).toBe(false);
  });

  it('numbers a per-project job and a no-project job afresh, as before', async () => {
    const target = await makeProject();
    const first = await makeJob(target, {
      ...TEAM_CONFIG,
      projectFilter: 'project',
      projectId: 'proj-a',
    });
    const second = await makeJob(target, { ...TEAM_CONFIG, projectFilter: 'none' });

    await runJob(first, teamReader([linearIssue(3), linearIssue(7)]));
    await runJob(second, teamReader([linearIssue(5)]));

    expect((await loadJob(first)).config).toMatchObject({ keepSourceNumbers: false });
    expect((await loadJob(second)).config).toMatchObject({ keepSourceNumbers: false });
    expect((await localIssue(first, 'issue-3')).sequenceNumber).toBe(1);
    expect((await localIssue(first, 'issue-7')).sequenceNumber).toBe(2);
    expect((await localIssue(second, 'issue-5')).sequenceNumber).toBe(3);
  });

  it('numbers afresh a job that passed Discover before the decision existed', async () => {
    const target = await makeProject();
    const jobId = await makeJob(target, ALL, 'create');
    const reader = teamReader([linearIssue(3), linearIssue(7)]);
    await db.insert(importRecord).values(
      ['issue-3', 'issue-7'].map((sourceId) => ({
        importJobId: jobId,
        sourceEntityType: 'issue',
        sourceId,
      })),
    );

    await runJob(jobId, reader);

    expect((await loadJob(jobId)).config).not.toHaveProperty('keepSourceNumbers');
    expect((await localIssue(jobId, 'issue-3')).sequenceNumber).toBe(1);
    expect((await localIssue(jobId, 'issue-7')).sequenceNumber).toBe(2);
  });
});
