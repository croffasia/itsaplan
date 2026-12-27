import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { fullPermissions, WORK_ITEM_SECTIONS } from '#shared/permissions';

// A project with one work item, and a member whose role allows everything but work items.
async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const created = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const { id: projectId, teamId } = created.data!;
  const permissions: Record<string, unknown> = fullPermissions();
  for (const section of ['work_items', ...WORK_ITEM_SECTIONS]) delete permissions[section];
  const role = await createRole(asOwner, 'MKT', { name: 'No work items', permissions });
  const { api: asMember } = await joinProject(asOwner, 'MKT', { roleId: role.data!.id });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  const columns = view.data!.columns;
  const issue = await asOwner
    .projects({ projectKey: 'MKT' })
    .issues.post({ columnId: columns[1].id, title: 'Fix login' });
  return { asOwner, asMember, projectId, teamId, columns, issueId: issue.data!.id };
}

const inProject = (api: Api) => api.projects({ projectKey: 'MKT' });

describe('a role that reads no work items', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('deletes an empty state, and none that holds work items', async () => {
    const { asOwner, asMember, columns, issueId } = await setup();
    const [first, holding, empty] = columns;
    const column = inProject(asMember).columns({ columnId: holding.id });

    expect((await column['issue-count'].get()).status as number).toBe(403);
    expect((await column.delete({ mode: 'delete' })).status as number).toBe(403);
    const moved = await column.delete({ mode: 'move', targetColumnId: first.id });
    expect(moved.status as number).toBe(403);
    expect((await asOwner.issues({ issueId }).get()).status).toBe(200);

    const other = inProject(asMember).columns({ columnId: empty.id });
    expect((await other.delete({ mode: 'delete' })).status).toBe(204);
  });

  it('does not read or redirect what a webhook sends', async () => {
    const { asOwner, asMember } = await setup();
    const url = 'https://example.com/hook';
    const input = { url, events: ['issue.created'] };
    const { id: webhookId } = (await inProject(asOwner).webhooks.post(input)).data!;
    const webhook = asMember.webhooks({ webhookId });

    expect((await inProject(asMember).webhooks.get()).data).toHaveLength(1);
    expect((await inProject(asMember).webhooks.post(input)).status as number).toBe(403);
    expect((await webhook.patch({ url })).status as number).toBe(403);
    expect((await webhook.deliveries.get({ query: {} })).status as number).toBe(403);
    expect((await webhook.delete()).status).toBe(204);
  });

  it('brings no work items in and links no pull request to one', async () => {
    const { asMember, issueId } = await setup();
    const imported = await inProject(asMember)['import-jobs'].post({
      baseUrl: 'https://plane.example.com',
      workspaceSlug: 'acme',
      apiToken: 'token',
      planeProjectId: 'db95831f-b1ff-49e1-91c1-df28cd99bc41',
      planeProjectKey: 'ROOMS',
    });
    expect(imported.status as number).toBe(403);
    const fromRepository = await inProject(asMember)
      .settings.git.repositories({ repositoryId: 1 })
      .issues.import.post({});
    expect(fromRepository.status as number).toBe(403);

    const { development } = asMember.issues({ issueId });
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

  it('sees no figures of work items in the project panel of its team', async () => {
    const { asOwner, asMember, teamId, projectId } = await setup();
    const panel = async (api: Api) =>
      (await api.teams({ teamId }).projects({ projectId }).get()).data;

    expect(await panel(asMember)).toMatchObject({ stats: null, lastActivityAt: null });
    expect((await panel(asOwner))!.stats).not.toBeNull();
  });
});
