import { describe, it, expect, beforeEach } from 'bun:test';
import { appendImportJobLog, db, importJob, user } from '@repo/db';
import { eq, sql } from 'drizzle-orm';
import { decryptSecret } from '@repo/crypto';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createRole } from '#tests/helpers/roles';

type Client = ReturnType<typeof authedApi>;

async function setupOwnerProject(): Promise<{ api: Client; userId: string }> {
  const owner = await signUpTestUser();
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  return { api, userId: owner.userId };
}

// Adds a member to project MKT through the invite flow, optionally on a custom role.
async function addMember(owner: Client, opts: { roleId?: number } = {}): Promise<Client> {
  const user = await signUpTestUser();
  const invite = await owner
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: user.email, role: 'member' });
  const api = authedApi(user.cookie);
  await api.invites({ token: invite.data!.token }).accept.post();
  if (opts.roleId != null) {
    await owner
      .projects({ projectKey: 'MKT' })
      .members({ userId: user.userId })
      .patch({ role: 'member', roleId: opts.roleId });
  }
  return api;
}

function jobs(api: Client) {
  return api.projects({ projectKey: 'MKT' })['import-jobs'];
}

function entity(api: Client, id: number) {
  return api['import-jobs']({ id });
}

const validBody = {
  baseUrl: 'https://plane.example.com',
  workspaceSlug: 'acme',
  apiToken: 'plane_api_token_123',
  planeProjectId: 'db95831f-b1ff-49e1-91c1-df28cd99bc41',
  planeProjectKey: 'ROOMS',
};

const zeroCounts = { discovered: 0, created: 0 };
const zeroedCounts = {
  issue: zeroCounts,
  comment: zeroCounts,
  label: zeroCounts,
  state: zeroCounts,
  cycle: zeroCounts,
  attachment: zeroCounts,
  checklist: zeroCounts,
  custom_field: zeroCounts,
};

