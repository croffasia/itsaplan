import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';

async function setup() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  const mkt = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const ops = (await createProject(asOwner, { key: 'OPS', name: 'Operations' })).data!;
  const columns = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns;
  const task = (
    await asOwner
      .projects({ projectKey: 'MKT' })
      .issues.post({ columnId: columns[0].id, title: 'Task' })
  ).data!;
  return { asOwner, mkt, ops, task };
}

describe('work items of several projects', () => {
  beforeEach(resetDb);

  it('returns the setup, the board issues and the cycles of each project asked for', async () => {
    const { asOwner, mkt, ops, task } = await setup();

    const res = await asOwner.projects['work-items'].get({
      query: { ids: `${mkt.id},${ops.id},999999` },
    });

    expect(res.status).toBe(200);
    const loaded = res.data!;
    expect(loaded.map((one) => one.project.id).sort()).toEqual([mkt.id, ops.id].sort());
    const marketing = loaded.find((one) => one.project.id === mkt.id)!;
    expect(marketing.columns.length).toBeGreaterThan(0);
    expect(marketing.issues.map((issue) => issue.id)).toEqual([task.id]);
    expect(marketing.viewer.role).toBe('owner');
    expect(marketing.plannedCycles).toEqual([]);
  });

  it('answers for each project what its own routes answer', async () => {
    const { asOwner, mkt, ops } = await setup();
    const opsColumns = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!.columns;
    await asOwner
      .projects({ projectKey: 'OPS' })
      .issues.post({ columnId: opsColumns[1].id, title: 'Ops task' });
    await asOwner.projects({ projectKey: 'OPS' }).labels.post({ name: 'Ops', color: '#22c55e' });

    const loaded = (
      await asOwner.projects['work-items'].get({ query: { ids: `${mkt.id},${ops.id}` } })
    ).data!;

    for (const key of ['MKT', 'OPS']) {
      const { issues, plannedCycles: _, ...scaffold } = loaded.find((p) => p.project.key === key)!;
      const own = asOwner.projects({ projectKey: key });
      expect(scaffold).toEqual((await own.get()).data! as typeof scaffold);
      expect(issues).toEqual((await own.issues.board.get()).data!.issues);
    }
  });

  it('leaves out a project the caller does not reach', async () => {
    const { asOwner, mkt, ops } = await setup();
    const asMember = await addProjectMember(asOwner, 'MKT');

    const res = await asMember.projects['work-items'].get({
      query: { ids: `${mkt.id},${ops.id}` },
    });

    expect(res.status).toBe(200);
    expect(res.data!.map((one) => one.project.id)).toEqual([mkt.id]);
  });

  it('refuses a list that is not of ids', async () => {
    const { asOwner } = await setup();

    const res = await asOwner.projects['work-items'].get({ query: { ids: '1,x' } });

    expect(res.status).toBe(400);
  });
});
