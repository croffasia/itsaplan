import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, issue } from '@repo/db';
import { eq } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import {
  runBlocks,
  setActionExtensions,
  type ActionExtension,
  type ActionRunContext,
} from '#modules/actions/extensions';
import { setCopySections, type CopySection } from '#modules/projects/copy-extension';

type Ping = { to: string };

interface Run {
  issueId: number;
  userId: string;
  action: string;
  block: unknown;
  input: unknown;
  priority: string | null;
}

let runs: Run[] = [];
let blocked = new Set<string>();

// Pings `to` on the issue, with what the person wrote as they applied the action. Refuses a
// block with no one to ping or on an action named "Quiet" as it is saved, and one that pings
// nobody, or with a note that is not text, before it runs; a person in `blocked` is not offered
// it. A template file keeps a ping of `ops` alone.
function ping(overrides: Partial<ActionExtension> = {}): ActionExtension {
  return {
    key: 'ping',
    validate: async (context, block) => {
      if (typeof (block as Partial<Ping>).to !== 'string' || context.action.name === 'Quiet') {
        throw new HttpError(400, 'Name who to ping');
      }
    },
    offered: async (context) => !blocked.has(context.user.id),
    check: async (_context, block, input) => {
      if ((block as Ping).to === 'nobody') throw new HttpError(409, 'Nobody to ping');
      if (input !== undefined && typeof input !== 'string') throw new HttpError(400, 'A note');
    },
    run: async (context, block, input) => {
      const [row] = await db
        .select({ priority: issue.priority })
        .from(issue)
        .where(eq(issue.id, context.issue.id));
      runs.push({
        issueId: context.issue.id,
        userId: context.user.id,
        action: context.action.name,
        block,
        input,
        priority: row.priority,
      });
    },
    copy: (block, maps) => {
      const to = (block as Ping).to;
      return to === 'here' ? null : { to: `${to} in ${String(maps.sections.extra ?? 'a copy')}` };
    },
    share: (block) => ((block as Ping).to === 'ops' ? block : null),
    ...overrides,
  };
}

async function setup() {
  const owner = await signUpTestUser();
  const api = authedApi(owner.cookie);
  const created = await createProject(api, { key: 'MKT', name: 'Marketing' });
  const project = api.projects({ projectKey: 'MKT' });
  const { columns } = (await project.get()).data!;
  const task = await project.issues.post({ title: 'Task', columnId: columns[0].id });
  return {
    api,
    owner,
    project,
    projectId: created.data!.id,
    teamId: created.data!.teamId,
    workspaceId: owner.workspaceId!,
    issueId: task.data!.id,
  };
}

// A member on the default role, who edits issues and may not manage actions.
async function addMember(api: Api) {
  const user = await signUpTestUser();
  const invite = await api
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: user.email, role: 'member' });
  const member = authedApi(user.cookie);
  await member.invites({ token: invite.data!.token }).accept.post();
  return { member, userId: user.userId };
}

