import { describe, it, expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import {
  db,
  workspace,
  team,
  project,
  projectColumn,
  issue,
  issueActivity,
  importJob,
  user,
} from '@repo/db';
import { eq } from 'drizzle-orm';
import {
  AttachmentRejectedError,
  createLocalInitiativeAndRecord,
  createLocalIssueAndRecord,
  getInitiativeDescription,
  saveImportRewrites,
  upsertImportRecord,
  type ClaimedImportJob,
} from '../../import-store';
import { runAttachments, runRewrite } from '../../import-worker';
import type { SourceReader } from '../../reader';
import { ImportLogBuffer } from '../../import-log';

const log = new ImportLogBuffer();

// Each test makes its own team, project and job, like import-store.test.ts. The job
// row is 'paused' so no other test's claimDueImportJobs picks it up; runRewrite is
// called directly with the job as the worker would have claimed it.

interface LinearJob {
  job: ClaimedImportJob;
  columnId: number;
  projectKey: string;
}

async function makeLinearJob(teamKey: string, phase = 'rewrite'): Promise<LinearJob> {
  const [ws] = await db
    .insert(workspace)
    .values({ name: 'Importers', slug: `importers-${crypto.randomUUID()}` })
    .returning({ id: workspace.id });
  const [teamRow] = await db
    .insert(team)
    .values({ workspaceId: ws!.id, name: 'Importers' })
    .returning({ id: team.id });
  const projectKey = randomUUID().slice(0, 8);
  const [projectRow] = await db
    .insert(project)
    .values({ teamId: teamRow!.id, key: projectKey, name: 'Imported' })
    .returning({ id: project.id });
  const [columnRow] = await db
    .insert(projectColumn)
    .values({ projectId: projectRow!.id, name: 'Backlog', position: 1 })
    .returning({ id: projectColumn.id });
  const userId = randomUUID();
  await db.insert(user).values({ id: userId, name: 'Importer', email: `${userId}@example.test` });
  const config = { teamId: 'team-ato', teamKey, projectFilter: 'none', projectId: null };
  const [jobRow] = await db
    .insert(importJob)
    .values({
      projectId: projectRow!.id,
      createdByUserId: userId,
      source: 'linear',
      phase,
      status: 'paused',
      config,
    })
    .returning({ id: importJob.id });
  return {
    job: {
      id: jobRow!.id,
      projectId: projectRow!.id,
      source: 'linear',
      phase,
      status: 'paused',
      config,
      cursor: {},
      attempts: 0,
      credentialCiphertext: null,
      credentialIv: null,
      credentialAuthTag: null,
      timezone: 'UTC',
    },
    columnId: columnRow!.id,
    projectKey,
  };
}

async function importIssue(
  { job, columnId }: LinearJob,
  sourceId: string,
  number: number,
  description: string,
): Promise<number> {
  return createLocalIssueAndRecord(job.id, sourceId, String(number), {
    projectId: job.projectId,
    columnId,
    cycleId: null,
    parentId: null,
    assigneeUserId: null,
    title: `Issue ${number}`,
    description,
    priority: null,
    startDate: null,
    dueDate: null,
  });
}

async function issueRow(id: number) {
  const [row] = await db.select().from(issue).where(eq(issue.id, id));
  return row!;
}

describe('runRewrite', () => {
  it('does not renumber an already rewritten batch when an expired worker returns', async () => {
    const linear = await makeLinearJob('ATO');
    linear.job.config.teamKey = linear.projectKey;
    await importIssue(linear, 'issue-2', 2, '');
    await importIssue(linear, 'issue-1', 1, '');
    const id = await importIssue(linear, 'issue-3', 3, `See ${linear.projectKey}-1`);

    await runRewrite(linear.job, log);
    const expected = `See ${linear.projectKey}-2`;
    expect((await issueRow(id)).description).toBe(expected);
    await runRewrite(linear.job, log);
    expect((await issueRow(id)).description).toBe(expected);
  });

  it('rewrites only comments mapped by this import', async () => {
    const linear = await makeLinearJob('ATO');
    const target = await importIssue(linear, 'issue-12', 12, '');
    const issueId = await importIssue(linear, 'issue-15', 15, '');
    const [local, imported] = await db
      .insert(issueActivity)
      .values([
        { issueId, kind: 'comment', body: 'Local ATO-12' },
        { issueId, kind: 'comment', body: 'Imported ATO-12' },
      ])
      .returning({ id: issueActivity.id });
    await upsertImportRecord(linear.job.id, 'comment', 'c1', 'comment', imported!.id);

    await runRewrite(linear.job, log);
    const comments = await db
      .select()
      .from(issueActivity)
      .where(eq(issueActivity.issueId, issueId));
    const key = `${linear.projectKey}-${(await issueRow(target)).sequenceNumber}`;
    expect(comments.find((c) => c.id === imported!.id)?.body).toBe(`Imported ${key}`);
    expect(comments.find((c) => c.id === local!.id)?.body).toBe('Local ATO-12');
  });

  it('rolls back a rewritten reference when the cursor cannot be saved', async () => {
    const linear = await makeLinearJob('ATO');
    const id = await importIssue(linear, 'issue-3', 3, 'See ATO-1');
    const edits = [{ kind: 'description' as const, id, previous: 'See ATO-1', text: 'See ATO-2' }];

    // PostgreSQL rejects a null character in a jsonb value.
    await expect(saveImportRewrites(linear.job, { owner: '\u0000' }, edits)).rejects.toThrow();
    expect((await issueRow(id)).description).toBe('See ATO-1');

    const cursor = { lastRecordId: 3 };
    await saveImportRewrites(linear.job, cursor, edits);
    expect((await issueRow(id)).description).toBe('See ATO-2');
    const [row] = await db.select().from(importJob).where(eq(importJob.id, linear.job.id));
    expect(row!.cursor).toEqual(cursor);
  });

  it('retries the chunk with fresh text when a user edits a pending rewrite', async () => {
    const linear = await makeLinearJob('ATO');
    const target = await importIssue(linear, 'issue-1', 1, '');
    const first = await importIssue(linear, 'issue-2', 2, 'See ATO-1');
    const second = await importIssue(linear, 'issue-3', 3, 'See ATO-1');
    const key = `${linear.projectKey}-${(await issueRow(target)).sequenceNumber}`;
    const edits = [first, second].map((id) => ({
      kind: 'description' as const,
      id,
      previous: 'See ATO-1',
      text: `See ${key}`,
    }));
    await db.update(issue).set({ description: 'Edited ATO-1' }).where(eq(issue.id, second));

    await expect(saveImportRewrites(linear.job, { lastRecordId: 3 }, edits)).rejects.toThrow(
      'Text changed during import',
    );
    expect((await issueRow(first)).description).toBe('See ATO-1');
    expect((await issueRow(second)).description).toBe('Edited ATO-1');
    const [row] = await db.select().from(importJob).where(eq(importJob.id, linear.job.id));
    expect(row!.cursor).toEqual({});

    await runRewrite(linear.job, log);
    expect((await issueRow(first)).description).toBe(`See ${key}`);
    expect((await issueRow(second)).description).toBe(`Edited ${key}`);
  });

  it("rewrites a mention of another imported issue and keeps the issue's own Linear identifier", async () => {
    const linear = await makeLinearJob('ATO');
    const first = await importIssue(
      linear,
      'issue-505',
      505,
      'Needs ATO-506 first.\n\nImported from Linear: ATO-505',
    );
    const second = await importIssue(linear, 'issue-506', 506, 'Imported from Linear: ATO-506');

    await runRewrite(linear.job, log);

    const target = await issueRow(second);
    expect((await issueRow(first)).description).toBe(
      `Needs ${linear.projectKey}-${target.sequenceNumber} first.\n\nImported from Linear: ATO-505`,
    );
    expect(target.description).toBe('Imported from Linear: ATO-506');
  });

  it('leaves a mention of an issue that another job imported under the same team key', async () => {
    const other = await makeLinearJob('ATO');
    await importIssue(other, 'issue-12', 12, 'Imported from Linear: ATO-12');
    const linear = await makeLinearJob('ATO');
    const child = await importIssue(
      linear,
      'issue-505',
      505,
      'Parent in Linear: ATO-12\n\nImported from Linear: ATO-505',
    );

    await runRewrite(linear.job, log);

    expect((await issueRow(child)).description).toBe(
      'Parent in Linear: ATO-12\n\nImported from Linear: ATO-505',
    );
  });

  it('leaves the footer, a mention outside the job and a URL in the Links section alone', async () => {
    const linear = await makeLinearJob('ATO');
    const description = [
      'Blocked by ATO-999.',
      '',
      '## Links',
      '',
      '- [Spec](https://linear.app/acme/issue/ATO-506/the-spec)',
      '',
      'Imported from Linear: ATO-505',
    ].join('\n');
    const first = await importIssue(linear, 'issue-505', 505, description);
    await importIssue(linear, 'issue-506', 506, 'Imported from Linear: ATO-506');

    await runRewrite(linear.job, log);

    expect((await issueRow(first)).description).toBe(description);
  });
});

describe('runAttachments', () => {
  it('names a file the source refused in the log line', async () => {
    const linear = await makeLinearJob('ATF', 'attachments');
    await importIssue(linear, 'issue-1', 1, '');
    const reader = {
      listIssueAttachments: async () => [
        { sourceId: 'file-1', filename: 'spec.pdf', contentType: 'application/pdf', sizeBytes: 10 },
      ],
      resolveAttachmentDownload: async () => {
        throw new AttachmentRejectedError('the download answered HTTP 404');
      },
    } as unknown as SourceReader;
    const jobLog = new ImportLogBuffer();

    await runAttachments(linear.job, reader, jobLog);

    expect(jobLog.drain()).toEqual([
      {
        level: 'warn',
        message: 'File "spec.pdf" left out: the download answered HTTP 404',
        count: 1,
        once: false,
      },
    ]);
  });

  it('drops the file links of an initiative whose source lists no files for it', async () => {
    const { job } = await makeLinearJob('ATO', 'attachments');
    const initiativeId = await createLocalInitiativeAndRecord(
      job.id,
      {
        sourceId: 'initiative-1',
        title: 'Launch',
        descriptionMarkdown: 'See [spec.pdf](import-attachment:file-1)',
        status: 'active',
        ownerEmail: null,
        priority: null,
        startDate: null,
        targetDate: null,
        labelSourceIds: [],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      { projectId: job.projectId, ownerUserId: null, labelIds: [] },
    );
    const reader = { listIssueAttachments: async () => [] } as unknown as SourceReader;

    await runAttachments(job, reader, log);
    const [row] = await db
      .select({ cursor: importJob.cursor })
      .from(importJob)
      .where(eq(importJob.id, job.id));
    const cursor = row!.cursor as Record<string, unknown>;
    await runAttachments({ ...job, cursor }, reader, log);

    expect(await getInitiativeDescription(initiativeId)).toBe('See spec.pdf');
    const [last] = await db
      .select({ cursor: importJob.cursor })
      .from(importJob)
      .where(eq(importJob.id, job.id));
    const jobLog = new ImportLogBuffer();
    const finalTick = {
      ...job,
      status: 'pending',
      cursor: last!.cursor as Record<string, unknown>,
    };
    // The row is still paused when an in-flight tick reaches the end.
    await runAttachments(finalTick, reader, jobLog);
    expect(jobLog.drain()).toEqual([]);

    await db.update(importJob).set({ status: 'pending' }).where(eq(importJob.id, job.id));
    await runAttachments(finalTick, reader, jobLog);
    const [done] = await db
      .select({ status: importJob.status })
      .from(importJob)
      .where(eq(importJob.id, job.id));
    expect(done!.status).toBe('completed');
    expect(jobLog.drain()).toEqual([
      {
        level: 'info',
        message: expect.stringMatching(/^Done: created .*1 initiative/),
        count: 1,
        once: false,
      },
    ]);
  });
});
