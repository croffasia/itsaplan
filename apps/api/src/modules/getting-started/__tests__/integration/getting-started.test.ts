import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { auth } from '@repo/auth';
import { authedApi } from '#tests/helpers/app';
import { resetDb } from '#tests/helpers/db';
import { CORE_GUIDE, setGuide } from '../../service';
import { GUIDE_TEXTS } from '../../texts';

// Signs up as the web does, with the chosen language in Accept-Language.
async function signUp(email: string, language: string) {
  const res = await auth.handler(
    new Request(`${new URL(process.env.API_URL!).origin}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'accept-language': language },
      body: JSON.stringify({ email, password: 'test-password-123', name: 'Owner' }),
    }),
  );
  const { user } = (await res.json()) as { user: { id: string } };
  const cookie = res.headers
    .getSetCookie()
    .map((one) => one.split(';')[0])
    .join('; ');
  return { client: authedApi(cookie), userId: user.id };
}

describe('the guide project', () => {
  beforeEach(async () => {
    await resetDb();
    setGuide(CORE_GUIDE);
  });

  afterEach(() => setGuide(null));

  it('waits for the first account in the language it signed up in', async () => {
    const { client, userId } = await signUp('owner@example.test', 'uk');
    const texts = GUIDE_TEXTS.uk;

    expect((await client.account.preferences.get()).data?.locale).toBe('uk');
    const projects = (await client.projects.get()).data!;
    expect(projects.map(({ key, name, isFavorite }) => ({ key, name, isFavorite }))).toEqual([
      { key: 'START', name: texts.project.name, isFavorite: true },
    ]);
    const { ref, workspaceSlug, teamRef } = projects[0]!;
    const project = client.projects({ projectKey: ref });

    const [initiative] = (await project.initiatives.get({ query: {} })).data!.items;
    const [cycle] = (await project.cycles.get({ query: {} })).data!;
    expect(initiative).toMatchObject({
      title: texts.initiative.title,
      status: 'active',
      ownerUserId: userId,
    });
    expect(cycle).toMatchObject({ name: texts.cycle.name, status: 'active' });
    for (const timezone of ['Pacific/Pago_Pago', 'Pacific/Kiritimati']) {
      await client.teams({ teamId: projects[0]!.teamId }).timezone.put({ timezone });
      const [moved] = (await project.cycles.get({ query: {} })).data!;
      expect(moved).toMatchObject({ timezone, status: 'active' });
      const { summary } = (await client.cycles({ cycleId: moved!.id }).report.get()).data!;
      expect(summary.planned.issues).toBeGreaterThan(0);
      expect(summary.added.issues).toBe(0);
    }

    const teamPath = `/${workspaceSlug}/${teamRef}`;
    const links = {
      workspaceSettings: `/${workspaceSlug}/settings/info`,
      teamSettings: `${teamPath}/settings`,
      teamProjects: `${teamPath}/settings/projects`,
      teamMembers: `${teamPath}/settings/members`,
      projectRoles: `${teamPath}/settings/roles`,
      integrations: `${teamPath}/settings/integrations`,
      agents: `${teamPath}/settings/ai-agents`,
      agentTools: `${teamPath}/settings/agent-tools`,
      agentSkills: `${teamPath}/settings/agent-skills`,
      agentRuns: `${teamPath}/settings/queue`,
      agentUsage: `${teamPath}/settings/analytics`,
      authentication: '/god/authentication',
      authProvider: '/god/auth-provider',
      emailProvider: '/god/email',
      users: '/god/users',
      systemRoles: '/god/roles',
      storage: '/god/storage',
      instanceGeneral: '/god/general',
      initiative: `${teamPath}/START/initiatives/${initiative!.id}`,
      cycle: `${teamPath}/START/cycles/${cycle!.id}`,
    };
    const guide = texts.issues(links);
    const pages = texts.pages(links);
    const columns = (await project.get()).data!.columns;
    const inColumn = (stateType: string) => columns.find((one) => one.stateType === stateType)!.id;
    const { repository, ...todo } = guide;
    const expected = [
      ...Object.values(todo).map((text) => ({
        text,
        assigneeUserId: userId,
        initiative: expect.objectContaining({ id: initiative!.id }),
        cycle: expect.objectContaining({ id: cycle!.id }),
        columnId: inColumn('unstarted'),
      })),
      {
        text: repository,
        assigneeUserId: null,
        initiative: null,
        cycle: null,
        columnId: inColumn('backlog'),
      },
    ];
    const board = (await project.issues.get()).data!;
    const titles = Object.values(todo).map((text) => text.title);
    expect(
      board.filter((one) => one.columnId === inColumn('unstarted')).map((one) => one.title),
    ).toEqual(titles);
    const recent = (await client.issues.get({ query: { assigneeUserId: userId } })).data!;
    expect(recent.map((one) => one.title)).toEqual(titles);
    for (const { text, ...fields } of expected) {
      const { sequenceNumber } = board.find((one) => one.title === text.title)!;
      const issue = (await project.issues({ sequenceNumber }).get()).data!;
      expect(issue).toMatchObject({
        title: text.title,
        description: text.description.join('\n\n'),
        ...fields,
      });
      expect(issue.checklists).toHaveLength(1);
      expect(issue.checklists[0]!.title).toBe(texts.checklist);
      expect(issue.checklists[0]!.items.map((item) => item.content)).toEqual(text.steps);
      const attached = (await project.documents['for-issue']({ issueId: issue.id }).get()).data!;
      const named = Object.values(pages)
        .map((page) => page.title)
        .filter((title) => issue.description.includes(`**${title}**`));
      expect(attached.map((page) => page.title).sort()).toEqual(named.sort());
    }
    const tree = (await project.documents.get({ query: {} })).data!;
    expect(tree.map((page) => page.title)).toEqual(Object.values(pages).map((page) => page.title));
    for (const [index, { content }] of Object.values(pages).entries()) {
      const page = (await client.documents({ documentId: tree[index]!.id }).get()).data!;
      expect(page.content).toBe(content.map((block) => [block].flat().join('\n')).join('\n\n'));
    }
    expect((await client.notifications.get({ query: {} })).data!.items).toEqual([]);
  });

  it('follows the guide a build puts in its place', async () => {
    setGuide({
      issues: [{ key: 'signUp' }, { key: 'team' }],
      texts: () => ({ ...GUIDE_TEXTS.en, project: { name: 'Welcome', description: '' } }),
    });
    const { client } = await signUp('owner@example.test', 'de');

    const [guide] = (await client.projects.get()).data!;
    expect(guide!.name).toBe('Welcome');
    const board = (await client.projects({ projectKey: guide!.ref }).issues.get()).data!;
    expect(board.map((one) => [one.title, one.priority])).toEqual([
      ['Choose who can sign up', null],
      ['Invite your team', null],
    ]);
  });

  it('is not made for another account, nor again once it is deleted', async () => {
    const owner = await signUp('owner@example.test', 'en');
    const [guide] = (await owner.client.projects.get()).data!;
    await owner.client.projects({ projectKey: guide!.ref }).delete();

    const other = await signUp('other@example.test', 'en');

    expect((await other.client.projects.get()).data).toEqual([]);
    expect((await owner.client.projects.get()).data).toEqual([]);
  });
});
