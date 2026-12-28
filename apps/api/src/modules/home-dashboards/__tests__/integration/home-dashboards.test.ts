import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';

// The owner's workspace holds two teams: Product with MKT and DOC, and Ops with OPS. The
// member reads MKT alone; the outsider has a workspace of their own with OWN.
async function setup() {
  const owner = await signUpTestUser();
  const outsider = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  const asOutsider = authedApi(outsider.cookie);
  const mkt = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const doc = (await createProject(asOwner, { key: 'DOC', name: 'Docs' })).data!;
  const ops = (
    await asOwner.teams.post({ name: 'Ops', slug: 'ops', workspaceId: owner.workspaceId! })
  ).data!;
  await asOwner.teams({ teamId: ops.id }).projects.post({ name: 'Ops', key: 'OPS' });
  const own = (await createProject(asOutsider, { key: 'OWN', name: 'Own' })).data!;
  const asMember = await addProjectMember(asOwner, 'MKT');
  return { owner, outsider, asOwner, asMember, asOutsider, mkt, doc, ops, own };
}

const names = async (api: Api) =>
  (await api['home-dashboards'].get()).data!.map((dashboard) => dashboard.name);

describe('home dashboards', () => {
  beforeEach(resetDb);

  it('lets a workspace owner make a shared dashboard with its layout', async () => {
    const { owner, asOwner, ops, mkt } = await setup();
    const layout = [{ i: 'a', type: 'stat', x: 0, y: 0, w: 3, h: 2 }];

    const res = await asOwner['home-dashboards'].post({
      name: 'Company',
      layout,
      teamIds: [ops.id],
      projectIds: [mkt.id],
    });

    expect(res.status).toBe(201);
    expect(res.data).toMatchObject({
      name: 'Company',
      workspaceId: owner.workspaceId!,
      layout,
      isPrivate: false,
      teamIds: [ops.id],
      projectIds: [mkt.id],
    });
    expect(await names(asOwner)).toEqual(['Company']);
  });

  it('shows a shared one to whoever reads a project of it, with those projects alone', async () => {
    const { asOwner, asMember, asOutsider, ops, mkt, doc } = await setup();
    const post = asOwner['home-dashboards'].post;
    await post({ name: 'All', teamIds: [ops.id], projectIds: [mkt.id, doc.id] });
    await post({ name: 'Docs', teamIds: [], projectIds: [doc.id] });

    expect((await asMember['home-dashboards'].get()).data).toMatchObject([
      { name: 'All', teamIds: [], projectIds: [mkt.id] },
    ]);
    expect(await names(asOutsider)).toEqual([]);
  });

  it('keeps a private one to its owner', async () => {
    const { asOwner, asMember, mkt } = await setup();

    const res = await asMember['home-dashboards'].post({
      name: 'Mine',
      teamIds: [],
      projectIds: [mkt.id],
      isPrivate: true,
    });

    expect(res.status).toBe(201);
    expect(await names(asMember)).toEqual(['Mine']);
    expect(await names(asOwner)).toEqual([]);
    const byOwner = asOwner['home-dashboards']({ dashboardId: res.data!.id });
    expect((await byOwner.patch({ name: 'X' })).status).toBe(404);
    expect((await byOwner.delete()).status).toBe(404);
  });

  it('refuses a member to share, change or delete a shared one', async () => {
    const { asOwner, asMember, mkt } = await setup();
    const sources = { teamIds: [], projectIds: [mkt.id] };
    const shared = (await asOwner['home-dashboards'].post({ name: 'Company', ...sources })).data!;
    const mine = (
      await asMember['home-dashboards'].post({ name: 'Mine', ...sources, isPrivate: true })
    ).data!;

    const byMember = asMember['home-dashboards'];
    expect((await byMember.post({ name: 'Two', ...sources })).status).toBe(403);
    expect((await byMember({ dashboardId: shared.id }).patch({ name: 'X' })).status).toBe(403);
    expect((await byMember({ dashboardId: shared.id }).delete()).status).toBe(403);
    expect((await byMember({ dashboardId: mine.id }).patch({ isPrivate: false })).status).toBe(403);
  });

  it('changes the name, layout and sources, and deletes', async () => {
    const { asOwner, ops, mkt } = await setup();
    const { id } = (
      await asOwner['home-dashboards'].post({
        name: 'Company',
        teamIds: [],
        projectIds: [mkt.id],
      })
    ).data!;
    const one = asOwner['home-dashboards']({ dashboardId: id });

    const res = await one.patch({ name: 'Ops', layout: [], teamIds: [ops.id], projectIds: [] });

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ name: 'Ops', teamIds: [ops.id], projectIds: [] });
    expect((await one.delete()).status).toBe(204);
    expect(await names(asOwner)).toEqual([]);
  });

  it('refuses to hold nothing, or a project of another workspace', async () => {
    const { asOwner, mkt, own } = await setup();
    const post = (projectIds: number[]) =>
      asOwner['home-dashboards'].post({ name: 'X', teamIds: [], projectIds });

    expect((await post([])).status).toBe(400);
    expect((await post([own.id])).status).toBe(404);
    const { id } = (await post([mkt.id])).data!;
    const emptied = await asOwner['home-dashboards']({ dashboardId: id }).patch({ projectIds: [] });
    expect(emptied.status).toBe(400);
  });
});

