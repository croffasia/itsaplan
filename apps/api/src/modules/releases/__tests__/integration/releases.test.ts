import { beforeEach, describe, expect, it } from 'bun:test';
import { setWorkspaceLocks } from '#shared/workspace-locks';
import { createAgent } from '#tests/helpers/agents';
import { apiKeyApi, authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

const releases = (api: Api, teamId: number) => api.teams({ teamId }).releases;

async function setup() {
  const owner = await signUpTestUser();
  const api = authedApi(owner.cookie);
  const { teamId } = (await createProject(api, { key: 'WEB', name: 'Website' })).data!;
  const list = releases(api, teamId);
  const created = await list.post({ name: 'Launch', leadUserId: owner.userId });
  expect(created.status).toBe(201);
  const { id: releaseId, version } = created.data!;
  return { api, owner, teamId, list, releaseId, version, release: list({ releaseId }) };
}

function day(offset: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

async function sprint(api: Api) {
  return (
    await api.projects({ projectKey: 'WEB' }).cycles.post({
      name: 'Sprint',
      startDate: day(-7),
      endDate: day(7),
    })
  ).data!;
}

async function task(api: Api, projectKey: string, title: string, cycleId?: number) {
  const project = api.projects({ projectKey });
  const { columns } = (await project.get()).data!;
  const columnId = columns.find((c) => c.stateType === 'unstarted')!.id;
  const done = columns.find((c) => c.stateType === 'completed')!.id;
  const canceled = columns.find((c) => c.stateType === 'canceled')!.id;
  const issue = (await project.issues.post({ title, columnId, cycleId })).data!;
  return { issueId: issue.id, identifier: issue.identifier, done, canceled, columnId };
}

const step = {
  action: 'step',
  title: 'Smoke test',
  ownerUserId: null,
  dueDate: null,
  requiredBefore: 'ready',
} as const;

describe('team releases', () => {
  beforeEach(resetDb);

  it('tracks live progress across projects without rewriting issues in completed cycles', async () => {
    const { api, list, release, version } = await setup();
    const cycle = await sprint(api);
    const web = await task(api, 'WEB', 'Checkout', cycle.id);
    expect((await api.cycles({ cycleId: cycle.id }).patch({ endDate: day(-1) })).status).toBe(200);
    await createProject(api, { key: 'OPS', name: 'Operations' });
    const ops = await task(api, 'OPS', 'Deploy');
    const matches = await list.candidates.get({ query: { q: web.identifier } });
    expect(matches.status).toBe(200);
    expect(matches.data).toMatchObject([{ id: web.issueId, cycleName: 'Sprint' }]);

    const add = { action: 'add' as const, issueId: web.issueId, components: ['Web', 'API'] };
    const linked = await release.patch({ ...add, version });
    expect(linked.status).toBe(200);
    expect(
      (await release.patch({ ...add, components: [], version: linked.data!.version })).status,
    ).toBe(409);
    const next = await release.patch({
      action: 'add',
      issueId: ops.issueId,
      components: [],
      version: linked.data!.version,
    });
    expect(next.status).toBe(200);
    expect((await api.issues({ issueId: web.issueId }).get()).data).toMatchObject({
      columnId: web.columnId,
      cycle: { id: cycle.id, status: 'completed' },
    });
    const deploy = api.issues({ issueId: ops.issueId });
    await deploy.patch({ columnId: ops.canceled });
    const canceled = (await release.get()).data!.issues.find((i) => i.id === ops.issueId);
    expect(canceled).toMatchObject({ done: false, canceled: true });
    await deploy.patch({ columnId: ops.done });
    const { issues } = (await release.get()).data!;
    expect(issues).toHaveLength(2);
    expect(issues.find((i) => i.id === web.issueId)).toMatchObject({
      projectName: 'Website',
      cycleName: 'Sprint',
      done: false,
      components: ['Web', 'API'],
    });
    expect(issues.find((i) => i.id === ops.issueId)).toMatchObject({
      projectName: 'Operations',
      cycleName: null,
      canceled: false,
      done: true,
    });
    const hotfix = (await list.post({ name: 'Hotfix' })).data!;
    const mobile = await list({ releaseId: hotfix.id }).patch({
      ...add,
      components: ['Mobile'],
      version: hotfix.version,
    });
    expect(mobile.status).toBe(200);
    expect((await list.get()).data!.releases).toHaveLength(2);
  });

  it('excludes issues in this release before limiting candidate results', async () => {
    const { api, list, release, releaseId, version } = await setup();
    const first = await task(api, 'WEB', 'Deploy first');
    const { issues } = api.projects({ projectKey: 'WEB' });
    let current = version;
    for (let n = 0; n < 50; n++) {
      const issue = await issues.post({ title: 'Deploy next', columnId: first.columnId });
      const linked = await release.patch({
        action: 'add',
        issueId: issue.data!.id,
        components: [],
        version: current,
      });
      current = linked.data!.version;
    }

    const matches = await list.candidates.get({ query: { q: 'Deploy', releaseId } });
    expect(matches.status).toBe(200);
    expect(matches.data!.map((issue) => issue.id)).toEqual([first.issueId]);
    const other = (await list.post({ name: 'Next' })).data!;
    const next = await list.candidates.get({ query: { q: 'Deploy', releaseId: other.id } });
    expect(next.data).toHaveLength(50);
  });

  it('filters scope and change reasons by project access, including the role and run binding', async () => {
    const { api, owner, teamId, release, releaseId, version } = await setup();
    const reader = await createRole(api, 'WEB', {
      name: 'Reader',
      permissions: { work_items: { read: true } },
    });
    const member = await joinProject(api, 'WEB', { roleId: reader.data!.id });
    const blind = await createRole(api, 'WEB', { name: 'Blind', permissions: {} });
    const hidden = await joinProject(api, 'WEB', { roleId: blind.data!.id });
    await createProject(api, { key: 'OPS', name: 'Operations' });
    const cycle = await sprint(api);
    const web = await task(api, 'WEB', 'Public', cycle.id);
    const ops = await task(api, 'OPS', 'Private');
    const qa = (await release.patch({ action: 'stage', stage: 'qa', version })).data!;
    const first = (
      await release.patch({
        action: 'add',
        issueId: web.issueId,
        components: [],
        reason: 'Public scope',
        version: qa.version,
      })
    ).data!;
    await release.patch({
      action: 'add',
      issueId: ops.issueId,
      components: ['Private'],
      reason: 'Private reason',
      version: first.version,
    });
    expect((await release.get()).data!.issues).toHaveLength(2);

    const view = releases(member.api, teamId);
    expect((await view.get()).data!.canManage).toBe(false);
    expect((await view({ releaseId }).get()).data).toMatchObject({
      issues: [{ id: web.issueId, cycleId: null, cycleName: null }],
      changes: [{ issueId: web.issueId, reason: 'Public scope' }],
    });
    expect((await releases(hidden.api, teamId)({ releaseId }).get()).data).toMatchObject({
      issues: [],
      changes: [],
    });
    expect((await view.post({ name: 'Mine' })).status).toBe(403);
    expect((await view.candidates.get({ query: { q: 'Private' } })).status).toBe(403);
    expect((await view({ releaseId }).patch({ ...step, version })).status).toBe(403);

    const id = (await api.projects({ projectKey: 'WEB' }).get()).data!.project.id;
    const bound = releases(authedApi(owner.cookie, { 'x-agent-project': String(id) }), teamId);
    expect((await bound({ releaseId }).get()).data).toMatchObject({
      issues: [{ id: web.issueId, cycleId: cycle.id }],
      changes: [{ issueId: web.issueId }],
    });
    expect((await bound.post({ name: 'Out of scope' })).status).toBe(403);
    expect((await bound.candidates.get({ query: { q: 'Private' } })).data).toEqual([]);
  });

  it('tracks history after removal until the issue moves out of view', async () => {
    const { api, teamId, releaseId, release, version } = await setup();
    const { api: reader } = await joinProject(api, 'WEB');
    const view = releases(reader, teamId)({ releaseId });
    const ops = (await createProject(api, { key: 'OPS', name: 'Operations' })).data!;
    const { issueId } = await task(api, 'WEB', 'Checkout');
    const linked = await release.patch({ action: 'add', issueId, components: [], version });
    const removed = await release.patch({
      action: 'remove',
      issueId,
      version: linked.data!.version,
      reason: 'Deferred',
    });
    expect(removed.status).toBe(200);

    const projectId = (await api.projects({ projectKey: 'WEB' }).get()).data!.project.id;
    const scopes = `board:${projectId}`;
    const read = async () => (await reader.sync.rev.get({ query: { scopes } })).data!.revs;
    const before = await read();
    const history = (await view.get()).data!;
    expect(history.issues).toEqual([]);
    expect(history.changes[0]).toMatchObject({ issueId, reason: 'Deferred' });
    expect(history.boardRevs).toEqual(before);
    expect((await api.issues({ issueId }).move.post({ projectId: ops.id })).status).toBe(200);
    expect(await read()).not.toEqual(before);
    const hidden = (await view.get()).data!;
    expect(hidden.changes).toEqual([]);
    expect(hidden.boardRevs).toEqual({});
  });

  it('checks team ownership of templates, issues, leads and step owners', async () => {
    const { api, owner, teamId, releaseId, version, list, release } = await setup();
    const other = (
      await api.teams.post({ name: 'Other', slug: 'other', workspaceId: owner.workspaceId! })
    ).data!;
    await api.teams({ teamId: other.id }).projects.post({ key: 'OUT', name: 'Outside' });
    const foreign = await task(api, 'OUT', 'Private');
    const elsewhere = releases(api, other.id);
    expect((await elsewhere({ releaseId }).get()).status).toBe(404);
    expect((await elsewhere({ releaseId }).patch({ ...step, version })).status).toBe(404);
    expect((await elsewhere.post({ name: 'Copy', templateId: releaseId })).status).toBe(404);
    expect((await elsewhere.candidates.get({ query: { releaseId } })).status).toBe(404);
    expect((await list.candidates.get({ query: { q: 'Private' } })).data).toEqual([]);
    expect(
      (await release.patch({ action: 'add', issueId: foreign.issueId, components: [], version }))
        .status,
    ).toBe(404);
    const outsider = await signUpTestUser();
    expect((await releases(authedApi(outsider.cookie), teamId).get()).status).toBe(404);
    expect((await list.post({ name: 'Other', leadUserId: outsider.userId })).status).toBe(400);
    expect((await release.patch({ ...step, version, ownerUserId: outsider.userId })).status).toBe(
      400,
    );
    expect((await release.get()).data).toMatchObject({ version, issues: [], steps: [] });
  });

  it('allows managers without a project row, denies agents and respects workspace locks', async () => {
    const { api, owner, teamId, release, version } = await setup();
    const manager = await signUpTestUser();
    const invite = await api
      .teams({ teamId })
      .invites.post({ email: manager.email, role: 'manager' });
    const client = authedApi(manager.cookie);
    await client.invites({ token: invite.data!.token }).accept.post();
    const managed = releases(client, teamId);
    expect((await managed.get()).data!.canManage).toBe(true);
    expect((await managed.post({ name: 'Next' })).status).toBe(201);
    const agent = (
      await createAgent(api, 'WEB', { name: 'Runner', username: 'runner', kind: 'external' })
    ).data!;
    expect((await releases(apiKeyApi(agent.apiKey!), teamId).get()).status).toBe(403);
    setWorkspaceLocks({ locked: () => new Set([owner.workspaceId!]), message: 'Locked' });
    try {
      expect((await managed.get()).status).toBe(403);
      expect((await release.patch({ ...step, version })).status).toBe(403);
    } finally {
      setWorkspaceLocks();
    }
  });

  it('requires a recorded reason for each scope change from QA onwards', async () => {
    const { api, release, version } = await setup();
    const { issueId } = await task(api, 'WEB', 'Checkout');
    const qa = (await release.patch({ action: 'stage', stage: 'qa', version })).data!;
    const add = { action: 'add' as const, issueId, components: ['Web'], version: qa.version };
    expect((await release.patch(add)).status).toBe(400);
    expect((await release.patch({ ...add, reason: '   ' })).status).toBe(400);
    const linked = await release.patch({ ...add, reason: 'Customer request' });
    expect(linked.status).toBe(200);
    const remove = { action: 'remove' as const, issueId, version: linked.data!.version };
    expect((await release.patch(remove)).status).toBe(400);
    expect((await release.patch({ ...remove, reason: 'Deferred' })).status).toBe(200);
    const { issues, changes } = (await release.get()).data!;
    expect(issues).toEqual([]);
    expect(changes).toHaveLength(2);
    expect(changes.find((change) => change.action === 'add')).toMatchObject({
      issueId,
      reason: 'Customer request',
    });
    expect(changes.find((change) => change.action === 'remove')).toMatchObject({
      issueId,
      reason: 'Deferred',
    });
  });

  it('checks required steps at each transition and keeps released plans read-only', async () => {
    const { release, version } = await setup();
    const added = (await release.patch({ ...step, version })).data!;
    const stepId = (await release.get()).data!.steps[0].id;
    const ready = { action: 'stage', stage: 'ready' } as const;
    expect((await release.patch({ ...ready, version: added.version })).status).toBe(409);
    const qa = (await release.patch({ action: 'stage', stage: 'qa', version: added.version }))
      .data!;
    expect((await release.patch({ ...ready, version: qa.version })).status).toBe(409);
    const checked = await release.patch({
      action: 'check',
      stepId,
      done: true,
      version: qa.version,
    });
    const passed = (await release.patch({ ...ready, version: checked.data!.version })).data!;
    expect(passed.stage).toBe('ready');
    expect((await release.patch({ ...step, version: passed.version })).status).toBe(409);
    expect(
      (await release.patch({ action: 'check', stepId, done: false, version: passed.version }))
        .status,
    ).toBe(409);
    expect(
      (await release.patch({ action: 'deleteStep', stepId, version: passed.version })).status,
    ).toBe(409);
    const rolling = await release.patch({
      action: 'stage',
      stage: 'rolling_out',
      version: passed.version,
    });
    const shipped = await release.patch({
      action: 'stage',
      stage: 'released',
      version: rolling.data!.version,
    });
    expect(shipped.data!.stage).toBe('released');
    const edit = await release.patch({
      action: 'edit',
      name: 'Changed',
      leadUserId: null,
      targetDate: null,
      version: shipped.data!.version,
    });
    expect(edit.status).toBe(409);
  });

  it('copies the checklist with fresh ids and resets completion and deadlines', async () => {
    const { owner, release, releaseId, list, version } = await setup();
    const added = await release.patch({
      ...step,
      ownerUserId: owner.userId,
      dueDate: day(1),
      version,
    });
    const stepId = (await release.get()).data!.steps[0].id;
    await release.patch({ action: 'check', stepId, done: true, version: added.data!.version });
    const created = (await list.post({ name: 'Next', templateId: releaseId })).data!;
    const copy = list({ releaseId: created.id });
    const { steps } = (await copy.get()).data!;
    expect(steps).toMatchObject([
      {
        title: step.title,
        ownerUserId: owner.userId,
        requiredBefore: 'ready',
        done: false,
        dueDate: null,
      },
    ]);
    expect(steps[0].id).not.toBe(stepId);
    expect(
      (await copy.patch({ action: 'deleteStep', stepId, version: created.version })).status,
    ).toBe(404);
    expect(
      (await copy.patch({ action: 'deleteStep', stepId: steps[0].id, version: created.version }))
        .status,
    ).toBe(200);
    expect((await copy.get()).data!.steps).toEqual([]);
    expect((await release.get()).data!.steps).toMatchObject([{ id: stepId, done: true }]);
  });

  it('only accepts one write when two editors use the same version', async () => {
    const { release, version } = await setup();
    const edit = { action: 'edit', leadUserId: null, targetDate: day(5), version } as const;
    const results = await Promise.all(
      ['First', 'Second'].map((name) => release.patch({ ...edit, name })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const saved = results.find((r) => r.status === 200)!.data!;
    expect((await release.get()).data).toMatchObject({ name: saved.name, version: version + 1 });
    expect((await release.patch({ ...step, version })).status).toBe(409);
    expect((await release.get()).data!.steps).toEqual([]);
  });

  it('moves the release revision on a checklist change for team members only', async () => {
    const { api, teamId, release, version } = await setup();
    const member = await joinProject(api, 'WEB');
    const outsider = authedApi((await signUpTestUser()).cookie);
    const scopes = `releases:${teamId}`;
    async function read(client: Api) {
      const response = await client.sync.rev.get({ query: { scopes } });
      expect(response.status).toBe(200);
      return response.data!.revs[scopes];
    }
    const before = await read(member.api);
    expect((await release.patch({ ...step, version })).status).toBe(200);
    expect(await read(member.api)).not.toBe(before);
    expect(await read(outsider)).toBe('0');
    const large = 'releases:2147483648';
    const result = await api.sync.rev.get({ query: { scopes: large } });
    expect(result.data!.revs[large]).toBe('0');
  });

  it('validates names, real calendar dates and component limits before writing', async () => {
    const { api, release, list, version } = await setup();
    for (const name of ['  ', 'a'.repeat(121)])
      expect((await list.post({ name })).status).toBe(400);
    expect((await list.post({ name: 'Next', targetDate: '2027-02-29' })).status).toBe(400);
    expect((await list.post({ name: 'a'.repeat(120), targetDate: '2028-02-29' })).status).toBe(201);
    expect((await release.patch({ ...step, title: ' ', version })).status).toBe(400);
    expect((await release.patch({ ...step, title: 'x'.repeat(241), version })).status).toBe(400);
    expect((await release.patch({ ...step, dueDate: '2027-11-31', version })).status).toBe(400);
    const { issueId } = await task(api, 'WEB', 'Checkout');
    const link = { action: 'add', issueId, version } as const;
    const names = Array.from({ length: 20 }, (_, i) => String(i).padStart(60, 'x'));
    for (const components of [['  '], ['x'.repeat(61)], [...names, 'extra']]) {
      expect((await release.patch({ ...link, components })).status).toBe(400);
    }
    expect((await release.patch({ ...link, components: names })).status).toBe(200);
  });
});
