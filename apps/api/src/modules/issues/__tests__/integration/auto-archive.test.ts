import { describe, it, expect, beforeEach } from 'bun:test';
import { db, issue, issueActivity } from '@repo/db';
import { eq, sql } from 'drizzle-orm';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { sweepStaleIssues } from '../../auto-archive';

// The sweep the api runs in the background. Inactivity is the whole point of it, and
// no route can move an issue's updated_at or its feed entries into the past, so those
// are set directly; everything else goes through the API.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const columns = (await api.projects({ projectKey: 'MKT' }).get()).data!.columns;
  const done = columns.find((c) => c.stateType === 'completed')!;
  const todo = columns.find((c) => c.stateType === 'unstarted')!;
  await api.projects({ projectKey: 'MKT' }).settings['auto-archive'].patch({
    completedDays: 14,
    canceledDays: null,
  });
  return { api, doneId: done.id, todoId: todo.id };
}

async function addIssue(api: ReturnType<typeof authedApi>, columnId: number, title: string) {
  const created = (await api.projects({ projectKey: 'MKT' }).issues.post({ columnId, title }))
    .data!;
  return created.id;
}

// The issue as if nothing had happened to it for `days`: no edit and no feed entry.
async function backdate(issueId: number, days: number) {
  const past = sql`now() - make_interval(days => ${days})`;
  await db.update(issue).set({ updatedAt: past }).where(eq(issue.id, issueId));
  await db.update(issueActivity).set({ createdAt: past }).where(eq(issueActivity.issueId, issueId));
}

describe('auto-archive sweep', () => {
  beforeEach(resetDb);

  it('archives an issue idle past the threshold and logs it', async () => {
    const { api, doneId } = await setup();
    const issueId = await addIssue(api, doneId, 'Shipped');
    await backdate(issueId, 20);

    expect(await sweepStaleIssues()).toBe(1);

    expect((await api.issues({ issueId }).get()).data!.archivedAt).not.toBeNull();
    const feed = (await api.issues({ issueId }).feed.get()).data!;
    expect(feed.items.map((entry) => entry.action)).toContain('archived');
  });

  it('sends issue.updated with the sweep as a system actor', async () => {
    const { api, doneId } = await setup();
    const webhookId = (
      await api.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'https://example.com/hook',
        events: ['issue.updated'],
      })
    ).data!.id;
    const issueId = await addIssue(api, doneId, 'Shipped');
    await backdate(issueId, 20);

    await sweepStaleIssues();

    const deliveries = (await api.webhooks({ webhookId }).deliveries.get()).data!.items;
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].payload).toMatchObject({
      actor: { type: 'system', id: null, name: 'Auto-archive' },
      data: { id: issueId },
    });
  });

  it('leaves an issue that is still active, recently touched, or in a live column', async () => {
    const { api, doneId, todoId } = await setup();
    const recent = await addIssue(api, doneId, 'Just done');
    const open = await addIssue(api, todoId, 'In progress');
    await backdate(open, 20);

    expect(await sweepStaleIssues()).toBe(0);

    expect((await api.issues({ issueId: recent }).get()).data!.archivedAt).toBeNull();
    expect((await api.issues({ issueId: open }).get()).data!.archivedAt).toBeNull();
  });

  it('counts a comment as activity until it is older than the threshold', async () => {
    const { api, doneId } = await setup();
    const issueId = await addIssue(api, doneId, 'Shipped');
    await backdate(issueId, 20);
    await api.issues({ issueId }).comments.post({ body: 'Still checking the rollout' });

    expect(await sweepStaleIssues()).toBe(0);
    expect((await api.issues({ issueId }).get()).data!.archivedAt).toBeNull();

    await backdate(issueId, 20);
    expect(await sweepStaleIssues()).toBe(1);
  });

  it('counts an edited comment and a work log as activity', async () => {
    const { api, doneId } = await setup();
    const commented = await addIssue(api, doneId, 'Commented');
    const comment = (await api.issues({ issueId: commented }).comments.post({ body: 'Draft' }))
      .data!;
    await backdate(commented, 20);
    await api.comments({ commentId: comment.id }).patch({ body: 'Final' });
    const logged = await addIssue(api, doneId, 'Logged');
    await backdate(logged, 20);
    await api
      .issues({ issueId: logged })
      .worklogs.post({ minutes: 30, spentOn: new Date().toISOString().slice(0, 10) });

    expect(await sweepStaleIssues()).toBe(0);
  });

  it('leaves the issues of an archived project', async () => {
    const { api, doneId } = await setup();
    const issueId = await addIssue(api, doneId, 'Shipped');
    await backdate(issueId, 20);
    const project = (await api.projects({ projectKey: 'MKT' }).get()).data!.project;
    await api.teams({ teamId: project.teamId }).projects({ projectId: project.id }).archive.post();

    expect(await sweepStaleIssues()).toBe(0);

    expect((await api.issues({ issueId }).get()).data!.archivedAt).toBeNull();
  });

  it('does nothing on a second pass over the issues it already archived', async () => {
    const { api, doneId } = await setup();
    const issueId = await addIssue(api, doneId, 'Shipped');
    await backdate(issueId, 20);
    await sweepStaleIssues();

    expect(await sweepStaleIssues()).toBe(0);
  });
});
