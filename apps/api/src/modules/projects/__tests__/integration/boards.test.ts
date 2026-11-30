import { describe, it, expect, beforeEach } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';

// The boards of several projects in one call: each project's setup, board issues and
// planned cycles, for the projects the caller may read work items in.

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

describe('project boards', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('returns the setup, the board issues and the cycles of each project asked for', async () => {
    const { asOwner, mkt, ops, task } = await setup();

    const res = await asOwner.projects.boards.get({
      query: { ids: `${mkt.id},${ops.id},x,999999` },
    });

    expect(res.status).toBe(200);
    const boards = res.data!;
    expect(boards.map((b) => b.project.id).sort()).toEqual([mkt.id, ops.id].sort());
    const mktBoard = boards.find((b) => b.project.id === mkt.id)!;
    expect(mktBoard.columns.length).toBeGreaterThan(0);
    expect(mktBoard.issues.map((i) => i.id)).toEqual([task.id]);
    expect(mktBoard.viewer.role).toBe('owner');
    expect(Array.isArray(mktBoard.plannedCycles)).toBe(true);
  });

  it('leaves out a project the caller does not reach', async () => {
    const { asOwner, mkt, ops } = await setup();
    const asMember = await addProjectMember(asOwner, 'MKT');

    const res = await asMember.projects.boards.get({ query: { ids: `${mkt.id},${ops.id}` } });

    expect(res.status).toBe(200);
    expect(res.data!.map((b) => b.project.id)).toEqual([mkt.id]);
  });
});
