import { beforeEach, describe, expect, it } from 'bun:test';
import { db, agentRun } from '@repo/db';
import { eq } from 'drizzle-orm';
import { api, authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember, joinProject } from '#tests/helpers/members';
import { createAgent } from '#tests/helpers/agents';

// A page moves with its subpages to another project of the same workspace.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const mkt = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const ops = (await createProject(asOwner, { key: 'OPS', name: 'Operations' })).data!;
  const docs = (client: Api, projectKey = 'MKT') => client.projects({ projectKey }).documents;
  const deploy = (
    await docs(asOwner).post({
      title: 'Deploy',
      content: 'Hello world',
      contentJson: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }],
      },
    })
  ).data!;
  const runbook = (await docs(asOwner, 'OPS').post({ title: 'Runbook' })).data!;
  return { owner, asOwner, mkt, ops, docs, deploy, runbook };
}

const titles = (pages: { title: string }[]) => pages.map((page) => page.title).sort();

describe('POST /projects/:projectKey/documents/:documentId/move', () => {
  beforeEach(resetDb);

  it('moves the page with its subpages and comments, under the chosen parent', async () => {
    const { asOwner, mkt, ops, docs, deploy, runbook } = await setup();
    const steps = (await docs(asOwner).post({ title: 'Steps', parentId: deploy.id })).data!;
    await docs(asOwner).post({ title: 'Mine', parentId: deploy.id, isPrivate: true });
    const archived = (await docs(asOwner).post({ title: 'Old', parentId: deploy.id })).data!;
    await asOwner
      .documents({ documentId: archived.id })
      .archive.post({ version: archived.version });
    await asOwner.documents({ documentId: deploy.id }).comments.post({
      body: 'Looks good',
      quote: 'Hello',
      from: 1,
      to: 6,
      version: deploy.version,
    });
    const before = (
      await asOwner.sync.rev.get({ query: { scopes: `documents:${mkt.id},documents:${ops.id}` } })
    ).data!.revs;

    const res = await asOwner.documents({ documentId: deploy.id }).move.post({
      projectId: ops.id,
      parentId: runbook.id,
      version: deploy.version,
    });

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      id: deploy.id,
      projectId: ops.id,
      parentId: runbook.id,
      version: deploy.version + 1,
    });
    const inOps = (await docs(asOwner, 'OPS').get({ query: {} })).data!;
    expect(titles(inOps)).toEqual(['Deploy', 'Mine', 'Runbook', 'Steps']);
    expect(inOps.find((page) => page.id === steps.id)).toMatchObject({ parentId: deploy.id });
    const archivedInOps = (await docs(asOwner, 'OPS').get({ query: { archived: 'true' } })).data!;
    expect(titles(archivedInOps)).toEqual(['Old']);
    expect((await docs(asOwner).get({ query: {} })).data).toEqual([]);
    expect((await asOwner.documents({ documentId: deploy.id }).comments.get()).data).toMatchObject([
      { body: 'Looks good' },
    ]);
    expect((await asOwner.documents({ documentId: deploy.id }).get()).data).toMatchObject({
      projectId: ops.id,
      teamId: ops.teamId,
    });
    const after = (
      await asOwner.sync.rev.get({ query: { scopes: `documents:${mkt.id},documents:${ops.id}` } })
    ).data!.revs;
    expect(after[`documents:${mkt.id}`]).not.toBe(before[`documents:${mkt.id}`]);
    expect(after[`documents:${ops.id}`]).not.toBe(before[`documents:${ops.id}`]);
  });

  it('places the page between the anchors it is given', async () => {
    const { asOwner, ops, docs, deploy, runbook } = await setup();
    const faq = (await docs(asOwner, 'OPS').post({ title: 'FAQ' })).data!;

    const res = await asOwner.documents({ documentId: deploy.id }).move.post({
      projectId: ops.id,
      parentId: null,
      previousSiblingId: runbook.id,
      nextSiblingId: faq.id,
      version: deploy.version,
    });

    expect(res.status).toBe(200);
    const order = (await docs(asOwner, 'OPS').get({ query: {} }))
      .data!.sort((a, b) => a.position - b.position)
      .map((page) => page.title);
    expect(order).toEqual(['Runbook', 'Deploy', 'FAQ']);
  });

  it('drops links to work items, the pin and the public link, and keeps its initiatives', async () => {
    const { asOwner, mkt, ops, docs, deploy } = await setup();
    const project = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!;
    const issue = (
      await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId: project.columns[0]!.id, title: 'Ship it' })
    ).data!;
    const initiative = (
      await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
    ).data!;
    const page = asOwner.documents({ documentId: deploy.id });
    await page.issues.post({ issueId: issue.id });
    await page.initiatives.post({ initiativeId: initiative.id });
    await page.pin.patch({ isPinned: true });
    const steps = (await docs(asOwner).post({ title: 'Steps', parentId: deploy.id })).data!;
    const token = (await asOwner.documents({ documentId: deploy.id }).share.post()).data!.token;
    const stepsToken = (await asOwner.documents({ documentId: steps.id }).share.post()).data!.token;

    const res = await page.move.post({
      projectId: ops.id,
      parentId: null,
      version: (await page.get()).data!.version,
    });

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ isPinned: false });
    expect((await api.share.document({ token }).get()).status).toBe(404);
    expect((await api.share.document({ token: stepsToken }).get()).status).toBe(404);
    // Moved back, the page has no work item link left to come back to. An initiative
    // belongs to the workspace, so its link stays.
    const back = await asOwner.documents({ documentId: deploy.id }).move.post({
      projectId: mkt.id,
      parentId: null,
      version: res.data!.version,
    });
    expect(back.status).toBe(200);
    expect((await page.issues.get()).data).toEqual([]);
    expect((await page.initiatives.get()).data?.map((i) => i.initiativeId)).toEqual([
      initiative.id,
    ]);
  });

  it('keeps a private page shared only with those who may read Docs in the new project', async () => {
    const { asOwner, ops, docs } = await setup();
    const both = await joinProject(asOwner, 'MKT', { name: 'Both' });
    const mktOnly = await joinProject(asOwner, 'MKT', { name: 'Marketing only' });
    await asOwner
      .projects({ projectKey: 'OPS' })
      .members.post({ userId: both.userId, role: 'member' });
    const secret = (await docs(asOwner).post({ title: 'Secret', isPrivate: true })).data!;
    const shared = (
      await asOwner.documents({ documentId: secret.id }).access.post({
        version: secret.version,
        isPrivate: true,
        memberIds: [both.userId, mktOnly.userId],
      })
    ).data!;

    const res = await asOwner.documents({ documentId: secret.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: shared.version,
    });

    expect(res.status).toBe(200);
    expect(res.data!.memberIds).toEqual([both.userId]);
  });

  it("leaves someone else's private subpage in the old project, at the top level", async () => {
    const { asOwner, mkt, ops, docs, deploy } = await setup();
    const member = await addProjectMember(asOwner, 'MKT');
    const hers = (await docs(member).post({ title: 'Hers', parentId: deploy.id, isPrivate: true }))
      .data!;
    const under = (await docs(member).post({ title: 'Under hers', parentId: hers.id })).data!;

    const res = await asOwner.documents({ documentId: deploy.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: deploy.version,
    });

    expect(res.status).toBe(200);
    const left = (await docs(member).get({ query: {} })).data!;
    expect(left.find((page) => page.id === hers.id)).toMatchObject({ parentId: null });
    expect(left.find((page) => page.id === under.id)).toMatchObject({ parentId: hers.id });
    expect(titles((await docs(asOwner, 'OPS').get({ query: {} })).data!)).toEqual([
      'Deploy',
      'Runbook',
    ]);
    // Moved back, the page does not take the subpage it left behind.
    await asOwner.documents({ documentId: deploy.id }).move.post({
      projectId: mkt.id,
      parentId: null,
      version: res.data!.version,
    });
    const after = (await docs(member).get({ query: {} })).data!;
    expect(after.find((page) => page.id === hers.id)).toMatchObject({ parentId: null });
  });

  it("leaves someone else's public subpage behind when the mover is no project owner", async () => {
    const { asOwner, ops, docs, deploy } = await setup();
    const user = await joinProject(asOwner, 'MKT', { name: 'Member' });
    await asOwner
      .projects({ projectKey: 'OPS' })
      .members.post({ userId: user.userId, role: 'member' });
    const mine = (await docs(user.api).post({ title: 'Mine' })).data!;
    const under = await user.api.documents({ documentId: deploy.id }).patch({
      version: deploy.version,
      parentId: mine.id,
    });
    expect(under.status).toBe(200);

    const res = await user.api.documents({ documentId: mine.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: mine.version,
    });

    expect(res.status).toBe(200);
    const left = (await docs(asOwner).get({ query: {} })).data!;
    expect(left.find((page) => page.id === deploy.id)).toMatchObject({ parentId: null });
    expect(titles((await docs(asOwner, 'OPS').get({ query: {} })).data!)).toEqual([
      'Mine',
      'Runbook',
    ]);
  });

  it('takes the notifications of the page to the new project, to those who read its Docs', async () => {
    const { asOwner, mkt, ops, deploy } = await setup();
    const stays = await joinProject(asOwner, 'MKT', { name: 'Stays' });
    const follows = await joinProject(asOwner, 'MKT', { name: 'Follows' });
    const noDocs = await joinProject(asOwner, 'MKT', { name: 'No docs' });
    await asOwner
      .projects({ projectKey: 'OPS' })
      .members.post({ userId: follows.userId, role: 'member' });
    const role = (
      await asOwner.teams({ teamId: ops.teamId }).roles.post({ name: 'Outsider', permissions: {} })
    ).data!;
    await asOwner
      .projects({ projectKey: 'OPS' })
      .members.post({ userId: noDocs.userId, role: 'member', roleId: role.id });
    await asOwner.documents({ documentId: deploy.id }).comments.post({
      body: `@${stays.username} @${follows.username} @${noDocs.username} is this right?`,
      quote: 'Hello',
      from: 1,
      to: 6,
      version: deploy.version,
    });
    const inbox = async (member: Api) =>
      (await member.notifications.get({ query: { types: 'mentioned' } })).data!.items;
    expect(await inbox(stays.api)).toHaveLength(1);
    const scope = `inbox:${mkt.id}`;
    const inboxRev = async () =>
      (await stays.api.sync.rev.get({ query: { scopes: scope } })).data!.revs[scope];
    const before = await inboxRev();

    const res = await asOwner.documents({ documentId: deploy.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: (await asOwner.documents({ documentId: deploy.id }).get()).data!.version,
    });

    expect(res.status).toBe(200);
    expect(await inbox(stays.api)).toEqual([]);
    expect(await inboxRev()).not.toBe(before);
    expect(await inbox(follows.api)).toMatchObject([{ documentId: deploy.id, projectKey: 'OPS' }]);
    expect(await inbox(noDocs.api)).toEqual([]);
  });

  it('keeps the file links made before the move, checked where the page is now', async () => {
    const { asOwner, ops, deploy } = await setup();
    const page = asOwner.documents({ documentId: deploy.id });
    const asset = (
      await page.assets.post({ file: new File(['bytes'], 'diagram.png', { type: 'image/png' }) })
    ).data!;
    const content = `![diagram](${asset.embedUrl})`;
    const edited = (await page.patch({ version: deploy.version, content })).data!;
    const mktOnly = await joinProject(asOwner, 'MKT', { name: 'Marketing only' });
    // The link as a copy in another page, an issue or a comment names it.
    const oldLink = (client: Api) =>
      client.documents({ documentId: deploy.id }).assets({ publicId: asset.id });
    expect((await oldLink(mktOnly.api).raw.get()).status).toBe(200);

    const res = await page.move.post({
      projectId: ops.id,
      parentId: null,
      version: edited.version,
    });

    expect(res.status).toBe(200);
    expect(res.data!.content).toBe(content);
    expect((await oldLink(asOwner).raw.get()).status).toBe(200);
    expect((await oldLink(asOwner).view.get()).status).toBe(200);
    expect((await oldLink(mktOnly.api).raw.get()).status).toBe(403);
    const moved = asOwner.documents({ documentId: deploy.id });
    expect((await moved.assets({ publicId: asset.id }).raw.get()).status).toBe(200);
  });

  it('cancels the waiting agent runs of a moved page and hides its runs in the old project', async () => {
    const { asOwner, ops, deploy } = await setup();
    await createAgent(asOwner, 'MKT', { name: 'Doc Bot', username: 'docbot', kind: 'internal' });
    await asOwner.documents({ documentId: deploy.id }).comments.post({
      body: '@docbot summarize',
      quote: 'Hello',
      from: 1,
      to: 6,
      version: deploy.version,
    });
    const runs = () => db.select().from(agentRun).where(eq(agentRun.documentId, deploy.id));
    expect((await runs()).map((run) => run.status)).toEqual(['pending']);
    const queue = async () =>
      (await asOwner.projects({ projectKey: 'MKT' })['agent-runs'].queue.get({ query: {} })).data!
        .items;
    expect(await queue()).toHaveLength(1);

    await asOwner.documents({ documentId: deploy.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: deploy.version,
    });

    expect((await runs()).map((run) => run.status)).toEqual(['canceled']);
    expect(await queue()).toEqual([]);
  });

  it("keeps a moved page's runs, without its title, in the agent's run history of the old project", async () => {
    const { asOwner, mkt, ops, deploy } = await setup();
    const created = await createAgent(asOwner, 'MKT', {
      name: 'Doc Bot',
      username: 'docbot',
      kind: 'internal',
    });
    const agentId = created.data!.agent.id;
    await asOwner.documents({ documentId: deploy.id }).comments.post({
      body: '@docbot summarize',
      quote: 'Hello',
      from: 1,
      to: 6,
      version: deploy.version,
    });
    const member = await addProjectMember(asOwner, 'MKT');
    const history = async (client: Api) => {
      const runs = client.teams({ teamId: mkt.teamId })['ai-agents']({ agentId }).runs;
      return (await runs.get()).data!.items;
    };
    expect(await history(member)).toMatchObject([
      { documentId: deploy.id, documentTitle: 'Deploy' },
    ]);

    await asOwner.documents({ documentId: deploy.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: deploy.version,
    });

    const moved = { documentId: deploy.id, documentTitle: null, status: 'canceled' };
    expect(await history(asOwner)).toMatchObject([moved]);
    expect(await history(member)).toMatchObject([moved]);
  });

  it('refuses a move it cannot make', async () => {
    const { asOwner, mkt, ops, docs, deploy } = await setup();
    const page = asOwner.documents({ documentId: deploy.id });
    const steps = (await docs(asOwner).post({ title: 'Steps', parentId: deploy.id })).data!;

    const notAnId = await page.move.post({ projectId: 0, parentId: null, version: deploy.version });
    expect(notAnId.status).toBe(400);
    const stale = await page.move.post({ projectId: ops.id, parentId: null, version: 99 });
    expect(stale.status).toBe(409);
    const sameProject = await page.move.post({
      projectId: mkt.id,
      parentId: null,
      version: deploy.version,
    });
    expect(sameProject.status).toBe(400);
    const parentElsewhere = await page.move.post({
      projectId: ops.id,
      parentId: steps.id,
      version: deploy.version,
    });
    expect(parentElsewhere.status).toBe(400);
    const missing = await page.move.post({
      projectId: 999999,
      parentId: null,
      version: deploy.version,
    });
    expect(missing.status).toBe(404);
    await asOwner
      .projects({ projectKey: 'OPS' })
      .settings.patch({ features: { documents: false } });
    const docsOff = await page.move.post({
      projectId: ops.id,
      parentId: null,
      version: deploy.version,
    });
    expect(docsOff.status).toBe(403);
    expect((await page.get()).data).toMatchObject({ projectId: mkt.id });
  });

  it('refuses a project of another workspace', async () => {
    const { asOwner, owner, deploy } = await setup();
    const other = await signUpTestUser({ name: 'Other' });
    const asOther = authedApi(other.cookie);
    const foreign = (await createProject(asOther, { key: 'FOR', name: 'Foreign' })).data!;
    const invite = await asOther
      .projects({ projectKey: 'FOR' })
      .invites.post({ email: owner.email, role: 'member' });
    await asOwner.invites({ token: invite.data!.token }).accept.post();

    const res = await asOwner.documents({ documentId: deploy.id }).move.post({
      projectId: foreign.id,
      parentId: null,
      version: deploy.version,
    });

    expect(res.status).toBe(400);
  });

  it('needs create in the new project and the rights an archive needs here', async () => {
    const { asOwner, mkt, ops, docs, deploy } = await setup();
    const user = await joinProject(asOwner, 'MKT', { name: 'Member' });
    const member = user.api;
    const mine = (await docs(member).post({ title: 'Mine' })).data!;

    const notInTarget = await member.documents({ documentId: mine.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: mine.version,
    });
    expect(notInTarget.status).toBe(403);

    const secret = (await docs(asOwner).post({ title: 'Secret', isPrivate: true })).data!;
    const shared = (
      await asOwner.documents({ documentId: secret.id }).access.post({
        version: secret.version,
        isPrivate: true,
        memberIds: [user.userId],
      })
    ).data!;
    await asOwner
      .projects({ projectKey: 'OPS' })
      .members.post({ userId: user.userId, role: 'member' });
    const notOwner = await member.documents({ documentId: secret.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: shared.version,
    });
    expect(notOwner.status).toBe(403);

    // Moved away, the page would leave its owner, as an archive would.
    const someoneElses = await member.documents({ documentId: deploy.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: deploy.version,
    });
    expect(someoneElses.status).toBe(403);

    const own = await member.documents({ documentId: mine.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: mine.version,
    });
    expect(own.status).toBe(200);

    const theirs = (await docs(member).post({ title: 'Theirs' })).data!;
    const byProjectOwner = await asOwner.documents({ documentId: theirs.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: theirs.version,
    });
    expect(byProjectOwner.status).toBe(200);

    const role = (
      await asOwner.teams({ teamId: mkt.teamId }).roles.post({
        name: 'Writer',
        permissions: { documents: { read: true, create: true, edit: true } },
      })
    ).data!;
    const writer = await joinProject(asOwner, 'MKT', { roleId: role.id, name: 'Writer' });
    const asWriter = writer.api;
    await asOwner
      .projects({ projectKey: 'OPS' })
      .members.post({ userId: writer.userId, role: 'member' });
    const written = (await docs(asWriter).post({ title: 'Written' })).data!;
    const noDelete = await asWriter.documents({ documentId: written.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: written.version,
    });
    expect(noDelete.status).toBe(403);
  });
});

describe('GET /documents/:documentId/location', () => {
  beforeEach(resetDb);

  it('names the project that holds a page now, to those who can see it', async () => {
    const { asOwner, ops, docs, deploy } = await setup();
    const secret = (await docs(asOwner).post({ title: 'Secret', isPrivate: true })).data!;
    await asOwner.documents({ documentId: deploy.id }).move.post({
      projectId: ops.id,
      parentId: null,
      version: deploy.version,
    });
    const member = await addProjectMember(asOwner, 'MKT');

    const found = await asOwner.documents({ documentId: deploy.id }).location.get();
    expect(found.status).toBe(200);
    expect(found.data).toEqual({
      workspaceId: deploy.workspaceId,
      teamId: ops.teamId,
      projectId: ops.id,
      workspaceSlug: ops.workspaceSlug,
      teamRef: ops.ref.split('.')[0]!,
      projectRef: ops.ref,
    });
    expect((await member.documents({ documentId: deploy.id }).location.get()).status).toBe(403);
    expect((await member.documents({ documentId: secret.id }).location.get()).status).toBe(404);
    expect((await asOwner.documents({ documentId: 999999 }).location.get()).status).toBe(404);
  });
});