describe("actions with an extension's blocks", () => {
  beforeEach(async () => {
    await resetDb();
    runs = [];
    blocked = new Set();
    setActionExtensions([ping()]);
  });
  afterEach(() => {
    setActionExtensions();
    setCopySections();
  });

  it('saves a block its extension takes, and refuses one it refuses or no extension takes', async () => {
    const { api, project } = await setup();

    const saved = await project.actions.post({ name: 'Ping', extensions: { ping: { to: 'ops' } } });
    expect(saved.status).toBe(201);
    expect(saved.data).toMatchObject({ effect: {}, extensions: { ping: { to: 'ops' } } });

    expect((await project.actions.post({ name: 'Bad', extensions: { ping: {} } })).status).toBe(
      400,
    );
    expect((await project.actions.post({ name: 'Odd', extensions: { other: {} } })).status).toBe(
      400,
    );
    expect(
      (await project.actions.post({ name: 'Quiet', extensions: { ping: { to: 'ops' } } })).status,
    ).toBe(400);
    expect((await project.actions.post({ name: 'Plain' })).data?.extensions).toEqual({});

    // A block saved unchanged is not checked again, so the action can still be renamed.
    setActionExtensions([
      ping({
        validate: async () => {
          throw new HttpError(403, 'No');
        },
      }),
    ]);
    const action = api.actions({ actionId: saved.data!.id });
    expect((await action.patch({ name: 'Ping ops' })).status).toBe(200);
    expect(
      (await action.patch({ name: 'Ping ops', extensions: { ping: { to: 'ops' } } })).status,
    ).toBe(200);
    expect((await action.patch({ extensions: { ping: { to: 'dev' } } })).status).toBe(403);
    expect((await action.patch({ extensions: {} })).data?.extensions).toEqual({});
  });

  it('offers on issues only the actions whose blocks the member may run', async () => {
    const { api, project } = await setup();
    const { member, userId } = await addMember(api);
    const plain = (await project.actions.post({ name: 'Plain', effect: { priority: 'high' } }))
      .data!;
    const pinging = (
      await project.actions.post({ name: 'Ping', extensions: { ping: { to: 'ops' } } })
    ).data!;
    const quick = async (as: Api) =>
      (await as.projects({ projectKey: 'MKT' }).actions.quick.get()).data?.map((a) => a.id);

    expect(await quick(member)).toEqual([plain.id, pinging.id]);
    blocked.add(userId);
    expect(await quick(member)).toEqual([plain.id]);
    expect(await quick(api)).toEqual([plain.id, pinging.id]);

    // A block no extension takes stays on its action, which no issue offers.
    setActionExtensions();
    expect(await quick(api)).toEqual([plain.id]);
    expect((await project.actions.get()).data?.map((a) => a.id)).toEqual([plain.id, pinging.id]);
  });

  it('runs the blocks on the issue once the effect is applied, with what the person gave them', async () => {
    const { api, project, owner, issueId } = await setup();
    const saved = await project.actions.post({
      name: 'Escalate',
      effect: { priority: 'high' },
      extensions: { ping: { to: 'ops' } },
    });
    const run = api.issues({ issueId }).actions({ actionId: saved.data!.id });
    const confirmed = {
      effect: { priority: 'high' as const },
      extensions: { ping: { to: 'ops' } },
    };

    expect((await run.post({ ...confirmed, inputs: { ping: 42 } })).status).toBe(400);
    expect((await run.post({ ...confirmed, inputs: { other: 'x' } })).status).toBe(400);
    expect(runs).toHaveLength(0);

    const applied = await run.post({ ...confirmed, inputs: { ping: 'Look at the checkout' } });
    expect(applied.status).toBe(200);
    expect(applied.data!.priority).toBe('high');
    expect(runs).toEqual([
      {
        issueId,
        userId: owner.userId,
        action: 'Escalate',
        block: { to: 'ops' },
        input: 'Look at the checkout',
        priority: 'high',
      },
    ]);
  });

  it('runs an action of blocks alone, which writes nothing to the issue', async () => {
    const { api, project, issueId } = await setup();
    const saved = await project.actions.post({ name: 'Ping', extensions: { ping: { to: 'ops' } } });
    const before = (await api.issues({ issueId }).get()).data!;

    const applied = await api
      .issues({ issueId })
      .actions({ actionId: saved.data!.id })
      .post({ effect: {}, extensions: { ping: { to: 'ops' } } });
    expect(applied.status).toBe(200);
    expect(runs).toHaveLength(1);
    expect((await api.issues({ issueId }).get()).data!.updatedAt).toEqual(before.updatedAt);
  });

  it('tells the effect was applied when a block then fails to run', async () => {
    setActionExtensions([
      ping({
        run: async () => {
          throw new HttpError(409, 'Gone');
        },
      }),
    ]);
    const { api, project, issueId } = await setup();
    const apply = async (name: string, effect: { priority?: 'high' }) => {
      const saved = await project.actions.post({
        name,
        effect,
        extensions: { ping: { to: 'ops' } },
      });
      return api
        .issues({ issueId })
        .actions({ actionId: saved.data!.id })
        .post({ effect, extensions: { ping: { to: 'ops' } } });
    };

    const escalated = await apply('Escalate', { priority: 'high' });
    expect(escalated.status).toBe(409);
    expect(escalated.error?.value).toMatchObject({ code: 'ACTION_RUN_FAILED' });
    expect((await api.issues({ issueId }).get()).data!.priority).toBe('high');

    // An action of blocks alone changed nothing, so its error is the block's own.
    const pinged = await apply('Ping', {});
    expect(pinged.status).toBe(409);
    expect(pinged.error?.value).toMatchObject({ error: 'Gone' });
    expect(pinged.error?.value).not.toMatchObject({ code: 'ACTION_RUN_FAILED' });
  });

  it('tells part of the action was done when a later block fails, or its extension left', async () => {
    const failing = ping({
      key: 'pong',
      run: async () => {
        throw new HttpError(409, 'Gone');
      },
    });
    setActionExtensions([ping(), failing]);
    const { api, project, issueId } = await setup();
    const blocks = { ping: { to: 'ops' }, pong: { to: 'ops' } };
    const saved = await project.actions.post({ name: 'Both', extensions: blocks });
    const applied = await api
      .issues({ issueId })
      .actions({ actionId: saved.data!.id })
      .post({ effect: {}, extensions: blocks });
    expect(applied.status).toBe(409);
    expect(applied.error?.value).toMatchObject({ code: 'ACTION_RUN_FAILED' });
    expect(runs).toHaveLength(1);

    // An extension gone between the check and the run, as when the license ended.
    setActionExtensions();
    const context = {
      action: { extensions: { ping: { to: 'ops' } } },
    } as unknown as ActionRunContext;
    await expect(runBlocks(context)).rejects.toMatchObject({ status: 409 });
    await expect(runBlocks(context, {}, true)).rejects.toMatchObject({ code: 'ACTION_RUN_FAILED' });
  });

  it('applies nothing of an action whose blocks would not run or the person may not run', async () => {
    const { api, project, issueId } = await setup();
    const { member, userId } = await addMember(api);
    const escalate = (effectTo: string) =>
      project.actions.post({
        name: 'Escalate',
        effect: { priority: 'high' },
        extensions: { ping: { to: effectTo } },
      });
    const apply = (as: Api, actionId: number, to: string) =>
      as
        .issues({ issueId })
        .actions({ actionId })
        .post({ effect: { priority: 'high' }, extensions: { ping: { to } } });

    const nobody = (await escalate('nobody')).data!;
    expect((await apply(api, nobody.id, 'nobody')).status).toBe(409);

    const ops = (await escalate('ops')).data!;
    blocked.add(userId);
    expect((await apply(member, ops.id, 'ops')).status).toBe(403);

    const stale = await apply(api, ops.id, 'dev');
    expect(stale.status).toBe(409);
    expect(stale.error?.value).toMatchObject({ code: 'ACTION_EFFECT_CHANGED' });

    setActionExtensions();
    expect((await apply(api, ops.id, 'ops')).status).toBe(403);

    expect((await api.issues({ issueId }).get()).data!.priority).toBeNull();
    expect(runs).toHaveLength(0);
  });

  it('carries the blocks into a copy with what its sections returned, or leaves them out', async () => {
    const { api, project } = await setup();
    const extra: CopySection = {
      key: 'extra',
      requires: [],
      template: true,
      read: async () => ({}),
      apply: async () => 'the new ids',
      contents: () => [],
    };
    setCopySections([extra]);
    await project.actions.post({ name: 'Ping', extensions: { ping: { to: 'ops' } } });
    await project.actions.post({ name: 'Here', extensions: { ping: { to: 'here' } } });
    await project.actions.post({
      name: 'Escalate here',
      effect: { priority: 'high' },
      extensions: { ping: { to: 'here' } },
    });

    const copied = await project.copy.post({
      key: 'DST',
      name: 'Destination',
      include: { actions: true, extra: true },
    });
    expect(copied.status).toBe(201);
    const actions = (await api.projects({ projectKey: 'DST' }).actions.get()).data!;
    expect(actions.map((a) => [a.name, a.extensions])).toEqual([
      ['Ping', { ping: { to: 'ops in the new ids' } }],
      ['Escalate here', {}],
    ]);
  });

  it('keeps in a template file the blocks their extensions share, and an action left with none', async () => {
    const { api, project, projectId, teamId, workspaceId } = await setup();
    await project.actions.post({ name: 'Ping', extensions: { ping: { to: 'ops' } } });
    await project.actions.post({ name: 'Ping dev', extensions: { ping: { to: 'dev' } } });
    await project.actions.post({
      name: 'Escalate',
      effect: { priority: 'high' },
      extensions: { ping: { to: 'dev' } },
    });
    const templates = api.workspaces({ workspaceId })['project-templates'];
    const saved = await templates.post({ projectId, name: 'Kanban', include: { actions: true } });

    const file = (await templates({ templateId: saved.data!.id }).export.get()).data!;
    expect(file.snapshot.actions).toEqual([
      {
        name: 'Ping',
        icon: '',
        condition: {},
        effect: {},
        extensions: { ping: { to: 'ops' } },
        position: 0,
      },
      { name: 'Escalate', icon: '', condition: {}, effect: { priority: 'high' }, position: 2 },
    ]);
    const imported = await templates.import.post({ template: file, name: 'Again' });
    expect(imported.status).toBe(201);

    // A project made from the file runs its blocks through their extensions' copy.
    const created = await api
      .teams({ teamId })
      .projects.post({ key: 'NEW', name: 'New', templateId: imported.data!.id });
    expect(created.status).toBe(201);
    const actions = (await api.projects({ projectKey: 'NEW' }).actions.get()).data!;
    expect(actions.map((a) => [a.name, a.extensions])).toEqual([
      ['Ping', { ping: { to: 'ops in a copy' } }],
      ['Escalate', {}],
    ]);
  });

  it('refuses a key another extension takes', () => {
    expect(() => setActionExtensions([ping(), ping()])).toThrow();
  });
});
