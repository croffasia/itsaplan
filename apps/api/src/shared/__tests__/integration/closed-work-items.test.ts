import { beforeEach, describe, expect, it } from 'bun:test';
import { db, teamRole } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { fullPermissions } from '#shared/permissions';

const read = { read: true };

// A project with one work item.
async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const created = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const { id: projectId, teamId } = created.data!;
  const { columns } = (await inProject(asOwner).get()).data!;
  const issue = await inProject(asOwner).issues.post({
    columnId: columns[1].id,
    title: 'Fix login',
  });
  // A member on a role that holds everything, and only `workItems` of the work items. The role
  // is stored as one saved before these permissions needed work items.
  const join = async (workItems: Record<string, boolean>) => {
    const role = await createRole(asOwner, 'MKT', { name: 'Setup', permissions: {} });
    const permissions = { ...fullPermissions(), work_items: workItems };
    await db.update(teamRole).set({ permissions }).where(eq(teamRole.id, role.data!.id));
    return joinProject(asOwner, 'MKT', { roleId: role.data!.id });
  };
  return { asOwner, projectId, teamId, columns, issueId: issue.data!.id, join };
}

const inProject = (api: Api) => api.projects({ projectKey: 'MKT' });

// What a member gets of each kind of page and setting that needs work items.
async function statuses(api: Api): Promise<number[]> {
  const project = inProject(api);
  const answers = await Promise.all([
    project.cycles.get(),
    project.dashboards.get(),
    project.columns.post({ name: 'Later', stateType: 'backlog' }),
    project['issue-types'].post({ name: 'Bug' }),
    project['custom-fields'].get(),
    project['issue-templates'].get(),
    project.actions.get(),
    project.actions.quick.get(),
    project.webhooks.get(),
    project['import-jobs'].get(),
    project['import-jobs'].export.get(),
  ]);
  return answers.map(({ status }) => status);
}

describe('what needs work items', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('is closed to a person who reads none, whatever their role holds of it', async () => {
    const { join } = await setup();
    const { api } = await join({});

    expect(new Set(await statuses(api))).toEqual(new Set([403]));
    const { permissions } = (await inProject(api).get()).data!;
    expect(permissions.webhooks.read).toBe(false);
    expect(permissions.states.edit).toBe(false);
    expect((await inProject(api).labels.post({ name: 'Urgent' })).status).toBe(201);
    expect((await inProject(api).initiatives.get({ query: {} })).status).toBe(200);
  });

  it('is open once something else lets the person read work items', async () => {
    const { asOwner, teamId, join } = await setup();
    const { api, userId } = await join({});
    await asOwner.teams({ teamId }).members({ userId }).patch({ role: 'manager' });

    const answered = await statuses(api);
    expect(answered.filter((status) => status >= 400)).toEqual([]);
  });

  it('publishes no view or work item, and hides the links others made', async () => {
    const { asOwner, issueId, join } = await setup();
    const view = await inProject(asOwner).views.post({ name: 'Board' });
    const viewId = view.data!.id;
    await asOwner.issues({ issueId }).share.post();
    await asOwner.views({ viewId }).share.post();
    const { api } = await join({ edit: true });

    expect((await api.views({ viewId }).share.post()).status).toBe(403);
    expect((await api.issues({ issueId }).share.post()).status).toBe(403);
    expect((await inProject(api).views.get()).status).toBe(403);
    expect((await api.issues({ issueId }).patch({ title: 'Renamed' })).status).toBe(403);
    expect((await inProject(api).shares.get()).data).toMatchObject({ issues: [], views: [] });
    expect((await inProject(asOwner).shares.get()).data).toMatchObject({
      issues: [{}],
      views: [{}],
    });
  });

  it('does not let a state go with work items the person may not change', async () => {
    const { asOwner, columns, issueId, join } = await setup();
    const { api } = await join(read);
    const [first, holding, empty] = columns;
    const column = inProject(api).columns({ columnId: holding.id });

    expect((await column.delete({ mode: 'delete' })).status as number).toBe(403);
    const moved = await column.delete({ mode: 'move', targetColumnId: first.id });
    expect(moved.status as number).toBe(403);
    expect((await asOwner.issues({ issueId }).get()).status).toBe(200);

    const other = inProject(api).columns({ columnId: empty.id });
    expect((await other.delete({ mode: 'delete' })).status).toBe(204);
  });

  it('brings no work items in and links no pull request to one without the right to', async () => {
    const { issueId, join } = await setup();
    const { api } = await join(read);
    const imported = await inProject(api)['import-jobs'].post({
      baseUrl: 'https://plane.example.com',
      workspaceSlug: 'acme',
      apiToken: 'token',
      planeProjectId: 'db95831f-b1ff-49e1-91c1-df28cd99bc41',
      planeProjectKey: 'ROOMS',
    });
    expect(imported.status as number).toBe(403);
    const fromRepository = await inProject(api)
      .settings.git.repositories({ repositoryId: 1 })
      .issues.import.post({});
    expect(fromRepository.status as number).toBe(403);

    const { development } = api.issues({ issueId });
    const linked = await development.post({ repositoryId: 1, number: 1 });
    expect(linked.status as number).toBe(403);
    const opened = await development['pull-requests'].post({
      repositoryId: 1,
      sourceBranch: 'fix',
      targetBranch: 'main',
      title: 'Fix',
      description: '',
      draft: false,
    });
    expect(opened.status as number).toBe(403);
  });

  it('gives no figures of work items in the project panel of the team', async () => {
    const { asOwner, teamId, projectId, join } = await setup();
    const { api } = await join({});
    const panel = async (of: Api) =>
      (await of.teams({ teamId }).projects({ projectId }).get()).data;

    expect(await panel(api)).toMatchObject({ stats: null, lastActivityAt: null });
    expect((await panel(asOwner))!.stats).not.toBeNull();
  });
});
