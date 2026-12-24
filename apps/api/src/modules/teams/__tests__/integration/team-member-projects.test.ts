import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createRole } from '#tests/helpers/roles';

async function setup() {
  const founder = await signUpTestUser();
  const asFounder = authedApi(founder.cookie);
  await createProject(asFounder, { key: 'WEB', name: 'Website' });
  await createProject(asFounder, { key: 'APP', name: 'Mobile app' });
  const teamId = (await asFounder.projects({ projectKey: 'WEB' }).get()).data!.project.teamId;

  const join = async (role: 'manager' | 'member') => {
    const user = await signUpTestUser();
    const invite = await asFounder.teams({ teamId }).invites.post({ email: user.email, role });
    const client = authedApi(user.cookie);
    await client.invites({ token: invite.data!.token }).accept.post();
    return { userId: user.userId, client };
  };
  return { asFounder, founderId: founder.userId, teamId, join };
}

describe("a team member's projects", () => {
  beforeEach(resetDb);

  it('lists every project of the team by name, with the role held in each', async () => {
    const { asFounder, teamId, join } = await setup();
    const { userId } = await join('member');
    const role = (
      await createRole(asFounder, 'WEB', {
        name: 'Release manager',
        permissions: { work_items: { read: true } },
      })
    ).data!;
    await asFounder
      .projects({ projectKey: 'WEB' })
      .members.post({ userId, role: 'member', roleId: role.id });

    const { status, data } = await asFounder.teams({ teamId }).members({ userId }).projects.get();

    expect(status).toBe(200);
    expect(data).toMatchObject([
      { key: 'APP', name: 'Mobile app', archivedAt: null, membership: null },
      {
        name: 'Website',
        membership: {
          role: 'member',
          roleId: role.id,
          roleName: 'Release manager',
          source: 'invite',
          isLastOwner: false,
        },
      },
    ]);
  });

  it('marks the only owner of a project until another one joins', async () => {
    const { asFounder, founderId, teamId, join } = await setup();
    const { userId } = await join('member');
    const lastOwnerOf = async () =>
      (await asFounder.teams({ teamId }).members({ userId: founderId }).projects.get()).data!.map(
        (one) => [one.name, one.membership?.isLastOwner],
      );
    expect(await lastOwnerOf()).toEqual([
      ['Mobile app', true],
      ['Website', true],
    ]);

    await asFounder.projects({ projectKey: 'WEB' }).members.post({ userId, role: 'owner' });

    expect(await lastOwnerOf()).toEqual([
      ['Mobile app', true],
      ['Website', false],
    ]);
  });

  it('leaves out the projects of other teams', async () => {
    const { asFounder, teamId, join } = await setup();
    const { userId, client } = await join('member');
    await createProject(client, { key: 'OWN', name: 'Own' });

    const { data } = await asFounder.teams({ teamId }).members({ userId }).projects.get();

    expect(data!.map((one) => one.name)).toEqual(['Mobile app', 'Website']);
  });

  it('is read by a manager of the team and refused to a plain member', async () => {
    const { teamId, join } = await setup();
    const manager = await join('manager');
    const member = await join('member');
    const read = (client: typeof manager.client) =>
      client.teams({ teamId }).members({ userId: member.userId }).projects.get();

    expect((await read(manager.client)).status).toBe(200);
    expect((await read(member.client)).status).toBe(403);
  });

  it('404s for someone outside the team', async () => {
    const { asFounder, teamId } = await setup();
    const outsider = await signUpTestUser();

    const { status } = await asFounder
      .teams({ teamId })
      .members({ userId: outsider.userId })
      .projects.get();

    expect(status).toBe(404);
  });
});
