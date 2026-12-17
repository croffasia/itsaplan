import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { createAgent, projectIdOf } from '#tests/helpers/agents';
import { AVATAR_URL, avatarStatus, imageFile } from '#tests/helpers/avatars';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

// An owner with a project and an agent working in it.
async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const ownerApi = authedApi(owner.cookie);
  const project = await createProject(ownerApi, { key: 'MKT', name: 'Marketing' });
  const created = await createAgent(ownerApi, 'MKT', {
    name: 'Bot',
    username: 'bot',
    kind: 'external',
  });
  return { ownerApi, teamId: project.data!.teamId, agent: created.data!.agent };
}

const agentRoutes = (api: Api, teamId: number, agentId: number) =>
  api.teams({ teamId })['ai-agents']({ agentId });

describe('agent avatar', () => {
  beforeEach(resetDb);

  it("sets its bot user's image, which every read of the agent shows", async () => {
    const { ownerApi, teamId, agent } = await setup();
    const routes = agentRoutes(ownerApi, teamId, agent.id);

    const first = await routes.avatar.post({ file: imageFile() });
    expect(first.status).toBe(200);
    const image = first.data!.image;
    expect(image).toMatch(AVATAR_URL);
    expect((await routes.get()).data).toMatchObject({ image });
    expect((await ownerApi.teams({ teamId })['ai-agents'].get()).data).toEqual([
      expect.objectContaining({ id: agent.id, image }),
    ]);
    expect((await ownerApi['ai-agents'].get()).data).toEqual([
      expect.objectContaining({ id: agent.id, image }),
    ]);
    const members = await ownerApi.teams({ teamId }).members.get({ query: { kind: 'agent' } });
    expect(members.data!.items).toEqual([expect.objectContaining({ userId: agent.userId, image })]);

    const second = await routes.avatar.post({ file: imageFile('avatar.webp') });
    expect(second.status).toBe(200);
    expect((await routes.get()).data).toMatchObject({ image: second.data!.image });
    expect(await avatarStatus(image)).toBe(404);

    expect((await routes.avatar.delete()).status).toBe(204);
    expect((await routes.get()).data).toMatchObject({ image: null });
    expect(await avatarStatus(second.data!.image)).toBe(404);
  });

  // As with the rest of the agent's settings, the avatar is the agent's in every project it
  // works in.
  it('refuses a member who is not in every project the agent works in', async () => {
    const { ownerApi, teamId, agent } = await setup();
    const ops = await ownerApi.teams({ teamId }).projects.post({ key: 'OPS', name: 'Operations' });
    await agentRoutes(ownerApi, teamId, agent.id).projects.put({
      projectIds: [await projectIdOf(ownerApi, 'MKT'), ops.data!.id],
    });
    const role = await createRole(ownerApi, 'MKT', {
      name: 'Agent handler',
      permissions: { ai_agents: { read: true, create: true, edit: true } },
    });
    const routes = agentRoutes(
      await addProjectMember(ownerApi, 'MKT', role.data!.id),
      teamId,
      agent.id,
    );

    expect((await routes.avatar.post({ file: imageFile() })).status).toBe(403);
    expect((await routes.avatar.delete()).status).toBe(403);
  });

  it('refuses an empty file and one that is not a raster image', async () => {
    const { ownerApi, teamId, agent } = await setup();
    const routes = agentRoutes(ownerApi, teamId, agent.id);

    for (const file of [
      imageFile('avatar.svg', '<svg/>'),
      imageFile('avatar.txt'),
      imageFile('avatar.png', ''),
    ]) {
      expect((await routes.avatar.post({ file })).status).toBe(400);
    }
    expect((await routes.get()).data).toMatchObject({ image: null });
  });

  it('deletes its avatar with the agent', async () => {
    const { ownerApi, teamId, agent } = await setup();
    const routes = agentRoutes(ownerApi, teamId, agent.id);
    const image = (await routes.avatar.post({ file: imageFile() })).data!.image;

    expect((await routes.delete()).status).toBe(204);
    expect(await avatarStatus(image)).toBe(404);
  });
});