describe('analytics over several projects', () => {
  beforeEach(resetDb);

  // One open issue in each of MKT and DOC, which start from the same default columns.
  async function withIssues() {
    const base = await setup();
    for (const projectKey of ['MKT', 'DOC']) {
      const { columns } = (await base.asOwner.projects({ projectKey }).get()).data!;
      const columnId = columns.find((column) => column.stateType === 'unstarted')!.id;
      await base.asOwner.projects({ projectKey }).issues.post({ columnId, title: projectKey });
    }
    return { ...base, both: `${base.mkt.id},${base.doc.id}` };
  }

  it('counts columns of one name as one', async () => {
    const { asOwner, both } = await withIssues();
    const one = await asOwner
      .projects({ projectKey: 'MKT' })
      .analytics.breakdown.get({ query: { by: 'status' } });

    const res = await asOwner.analytics.breakdown.get({
      query: { by: 'status', projectIds: both },
    });

    expect(res.status).toBe(200);
    expect(res.data!.map((item) => item.label)).toEqual(one.data!.map((item) => item.label));
    expect(res.data!.map((item) => item.count).sort()).toEqual(
      one.data!.map((item) => item.count * 2).sort(),
    );
  });

  it('leaves out a project the caller does not read', async () => {
    const { asOwner, asMember, asOutsider, mkt, doc, both } = await withIssues();
    const projectsOf = async (api: Api) =>
      (await api.analytics.activity.get({ query: { projectIds: both } })).data!.items.map(
        (item) => item.projectId,
      );

    expect(new Set(await projectsOf(asOwner))).toEqual(new Set([mkt.id, doc.id]));
    expect(new Set(await projectsOf(asMember))).toEqual(new Set([mkt.id]));
    expect(await projectsOf(asOutsider)).toEqual([]);
  });

  it('answers every metric, with no project too', async () => {
    const { asOwner, both } = await withIssues();
    for (const projectIds of [both, undefined]) {
      const query = { projectIds };
      const answers = await Promise.all([
        asOwner.analytics.breakdown.get({ query: { ...query, by: 'type' } }),
        asOwner.analytics.pulse.get({ query }),
        asOwner.analytics.throughput.get({ query: { ...query, weeks: 4 } }),
        asOwner.analytics.burnup.get({ query }),
        asOwner.analytics.activity.get({ query }),
        asOwner.analytics['agent-runs'].get({ query }),
        asOwner.analytics['agent-run-stats'].get({ query }),
        asOwner.analytics['webhook-stats'].get({ query }),
        asOwner.analytics['agent-workload'].get({ query }),
      ]);
      expect(answers.map((answer) => answer.status)).toEqual(Array(9).fill(200));
    }
  });

  it('refuses an initiative no counted project reaches and a malformed list', async () => {
    const { asOwner, both } = await withIssues();
    const burnup = await asOwner.analytics.burnup.get({
      query: { projectIds: both, initiativeId: 999999 },
    });
    expect(burnup.status).toBe(404);
    const malformed = await asOwner.analytics.pulse.get({ query: { projectIds: 'a,b' } });
    expect(malformed.status as number).toBe(400);
  });
});
