import { describe, it, expect, beforeEach } from 'bun:test';
import { db, issueWorklog } from '@repo/db';
import { sql } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { addProjectMember } from '#tests/helpers/members';
import { resetDb } from '#tests/helpers/db';

// The time logged on an issue: one entry per stretch of work, each belonging to the
// member who logged it. The entries are read on their own
// (GET /issues/:issueId/worklogs); the issue payload carries their sum as
// `loggedMinutes`. A member owns their entries — changing or deleting someone
// else's is a project owner's call, no matter what the role matrix grants.

interface Setup {
  asOwner: Api;
  columnId: number;
}

async function setupProject(): Promise<Setup> {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  return { asOwner, columnId: view.data!.columns[0].id };
}

function createIssue(client: Api, columnId: number, title = 'Task') {
  return client.projects({ projectKey: 'MKT' }).issues.post({ columnId, title });
}

const today = () => new Date().toISOString().slice(0, 10);

function dayFromToday(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function log(
  client: Api,
  issueId: number,
  body: { minutes: number; spentOn?: string; note?: string | null },
) {
  return client.issues({ issueId }).worklogs.post({ spentOn: today(), ...body });
}

async function entriesOf(client: Api, issueId: number) {
  const res = await client.issues({ issueId }).worklogs.get();
  return res.data!;
}

async function read(client: Api, issueId: number) {
  const res = await client.issues({ issueId }).get();
  return res.data!;
}

// spentOn is a date column, which the Treaty client revives into a Date; the day it
// names is what the tests assert.
function day(value: unknown): string {
  return new Date(value as string).toISOString().slice(0, 10);
}

async function feedActions(client: Api, issueId: number) {
  const res = await client.issues({ issueId }).feed.get({ query: {} });
  return res.data!.items.map((item) => item.action);
}

describe('worklogs', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('logging time', () => {
    it('stores the minutes, the day and the note, and sums them on the issue', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      const res = await log(asOwner, issue.id, { minutes: 90, note: 'Pairing on the parser' });
      expect(res.status).toBe(201);
      expect(res.data).toMatchObject({
        issueId: issue.id,
        minutes: 90,
        note: 'Pairing on the parser',
      });
      expect(day(res.data!.spentOn)).toBe(today());
      expect(await read(asOwner, issue.id)).toMatchObject({ loggedMinutes: 90 });
    });

    it('logs on an earlier day and leaves the note unset', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      const res = await log(asOwner, issue.id, { minutes: 30, spentOn: dayFromToday(-3) });
      expect(res.status).toBe(201);
      expect(res.data).toMatchObject({ minutes: 30, note: null });
      expect(day(res.data!.spentOn)).toBe(dayFromToday(-3));
    });

    it('takes the day that has started in the earliest time zone', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const spentOn = new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);

      expect((await log(asOwner, issue.id, { minutes: 60, spentOn })).status).toBe(201);
    });

    it('rejects a day in the future with 400', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      const res = await log(asOwner, issue.id, { minutes: 60, spentOn: dayFromToday(2) });
      expect(res.status).toBe(400);
      expect(await entriesOf(asOwner, issue.id)).toEqual([]);
    });

    it('rejects a day that is not a date with 400', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      expect((await log(asOwner, issue.id, { minutes: 60, spentOn: 'yesterday' })).status).toBe(
        400,
      );
    });

    it('rejects no time and a time of zero with 400', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      expect(
        (
          await asOwner
            .issues({ issueId: issue.id })
            .worklogs.post({ spentOn: today() } as unknown as { minutes: number; spentOn: string })
        ).status,
      ).toBe(400);
      expect((await log(asOwner, issue.id, { minutes: 0 })).status).toBe(400);
    });

    it('takes up to 24 hours in one entry', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      expect((await log(asOwner, issue.id, { minutes: 24 * 60 })).status).toBe(201);
      expect((await log(asOwner, issue.id, { minutes: 24 * 60 + 1 })).status).toBe(400);
    });

    it('keeps the board readable when the entries add up past the int range', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const max = 2_147_483_647;
      await log(asOwner, issue.id, { minutes: 1 });
      await log(asOwner, issue.id, { minutes: 1 });
      // An import can bring entries longer than the 24 hours the route takes.
      await db.update(issueWorklog).set({ minutes: max });

      const board = await asOwner.projects({ projectKey: 'MKT' }).issues.get({ query: {} });
      expect(board.status).toBe(200);
      expect((await read(asOwner, issue.id)).loggedMinutes).toBe(2 * max);
    });

    it('rejects a note over 500 characters with 400', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      expect((await log(asOwner, issue.id, { minutes: 15, note: 'x'.repeat(501) })).status).toBe(
        400,
      );
      expect((await log(asOwner, issue.id, { minutes: 15, note: 'x'.repeat(500) })).status).toBe(
        201,
      );
    });

    it('keeps each member on their own entry and sums both onto the issue', async () => {
      const { asOwner, columnId } = await setupProject();
      const asMember = await addProjectMember(asOwner, 'MKT');
      const issue = (await createIssue(asOwner, columnId)).data!;

      await log(asOwner, issue.id, { minutes: 120 });
      await log(asMember, issue.id, { minutes: 45 });

      const entries = await entriesOf(asOwner, issue.id);
      expect(entries).toHaveLength(2);
      expect(new Set(entries.map((entry) => entry.userId)).size).toBe(2);
      expect(await read(asOwner, issue.id)).toMatchObject({ loggedMinutes: 165 });
    });

    it('lists the entries newest day first', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      await log(asOwner, issue.id, { minutes: 60, spentOn: dayFromToday(-2) });
      await log(asOwner, issue.id, { minutes: 30, spentOn: today() });

      expect((await entriesOf(asOwner, issue.id)).map((entry) => entry.minutes)).toEqual([30, 60]);
    });

    it('denies a non-member with 403', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const outsider = await signUpTestUser();

      expect((await log(authedApi(outsider.cookie), issue.id, { minutes: 60 })).status).toBe(403);
    });
  });

  describe('changing and deleting an entry', () => {
    it('changes the time, the day and the note of an own entry', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const entry = (await log(asOwner, issue.id, { minutes: 60 })).data!;

      const res = await asOwner
        .worklogs({ worklogId: entry.id })
        .patch({ minutes: 75, spentOn: dayFromToday(-1), note: 'Review too' });
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ minutes: 75, note: 'Review too' });
      expect(day(res.data!.spentOn)).toBe(dayFromToday(-1));
      expect(await read(asOwner, issue.id)).toMatchObject({ loggedMinutes: 75 });
    });

    it('rejects moving an entry to a future day with 400', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const entry = (await log(asOwner, issue.id, { minutes: 60 })).data!;

      const res = await asOwner
        .worklogs({ worklogId: entry.id })
        .patch({ spentOn: dayFromToday(2) });
      expect(res.status).toBe(400);
    });

    it('deletes an own entry and lowers the sum by that entry alone', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const kept = (await log(asOwner, issue.id, { minutes: 60 })).data!;
      const entry = (await log(asOwner, issue.id, { minutes: 30 })).data!;

      expect((await asOwner.worklogs({ worklogId: entry.id }).delete()).status).toBe(204);
      expect(await read(asOwner, issue.id)).toMatchObject({ loggedMinutes: 60 });
      expect((await entriesOf(asOwner, issue.id)).map((e) => e.id)).toEqual([kept.id]);
    });

    // The default member role carries work_items delete, so this member may delete
    // the issue itself and still not touch what someone else logged on it.
    it("answers 403 on another member's entry for a member who is not an owner", async () => {
      const { asOwner, columnId } = await setupProject();
      const asMember = await addProjectMember(asOwner, 'MKT');
      const issue = (await createIssue(asOwner, columnId)).data!;
      const entry = (await log(asOwner, issue.id, { minutes: 60 })).data!;

      expect((await asMember.worklogs({ worklogId: entry.id }).patch({ minutes: 5 })).status).toBe(
        403,
      );
      expect((await asMember.worklogs({ worklogId: entry.id }).delete()).status).toBe(403);
      expect(await read(asOwner, issue.id)).toMatchObject({ loggedMinutes: 60 });
    });

    it("lets a project owner change another member's entry", async () => {
      const { asOwner, columnId } = await setupProject();
      const asMember = await addProjectMember(asOwner, 'MKT');
      const issue = (await createIssue(asOwner, columnId)).data!;
      const entry = (await log(asMember, issue.id, { minutes: 60 })).data!;

      expect((await asOwner.worklogs({ worklogId: entry.id }).patch({ minutes: 30 })).status).toBe(
        200,
      );
      expect((await asOwner.worklogs({ worklogId: entry.id }).delete()).status).toBe(204);
    });

    it('answers 404 for an entry that does not exist', async () => {
      const { asOwner } = await setupProject();

      expect((await asOwner.worklogs({ worklogId: 999999 }).delete()).status).toBe(404);
      expect((await asOwner.worklogs({ worklogId: 999999 }).patch({ minutes: 5 })).status).toBe(
        404,
      );
    });
  });

  describe('activity', () => {
    it('writes an entry to the feed for logging, changing and deleting', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const entry = (await log(asOwner, issue.id, { minutes: 60 })).data!;
      await asOwner.worklogs({ worklogId: entry.id }).patch({ minutes: 90 });
      await asOwner.worklogs({ worklogId: entry.id }).delete();

      expect((await feedActions(asOwner, issue.id)).filter((a) => a === 'worklog')).toHaveLength(3);
    });

    it('carries the time and the day, and what a change replaced', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const entry = (await log(asOwner, issue.id, { minutes: 90, spentOn: dayFromToday(-1) }))
        .data!;
      await asOwner.worklogs({ worklogId: entry.id }).patch({ minutes: 120, spentOn: today() });

      const feed = (await asOwner.issues({ issueId: issue.id }).feed.get({ query: {} })).data!;
      const changed = feed.items.find((item) => item.action === 'worklog')!;
      expect(changed.payload.from).toMatchObject({ value: '1h 30m' });
      expect(day(changed.payload.from!.date)).toBe(dayFromToday(-1));
      expect(changed.payload.to).toMatchObject({ value: '2h' });
      expect(day(changed.payload.to!.date)).toBe(today());
    });

    it('leaves the feed alone when a patch changes neither the time nor the day', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const entry = (await log(asOwner, issue.id, { minutes: 60 })).data!;
      await asOwner.worklogs({ worklogId: entry.id }).patch({ note: 'Typo fixed' });

      expect((await feedActions(asOwner, issue.id)).filter((a) => a === 'worklog')).toHaveLength(1);
    });
  });

  it('deletes the entries with the issue', async () => {
    const { asOwner, columnId } = await setupProject();
    const issue = (await createIssue(asOwner, columnId)).data!;
    const entry = (await log(asOwner, issue.id, { minutes: 60 })).data!;

    await asOwner.issues({ issueId: issue.id }).delete();

    expect((await asOwner.worklogs({ worklogId: entry.id }).delete()).status).toBe(404);
  });

  describe('daily limit', () => {
    async function setupLimit(dailyLimitMinutes: number) {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const setLimit = (minutes: number) =>
        asOwner.projects({ projectKey: 'MKT' }).settings.estimates.patch({
          points: false,
          time: false,
          logging: true,
          dailyLimitMinutes: minutes,
        });
      await setLimit(dailyLimitMinutes);
      return { asOwner, columnId, issue, setLimit };
    }

    it('refuses the entry that takes a day past the limit', async () => {
      const { asOwner, issue } = await setupLimit(480);

      expect((await log(asOwner, issue.id, { minutes: 300 })).status).toBe(201);
      const refused = await log(asOwner, issue.id, { minutes: 181 });
      expect(refused.status).toBe(400);
      expect(refused.error?.value).toMatchObject({
        error: 'One person can log up to 8h a day on this issue, and 5h is already logged',
      });
      expect((await log(asOwner, issue.id, { minutes: 180 })).status).toBe(201);
    });

    it('counts each day, issue and person apart', async () => {
      const { asOwner, columnId, issue } = await setupLimit(480);
      const other = (await createIssue(asOwner, columnId, 'Other')).data!;
      const asMember = await addProjectMember(asOwner, 'MKT');
      const full = { minutes: 480 };

      expect((await log(asOwner, issue.id, full)).status).toBe(201);
      expect((await log(asOwner, issue.id, { ...full, spentOn: dayFromToday(-1) })).status).toBe(
        201,
      );
      expect((await log(asOwner, other.id, full)).status).toBe(201);
      expect((await log(asMember, issue.id, full)).status).toBe(201);
    });

    it('lets only one of two entries saved together through', async () => {
      const { asOwner, issue } = await setupLimit(480);
      const both = await Promise.all([1, 2].map(() => log(asOwner, issue.id, { minutes: 300 })));
      expect(both.map((res) => res.status).sort()).toEqual([201, 400]);
    });

    it('checks the combined day and minutes when two edits overlap', async () => {
      const { asOwner, issue } = await setupLimit(480);
      await log(asOwner, issue.id, { minutes: 300 });
      const entry = (await log(asOwner, issue.id, { minutes: 60, spentOn: dayFromToday(-1) }))
        .data!;
      const client = asOwner.worklogs({ worklogId: entry.id });

      const edits = await db.transaction(async (tx) => {
        // Keep both edits in flight until they have reached their first contended lock.
        await tx.execute(sql`SELECT id FROM issue WHERE id = ${issue.id} FOR NO KEY UPDATE`);
        const move = client.patch({ spentOn: today() });
        const extend = client.patch({ minutes: 300 });
        for (let n = 0; n < 200; n++) {
          const [row] = await tx.execute(sql`
            SELECT count(*) AS waiting FROM pg_locks WHERE NOT granted AND
              (pg_backend_pid() = ANY(pg_blocking_pids(pid)) OR EXISTS (
                SELECT 1 FROM unnest(pg_blocking_pids(pid)) AS blocker
                WHERE pg_backend_pid() = ANY(pg_blocking_pids(blocker))
              ))
          `);
          if (Number(row.waiting) >= 2) return { move, extend };
          await Bun.sleep(10);
        }
        throw new Error('Expected both worklog edits to wait');
      });
      const results = await Promise.all([edits.move, edits.extend]);
      expect(results.map((res) => res.status).sort()).toEqual([200, 400]);
      const entries = await entriesOf(asOwner, issue.id);
      const total = entries
        .filter((e) => day(e.spentOn) === today())
        .reduce((sum, e) => sum + e.minutes, 0);
      expect(total).toBeLessThanOrEqual(480);
    });

    it('checks a changed entry against the rest of its day', async () => {
      const { asOwner, issue } = await setupLimit(480);
      await log(asOwner, issue.id, { minutes: 300 });
      const entry = (await log(asOwner, issue.id, { minutes: 60, spentOn: dayFromToday(-1) }))
        .data!;
      const change = async (patch: { minutes?: number; spentOn?: string }) =>
        (await asOwner.worklogs({ worklogId: entry.id }).patch(patch)).status;

      expect(await change({ minutes: 480 })).toBe(200);
      expect(await change({ minutes: 481 })).toBe(400);
      expect(await change({ spentOn: today() })).toBe(400);
      expect(await change({ minutes: 180, spentOn: today() })).toBe(200);
    });

    it('lets an entry past a later limit be lowered and its note changed', async () => {
      const { asOwner, issue, setLimit } = await setupLimit(600);
      const entry = (await log(asOwner, issue.id, { minutes: 600 })).data!;
      await setLimit(240);
      const change = async (patch: { minutes: number; note?: string }) =>
        (await asOwner.worklogs({ worklogId: entry.id }).patch(patch)).status;

      expect(await change({ minutes: 600, note: 'Review' })).toBe(200);
      expect(await change({ minutes: 480 })).toBe(200);
      expect(await change({ minutes: 540 })).toBe(400);
    });
  });
});