describe('import jobs', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('create', () => {
    it('creates a pending job and never returns the credential', async () => {
      const { api } = await setupOwnerProject();

      const res = await jobs(api).post(validBody);
      expect(res.status).toBe(201);
      expect(res.data).toMatchObject({
        source: 'plane',
        phase: 'discover',
        status: 'pending',
        counts: zeroedCounts,
        lastError: null,
      });
      expect(typeof res.data?.id).toBe('number');
      expect(res.data).not.toHaveProperty('baseUrl');
      expect(res.data).not.toHaveProperty('apiToken');
      expect(res.data).not.toHaveProperty('config');
      expect(res.data).not.toHaveProperty('credentialCiphertext');
    });

    it('defaults unmatchedUserPolicy and accepts stateOverrides', async () => {
      const { api } = await setupOwnerProject();

      const res = await jobs(api).post({
        ...validBody,
        unmatchedUserPolicy: 'skip',
        stateOverrides: { 'plane-state-1': 'started' },
      });
      expect(res.status).toBe(201);
      expect(res.data?.status).toBe('pending');
    });

    it('rejects a missing required field', async () => {
      const { api } = await setupOwnerProject();
      const { baseUrl: _baseUrl, ...withoutBaseUrl } = validBody;
      const res = await jobs(api).post(withoutBaseUrl as never);
      expect(res.status).toBe(400);
    });

    it('rejects a missing planeProjectKey', async () => {
      const { api } = await setupOwnerProject();
      const { planeProjectKey: _planeProjectKey, ...withoutKey } = validBody;
      const res = await jobs(api).post(withoutKey as never);
      expect(res.status).toBe(400);
    });

    it('rejects an empty required field', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api).post({ ...validBody, workspaceSlug: '' });
      expect(res.status).toBe(400);
    });

    it('rejects a malformed baseUrl', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api).post({ ...validBody, baseUrl: 'not a url' });
      expect(res.status).toBe(400);
    });

    it('rejects an unknown unmatchedUserPolicy value', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api).post({ ...validBody, unmatchedUserPolicy: 'bogus' as never });
      expect(res.status).toBe(400);
    });

    it('rejects an unknown stateOverrides category', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api).post({
        ...validBody,
        stateOverrides: { 'plane-state-1': 'bogus' as never },
      });
      expect(res.status).toBe(400);
    });
  });

  describe('list', () => {
    it("lists a project's import jobs, newest first", async () => {
      const { api } = await setupOwnerProject();
      const first = (await jobs(api).post(validBody)).data!;
      const second = (await jobs(api).post({ ...validBody, planeProjectId: 'other-project' }))
        .data!;

      const res = await jobs(api).get();
      expect(res.status).toBe(200);
      expect(res.data?.map((j) => j.id)).toEqual([second.id, first.id]);
    });

    it('names what a job reads once its reader has, and nothing before', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;
      expect(created.sourceProject).toBeNull();

      await db
        .update(importJob)
        .set({ sourceProjectName: 'Website', sourceProjectUrl: 'https://plane.example.com/acme' })
        .where(eq(importJob.id, created.id));
      const [listed] = (await jobs(api).get()).data!;
      expect(listed!.sourceProject).toEqual({
        name: 'Website',
        url: 'https://plane.example.com/acme',
      });
    });

    it('keeps the job of a person whose account is deleted', async () => {
      const { api } = await setupOwnerProject();
      const other = await signUpTestUser();
      const invite = await api
        .projects({ projectKey: 'MKT' })
        .invites.post({ email: other.email, role: 'owner' });
      const otherApi = authedApi(other.cookie);
      await otherApi.invites({ token: invite.data!.token }).accept.post();
      const created = (await jobs(otherApi).post(validBody)).data!;

      expect((await api.god.users({ userId: other.userId }).delete()).status).toBe(204);

      expect((await jobs(api).get()).data?.map((j) => j.id)).toEqual([created.id]);
    });

    it('returns an empty list for a project with no import jobs', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api).get();
      expect(res.status).toBe(200);
      expect(res.data).toEqual([]);
    });
  });

  describe('get status', () => {
    it('returns the status and progress counts of a job', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;

      const res = await entity(api, created.id).get();
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({
        id: created.id,
        phase: 'discover',
        status: 'pending',
        counts: zeroedCounts,
      });
    });

    it('returns 404 for an unknown job id', async () => {
      const { api } = await setupOwnerProject();
      const res = await entity(api, 999999).get();
      expect(res.status).toBe(404);
    });
  });

  describe('pause, resume, cancel', () => {
    for (const action of ['pause', 'cancel', 'resume'] as const) {
      it(`rejects a late ${action} after a terminal write without logging it`, async () => {
        const { api } = await setupOwnerProject();
        const { id } = (await jobs(api).post(validBody)).data!;
        const job = entity(api, id);
        if (action === 'resume') await job.pause.post();
        const terminal =
          action === 'resume'
            ? { status: 'failed', lastError: 'Canceled' }
            : { status: 'completed', phase: 'done' };
        const { request } = await db.transaction(async (tx) => {
          // Hold the terminal write until the API has read the old state and tried to update it.
          await tx
            .update(importJob)
            .set({
              ...terminal,
              credentialCiphertext: null,
              credentialIv: null,
              credentialAuthTag: null,
            })
            .where(eq(importJob.id, id));
          const request = job[action].post();
          for (let n = 0; n < 200; n++) {
            const [waiting] = await tx.execute(sql`
              SELECT pid FROM pg_locks WHERE NOT granted
                AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
            `);
            if (waiting) return { request };
            await Bun.sleep(10);
          }
          throw new Error('Expected a blocked import job update');
        });

        expect((await request).status).toBe(409);
        expect((await job.get()).data).toMatchObject(terminal);
        expect((await job.log.get()).data!.lines).toHaveLength(action === 'resume' ? 2 : 1);
      });
    }

    it('pauses a pending job and resumes it', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;

      const paused = await entity(api, created.id).pause.post();
      expect(paused.status).toBe(200);
      expect(paused.data?.status).toBe('paused');

      const resumed = await entity(api, created.id).resume.post();
      expect(resumed.status).toBe(200);
      expect(resumed.data?.status).toBe('pending');
    });

    it('preserves a real retry cooldown across pause and resume', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;
      const futureRetry = new Date(Date.now() + 59_000);
      await db
        .update(importJob)
        .set({ lastError: 'rate limited', nextAttemptAt: futureRetry })
        .where(eq(importJob.id, created.id));

      await entity(api, created.id).pause.post();
      const resumed = await entity(api, created.id).resume.post();

      expect(resumed.status).toBe(200);
      expect(resumed.data?.status).toBe('pending');
      expect(new Date(resumed.data!.nextAttemptAt).getTime()).toBe(futureRetry.getTime());
    });

    it('resumes immediately when the stored cooldown already elapsed', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;
      await db
        .update(importJob)
        .set({ lastError: 'rate limited', nextAttemptAt: new Date(Date.now() - 1000) })
        .where(eq(importJob.id, created.id));

      await entity(api, created.id).pause.post();
      const before = Date.now();
      const resumed = await entity(api, created.id).resume.post();

      expect(resumed.status).toBe(200);
      expect(new Date(resumed.data!.nextAttemptAt).getTime()).toBeGreaterThanOrEqual(before);
    });

    it('rejects pausing an already-paused job', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;
      await entity(api, created.id).pause.post();

      const res = await entity(api, created.id).pause.post();
      expect(res.status).toBe(409);
    });

    it('rejects resuming a job that is not paused', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;

      const res = await entity(api, created.id).resume.post();
      expect(res.status).toBe(409);
    });

    it('cancels a pending job', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;

      const res = await entity(api, created.id).cancel.post();
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ status: 'failed', lastError: 'Canceled' });
    });

    it('rejects canceling an already-canceled (failed) job', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;
      await entity(api, created.id).cancel.post();

      const res = await entity(api, created.id).cancel.post();
      expect(res.status).toBe(409);
    });

    it('returns 404 pausing, resuming, or canceling an unknown job', async () => {
      const { api } = await setupOwnerProject();
      expect((await entity(api, 999999).pause.post()).status).toBe(404);
      expect((await entity(api, 999999).resume.post()).status).toBe(404);
      expect((await entity(api, 999999).cancel.post()).status).toBe(404);
    });
  });

  describe('log', () => {
    it('names who created, paused, resumed and canceled the job, in order', async () => {
      const { api, userId } = await setupOwnerProject();
      const [owner] = await db.select({ name: user.name }).from(user).where(eq(user.id, userId));
      const created = (await jobs(api).post(validBody)).data!;
      await entity(api, created.id).pause.post();
      await entity(api, created.id).resume.post();
      const canceled = await entity(api, created.id).cancel.post();

      const res = await entity(api, created.id).log.get();
      expect(res.status).toBe(200);
      expect(
        res.data!.lines.map(({ level, message, count }) => ({ level, message, count })),
      ).toEqual(
        ['Created', 'Paused', 'Resumed', 'Canceled'].map((action) => ({
          level: 'info',
          message: `${action} by ${owner!.name}`,
          count: 1,
        })),
      );
      expect(canceled.data!.log).toEqual({ lines: 4, warnings: 0, errors: 0 });
    });

    it('counts a line written again, and the warnings and errors on the job', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;
      const leftOut = { level: 'warn' as const, message: 'Sprints were left out' };
      await appendImportJobLog(created.id, [leftOut, { ...leftOut, count: 2 }]);
      await appendImportJobLog(created.id, [{ level: 'error', message: 'Stopped' }]);

      const log = (await entity(api, created.id).log.get()).data!;
      expect(
        log.lines.slice(1).map(({ level, message, count }) => ({ level, message, count })),
      ).toEqual([
        { level: 'warn', message: 'Sprints were left out', count: 3 },
        { level: 'error', message: 'Stopped', count: 1 },
      ]);
      const job = (await entity(api, created.id).get()).data!;
      expect(job.log).toEqual({ lines: 3, warnings: 1, errors: 1 });
    });

    it('answers 404 for an unknown job and 403 to a member without import_export', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;
      const member = await addMember(api);

      expect((await entity(api, 999999).log.get()).status).toBe(404);
      expect((await entity(member, created.id).log.get()).status).toBe(403);
    });
  });

  describe('test connection', () => {
    it('rejects a missing required field', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api)['test-connection'].post({
        baseUrl: validBody.baseUrl,
        workspaceSlug: validBody.workspaceSlug,
      } as never);
      expect(res.status).toBe(400);
    });

    it('rejects a base URL the SSRF guard refuses', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api)['test-connection'].post({
        baseUrl: 'http://localhost:9999',
        workspaceSlug: validBody.workspaceSlug,
        apiToken: validBody.apiToken,
      });
      expect(res.status).toBe(400);
    });
  });

  describe('plane preview', () => {
    it('rejects a missing required field', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api)['plane-preview'].post({
        baseUrl: validBody.baseUrl,
        workspaceSlug: validBody.workspaceSlug,
        apiToken: validBody.apiToken,
      } as never);
      expect(res.status).toBe(400);
    });

    it('rejects a base URL the SSRF guard refuses', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api)['plane-preview'].post({
        baseUrl: 'http://localhost:9999',
        workspaceSlug: validBody.workspaceSlug,
        apiToken: validBody.apiToken,
        planeProjectId: validBody.planeProjectId,
      });
      expect(res.status).toBe(400);
    });

    it('denies a member whose role lacks the import_export permission', async () => {
      const { api } = await setupOwnerProject();
      const member = await addMember(api);
      const res = await jobs(member)['plane-preview'].post({
        baseUrl: validBody.baseUrl,
        workspaceSlug: validBody.workspaceSlug,
        apiToken: validBody.apiToken,
        planeProjectId: validBody.planeProjectId,
      });
      expect(res.status).toBe(403);
    });
  });

  describe('linear', () => {
    const linearBody = {
      source: 'linear' as const,
      apiToken: 'lin_api_test_key',
      teamId: 'team-ato',
      teamKey: 'ATO',
      projectFilter: 'project' as const,
      projectId: 'proj-tool',
    };

    it('creates a pending Linear job and stores the credential and config the worker reads', async () => {
      const { api } = await setupOwnerProject();

      const res = await jobs(api).post({
        ...linearBody,
        stateOverrides: { 'state-triage': 'unstarted' },
      });

      expect(res.status).toBe(201);
      expect(res.data).toMatchObject({
        source: 'linear',
        phase: 'discover',
        status: 'pending',
        counts: zeroedCounts,
      });
      expect(res.data).not.toHaveProperty('apiToken');
      const [row] = await db.select().from(importJob).where(eq(importJob.id, res.data!.id));
      expect(row!.config).toEqual({
        teamId: 'team-ato',
        teamKey: 'ATO',
        projectFilter: 'project',
        projectId: 'proj-tool',
        unmatchedUserPolicy: 'unassigned',
        stateOverrides: { 'state-triage': 'unstarted' },
      });
      const credential = decryptSecret({
        ciphertext: row!.credentialCiphertext!,
        iv: row!.credentialIv!,
        authTag: row!.credentialAuthTag!,
      });
      expect(JSON.parse(credential)).toEqual({ apiKey: 'lin_api_test_key' });
    });

    it("creates a job for the team's issues with no project, listed next to Plane jobs", async () => {
      const { api } = await setupOwnerProject();
      const plane = (await jobs(api).post(validBody)).data!;

      const { projectId: _projectId, ...team } = linearBody;
      const res = await jobs(api).post({ ...team, projectFilter: 'none' as const });

      expect(res.status).toBe(201);
      const [row] = await db.select().from(importJob).where(eq(importJob.id, res.data!.id));
      expect(row!.config).toMatchObject({ projectFilter: 'none', projectId: null });
      const list = await jobs(api).get();
      expect(list.data?.map((j) => [j.id, j.source])).toEqual([
        [res.data!.id, 'linear'],
        [plane.id, 'plane'],
      ]);
    });

    it('creates a job for the entire team', async () => {
      const { api } = await setupOwnerProject();

      const { projectId: _projectId, ...team } = linearBody;
      const res = await jobs(api).post({ ...team, projectFilter: 'all' as const });

      expect(res.status).toBe(201);
      const [row] = await db.select().from(importJob).where(eq(importJob.id, res.data!.id));
      expect(row!.config).toMatchObject({ projectFilter: 'all', projectId: null });
    });

    it.each([
      ['a missing teamKey', { teamKey: undefined }],
      ['an empty apiToken', { apiToken: '' }],
      ['a blank apiToken', { apiToken: '   ' }],
      ['an unknown projectFilter', { projectFilter: 'some' }],
      ['a project import with no projectId', { projectId: undefined }],
      ['a no-project import with a projectId', { projectFilter: 'none' }],
      ['an entire-team import with a projectId', { projectFilter: 'all' }],
    ])('rejects %s', async (_case, change) => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api).post({ ...linearBody, ...change } as never);
      expect(res.status).toBe(400);
    });

    it('rejects a Plane body sent as a Linear job', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api).post({ ...validBody, source: 'linear' } as never);
      expect(res.status).toBe(400);
    });

    it('rejects a missing or blank field on the Linear endpoints before calling Linear', async () => {
      const { api } = await setupOwnerProject();
      expect((await jobs(api)['linear-test-connection'].post({} as never)).status).toBe(400);
      expect((await jobs(api)['linear-test-connection'].post({ apiToken: '   ' })).status).toBe(
        400,
      );
      expect(
        (await jobs(api)['linear-preview'].post({ apiToken: 'lin_api_test_key' } as never)).status,
      ).toBe(400);
      expect(
        (await jobs(api)['linear-preview'].post({ apiToken: 'lin_api_test_key', teamId: ' ' }))
          .status,
      ).toBe(400);
    });

    it('denies a member whose role lacks the import_export permission', async () => {
      const { api } = await setupOwnerProject();
      const member = await addMember(api);
      expect(
        (await jobs(member)['linear-test-connection'].post({ apiToken: 'lin_api_test_key' }))
          .status,
      ).toBe(403);
      expect(
        (
          await jobs(member)['linear-preview'].post({
            apiToken: 'lin_api_test_key',
            teamId: 'team-ato',
          })
        ).status,
      ).toBe(403);
      expect((await jobs(member).post(linearBody)).status).toBe(403);
    });
  });

  describe('trello', () => {
    const trelloBody = {
      source: 'trello' as const,
      apiKey: 'trellokey1',
      apiToken: 'ATTAtoken1',
      boardId: 'board1',
      archivedCards: 'archive' as const,
    };

    it('creates a pending Trello job and stores the matched members by email', async () => {
      const owner = await signUpTestUser();
      const api = authedApi(owner.cookie);
      await createProject(api, { key: 'MKT', name: 'Marketing' });

      const res = await jobs(api).post({
        ...trelloBody,
        memberMap: { member1: owner.userId, member2: '' },
        stateOverrides: { list1: 'started' },
      });

      expect(res.status).toBe(201);
      expect(res.data).toMatchObject({
        source: 'trello',
        phase: 'discover',
        status: 'pending',
        counts: zeroedCounts,
      });
      const [row] = await db.select().from(importJob).where(eq(importJob.id, res.data!.id));
      expect(row!.config).toEqual({
        boardId: 'board1',
        archivedCards: 'archive',
        memberEmails: { member1: owner.email },
        unmatchedUserPolicy: 'unassigned',
        stateOverrides: { list1: 'started' },
      });
      const credential = decryptSecret({
        ciphertext: row!.credentialCiphertext!,
        iv: row!.credentialIv!,
        authTag: row!.credentialAuthTag!,
      });
      expect(JSON.parse(credential)).toEqual({ apiKey: 'trellokey1', token: 'ATTAtoken1' });
    });

    it('stores no members when none are matched', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api).post({ ...trelloBody, archivedCards: 'skip' as const });
      expect(res.status).toBe(201);
      const [row] = await db.select().from(importJob).where(eq(importJob.id, res.data!.id));
      expect(row!.config).toEqual({
        boardId: 'board1',
        archivedCards: 'skip',
        unmatchedUserPolicy: 'unassigned',
      });
    });

    it('refuses to match a Trello member with someone outside the project', async () => {
      const { api } = await setupOwnerProject();
      const outsider = await signUpTestUser();
      const res = await jobs(api).post({ ...trelloBody, memberMap: { member1: outsider.userId } });
      expect(res.status).toBe(400);
    });

    it.each([
      ['a missing archivedCards', { archivedCards: undefined }],
      ['an unknown archivedCards', { archivedCards: 'keep' }],
      ['a blank boardId', { boardId: '  ' }],
      ['a key that would break the header', { apiKey: 'key", oauth_token="x' }],
      ['a blank token', { apiToken: ' ' }],
    ])('rejects %s', async (_case, change) => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api).post({ ...trelloBody, ...change } as never);
      expect(res.status).toBe(400);
    });

    it('rejects a missing or malformed field on the Trello endpoints before calling Trello', async () => {
      const { api } = await setupOwnerProject();
      expect((await jobs(api)['trello-test-connection'].post({} as never)).status).toBe(400);
      expect(
        (await jobs(api)['trello-test-connection'].post({ apiKey: 'key"', apiToken: 'token' }))
          .status,
      ).toBe(400);
      expect(
        (await jobs(api)['trello-preview'].post({ apiKey: 'key', apiToken: 'token' } as never))
          .status,
      ).toBe(400);
      expect(
        (
          await jobs(api)['trello-preview'].post({
            apiKey: 'key',
            apiToken: 'token',
            boardId: '../x',
          })
        ).status,
      ).toBe(400);
    });

    it('denies a member whose role lacks the import_export permission', async () => {
      const { api } = await setupOwnerProject();
      const member = await addMember(api);
      const credential = { apiKey: 'trellokey1', apiToken: 'ATTAtoken1' };
      expect((await jobs(member)['trello-test-connection'].post(credential)).status).toBe(403);
      expect(
        (await jobs(member)['trello-preview'].post({ ...credential, boardId: 'board1' })).status,
      ).toBe(403);
      expect((await jobs(member).post(trelloBody)).status).toBe(403);
    });
  });

  describe('access', () => {
    it('returns 404 for an unknown project', async () => {
      const { api } = await setupOwnerProject();
      const res = await api.projects({ projectKey: 'NOPE' })['import-jobs'].get();
      expect(res.status).toBe(404);
    });

    it('denies a non-member on project-scoped and entity routes', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;
      const outsider = authedApi((await signUpTestUser()).cookie);

      expect((await jobs(outsider).get()).status).toBe(403);
      expect((await jobs(outsider).post(validBody)).status).toBe(403);
      expect((await entity(outsider, created.id).get()).status).toBe(403);
      expect((await entity(outsider, created.id).pause.post()).status).toBe(403);
    });

    it('denies a member whose role lacks the import_export permission', async () => {
      const { api } = await setupOwnerProject();
      const created = (await jobs(api).post(validBody)).data!;
      const member = await addMember(api);

      expect((await jobs(member).get()).status).toBe(403);
      expect((await jobs(member).post(validBody)).status).toBe(403);
      expect((await entity(member, created.id).get()).status).toBe(403);
      expect((await entity(member, created.id).pause.post()).status).toBe(403);
    });

    it('allows a member whose role grants the import_export permission', async () => {
      const { api } = await setupOwnerProject();
      const role = await createRole(api, 'MKT', {
        name: 'Importer',
        permissions: {
          import_export: { create: true, read: true, edit: true },
          work_items: { read: true, create: true },
        },
      });
      const member = await addMember(api, { roleId: role.data!.id });

      const created = await jobs(member).post(validBody);
      expect(created.status).toBe(201);

      const list = await jobs(member).get();
      expect(list.status).toBe(200);

      const paused = await entity(member, created.data!.id).pause.post();
      expect(paused.status).toBe(200);
    });

    it('always allows the project owner, regardless of role', async () => {
      const { api } = await setupOwnerProject();
      const res = await jobs(api).post(validBody);
      expect(res.status).toBe(201);
    });
  });

  describe('export', () => {
    it("exports the project's states, labels, cycles, and an issue with a comment", async () => {
      const { api } = await setupOwnerProject();
      const view = await api.projects({ projectKey: 'MKT' }).get();
      const columnId = view.data!.columns[0]!.id;

      const label = (
        await api.projects({ projectKey: 'MKT' }).labels.post({ name: 'bug', color: '#ff0000' })
      ).data!;
      const issue = (
        await api
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId, title: 'Fix the thing', labelIds: [label.id] })
      ).data!;
      await api.issues({ issueId: issue.id }).comments.post({ body: 'looking into it' });

      const res = await jobs(api).export.get();
      expect(res.status).toBe(200);
      expect(res.data?.project.key).toBe('MKT');
      expect(res.data?.labels).toContainEqual({ name: 'bug', color: '#ff0000' });

      const exportedIssue = res.data?.issues.find(
        (i) => i.identifier === `MKT-${issue.sequenceNumber}`,
      );
      expect(exportedIssue).toMatchObject({
        title: 'Fix the thing',
        labels: ['bug'],
      });
      expect(exportedIssue?.comments).toMatchObject([{ body: 'looking into it' }]);
    });

    it('keeps assignees, comment authors and linked issues in a project export', async () => {
      const owner = await signUpTestUser();
      const api = authedApi(owner.cookie);
      await createProject(api, { key: 'MKT', name: 'Marketing' });
      const project = api.projects({ projectKey: 'MKT' });
      const columnId = (await project.get()).data!.columns[0]!.id;
      const first = (
        await project.issues.post({
          columnId,
          title: 'First',
          assigneeUserId: owner.userId,
        })
      ).data!;
      const second = (await project.issues.post({ columnId, title: 'Second' })).data!;
      const item = api.issues({ issueId: first.id });
      await item.links.post({ targetIssueId: second.id, kind: 'blocks' });
      await api.issues({ issueId: second.id }).comments.post({ body: 'Waiting' });

      const res = await jobs(api).export.get();
      expect(res.status).toBe(200);
      expect(res.data!.issues).toMatchObject([
        {
          assigneeEmail: owner.email,
          relations: [{ kind: 'blocks', targetIdentifier: `MKT-${second.sequenceNumber}` }],
          comments: [],
        },
        { assigneeEmail: null, comments: [{ authorEmail: owner.email, body: 'Waiting' }] },
      ]);
    });

    it('exports each time entry and sums only the entries of its issue', async () => {
      const owner = await signUpTestUser({ name: 'Sam' });
      const api = authedApi(owner.cookie);
      await createProject(api, { key: 'MKT', name: 'Marketing' });
      const member = await addMember(api);
      const project = api.projects({ projectKey: 'MKT' });
      const columnId = (await project.get()).data!.columns[0]!.id;
      const issueId = (await project.issues.post({ columnId, title: 'Tracked' })).data!.id;
      await project.issues.post({ columnId, title: 'Untracked' });
      const entry = await member.issues({ issueId }).worklogs.post({
        minutes: 15,
        spentOn: '2025-03-03',
      });
      expect(entry.status).toBe(201);
      await api.issues({ issueId }).worklogs.post({
        minutes: 45,
        spentOn: '2025-03-02',
        note: 'Review',
      });

      const res = await jobs(api).export.get();
      expect(res.status).toBe(200);
      const [tracked, untracked] = res.data!.issues;
      expect(tracked).toMatchObject({ title: 'Tracked', loggedMinutes: 60 });
      expect(tracked!.worklogs).toMatchObject([
        { authorName: entry.data!.userName, minutes: 15, note: null },
        { authorName: 'Sam', authorEmail: owner.email, minutes: 45, note: 'Review' },
      ]);
      expect(new Date(tracked!.worklogs[1]!.spentOn).toISOString().slice(0, 10)).toBe('2025-03-02');
      expect(untracked).toMatchObject({ title: 'Untracked', loggedMinutes: 0, worklogs: [] });
    });

    it('denies a member whose role lacks the import_export permission', async () => {
      const { api } = await setupOwnerProject();
      const member = await addMember(api);
      const res = await jobs(member).export.get();
      expect(res.status).toBe(403);
    });
  });
});
