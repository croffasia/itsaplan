import { describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../client';
import { importJob, importJobLog, project, team, user, workspace } from '../schema';
import {
  MAX_IMPORT_LOG_LINES,
  appendImportJobLog,
  countImportJobLog,
  readImportJobLog,
} from '../import-log';

async function makeJob(): Promise<number> {
  const [ws] = await db
    .insert(workspace)
    .values({ name: 'Logs', slug: `logs-${randomUUID()}` })
    .returning({ id: workspace.id });
  const [teamRow] = await db
    .insert(team)
    .values({ workspaceId: ws!.id, name: 'Logs' })
    .returning({ id: team.id });
  const [projectRow] = await db
    .insert(project)
    .values({ teamId: teamRow!.id, key: randomUUID().slice(0, 8), name: 'Logs' })
    .returning({ id: project.id });
  const userId = randomUUID();
  await db.insert(user).values({ id: userId, name: 'Importer', email: `${userId}@example.test` });
  const [job] = await db
    .insert(importJob)
    .values({ projectId: projectRow!.id, createdByUserId: userId, source: 'plane' })
    .returning({ id: importJob.id });
  return job!.id;
}

const brief = (lines: Awaited<ReturnType<typeof readImportJobLog>>) =>
  lines.map(({ level, message, count }) => ({ level, message, count }));

describe('import job log', () => {
  it('keeps a line written again as one, counted, and keeps lines in order', async () => {
    const jobId = await makeJob();
    await appendImportJobLog(jobId, [
      { level: 'info', message: 'Reading Board' },
      { level: 'warn', message: 'Sprints were left out', count: 2 },
    ]);
    await appendImportJobLog(jobId, [
      { level: 'warn', message: 'Sprints were left out' },
      { level: 'info', message: 'Sprints were left out' },
    ]);

    expect(brief(await readImportJobLog(jobId))).toEqual([
      { level: 'info', message: 'Reading Board', count: 1 },
      { level: 'warn', message: 'Sprints were left out', count: 3 },
      { level: 'info', message: 'Sprints were left out', count: 1 },
    ]);
    expect(await countImportJobLog(jobId)).toEqual({ lines: 3, warnings: 1, errors: 0 });
  });

  it('keeps a line written once at a count of 1, in later appends too', async () => {
    const jobId = await makeJob();
    await appendImportJobLog(jobId, [
      { level: 'warn', message: 'Boards were left out', once: true },
    ]);
    await appendImportJobLog(jobId, [
      { level: 'warn', message: 'Boards were left out', count: 3, once: true },
    ]);

    expect(brief(await readImportJobLog(jobId))).toEqual([
      { level: 'warn', message: 'Boards were left out', count: 1 },
    ]);
  });

  it('writes a line on one line, cut to a length, and skips an empty one', async () => {
    const jobId = await makeJob();
    await appendImportJobLog(jobId, [
      { level: 'error', message: 'Jira said:\r\n  bad request\n' },
      { level: 'warn', message: ` ${'x'.repeat(3000)}` },
      { level: 'info', message: ' \n ' },
      { level: 'info', message: `a${' '.repeat(200_000)}b` },
    ]);

    const lines = await readImportJobLog(jobId);
    expect(lines.map((line) => line.message.length)).toEqual([22, 2000, 2000]);
    expect(lines[0]!.message).toBe('Jira said: bad request');
    expect(lines[1]!.message.endsWith('…')).toBe(true);
  });

  it('stops at its limit with a line that says so, and still counts the lines it has', async () => {
    const jobId = await makeJob();
    await db.insert(importJobLog).values(
      Array.from({ length: MAX_IMPORT_LOG_LINES - 1 }, (_, i) => ({
        importJobId: jobId,
        level: 'info',
        message: `line ${i}`,
        lineKey: `key-${i}`,
      })),
    );
    await appendImportJobLog(jobId, [{ level: 'info', message: 'last one in' }]);
    await appendImportJobLog(jobId, [{ level: 'info', message: 'one more' }]);
    await appendImportJobLog(jobId, [
      { level: 'info', message: 'and another' },
      { level: 'info', message: 'last one in' },
    ]);

    const lines = await readImportJobLog(jobId);
    expect(lines).toHaveLength(MAX_IMPORT_LOG_LINES + 1);
    expect(brief(lines.slice(-2))).toEqual([
      { level: 'info', message: 'last one in', count: 2 },
      {
        level: 'warn',
        message: `The log reached ${MAX_IMPORT_LOG_LINES} lines; later lines were left out.`,
        count: 2,
      },
    ]);
  });

  it('goes with its job', async () => {
    const jobId = await makeJob();
    await appendImportJobLog(jobId, [{ level: 'info', message: 'Reading Board' }]);
    await db.delete(importJob).where(eq(importJob.id, jobId));
    expect(await readImportJobLog(jobId)).toEqual([]);
  });
});
