import { describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { encryptSecret } from '@repo/crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../client';
import {
  defaultNotificationConfig,
  readTeamNotificationConfig,
  readWorkspaceNotificationConfig,
} from '../domains/notification-settings';
import {
  team,
  teamMember,
  teamNotificationSetting,
  user,
  workspace,
  workspaceManager,
} from '../schema';

// The data step of migration 0259, which hands a team's settings to its workspace.

async function runMove(): Promise<void> {
  const file = new URL('../../drizzle/0259_workspace_notifications.sql', import.meta.url);
  const statements = (await Bun.file(file).text()).split('--> statement-breakpoint');
  for (const statement of statements.slice(-3)) await db.execute(sql.raw(statement));
}

async function makeWorkspace(inherited = false): Promise<number> {
  const [row] = await db
    .insert(workspace)
    .values({ name: 'Movers', slug: `movers-${randomUUID()}`, inherited })
    .returning({ id: workspace.id });
  return row!.id;
}

async function makeUser(): Promise<string> {
  const id = randomUUID();
  await db.insert(user).values({ id, name: 'Owner', email: `${id}@example.test` });
  return id;
}

type Email = 'instance' | 'own' | 'off';

async function makeTeam(
  workspaceId: number,
  {
    email = 'own',
    from = '',
    host = '',
    password = '',
    apiKey = '',
    botToken = '',
  }: {
    email?: Email;
    from?: string;
    host?: string;
    password?: string;
    apiKey?: string;
    botToken?: string;
  },
): Promise<number> {
  const [row] = await db
    .insert(team)
    .values({ workspaceId, name: 'Movers' })
    .returning({ id: team.id });
  const base = defaultNotificationConfig();
  const system = { enabled: email === 'instance' };
  const smtp = { ...base.smtp, enabled: email === 'own', host, password };
  const resend = { enabled: apiKey.length > 0, apiKey };
  const telegram = { enabled: true, botToken };
  const config = { ...base, system, smtp, resend, from, telegram };
  await db.insert(teamNotificationSetting).values({
    teamId: row!.id,
    ...encryptSecret(JSON.stringify(config)),
    redacted: {
      system,
      smtp: { enabled: smtp.enabled, host: smtp.host, hasPassword: password.length > 0 },
      resend: { enabled: resend.enabled, hasApiKey: apiKey.length > 0 },
      telegram: { enabled: true, hasBotToken: botToken.length > 0 },
    },
  });
  return row!.id;
}

describe('moving team notification settings to the workspace', () => {
  it("moves those of a workspace's only team and leaves the rest in place", async () => {
    const single = await makeWorkspace();
    const singleTeam = await makeTeam(single, { from: 'single@example.test' });
    const several = await makeWorkspace();
    const severalTeam = await makeTeam(several, { from: 'first@example.test' });
    await db.insert(team).values({ workspaceId: several, name: 'Second' });
    const withBot = await makeWorkspace();
    const withBotTeam = await makeTeam(withBot, { email: 'instance', botToken: '1:team' });

    await runMove();

    expect(await readWorkspaceNotificationConfig(single)).toMatchObject({
      from: 'single@example.test',
      telegram: { enabled: true, own: false },
    });
    expect(await readTeamNotificationConfig(singleTeam)).toBeNull();
    for (const [workspaceId, teamId] of [
      [several, severalTeam],
      [withBot, withBotTeam],
    ] as const) {
      expect(await readWorkspaceNotificationConfig(workspaceId)).toBeNull();
      expect(await readTeamNotificationConfig(teamId)).not.toBeNull();
    }
    expect(await readTeamNotificationConfig(withBotTeam)).toMatchObject({
      telegram: { own: true, botToken: '1:team' },
    });
  });

  it("leaves a team's settings in place when they can be somebody else's", async () => {
    const workspaceOwner = await makeUser();
    const teamOwner = await makeUser();
    const manager = await makeUser();
    const makeOwnedTeam = async (owners: string[], inherited = false) => {
      const workspaceId = await makeWorkspace(inherited);
      await db.insert(workspaceManager).values([
        { workspaceId, userId: workspaceOwner, role: 'owner' },
        { workspaceId, userId: teamOwner, role: 'admin' },
      ]);
      const teamId = await makeTeam(workspaceId, { from: 'mail@example.test' });
      await db
        .insert(teamMember)
        .values([
          { teamId, userId: manager, role: 'manager' },
          ...owners.map((userId) => ({ teamId, userId, role: 'owner' })),
        ]);
      return { workspaceId, teamId };
    };
    const own = await makeOwnedTeam([workspaceOwner]);
    const foreign = await makeOwnedTeam([teamOwner]);
    const shared = await makeOwnedTeam([workspaceOwner, teamOwner]);
    const inherited = await makeOwnedTeam([workspaceOwner], true);

    await runMove();

    expect(await readWorkspaceNotificationConfig(own.workspaceId)).toMatchObject({
      from: 'mail@example.test',
    });
    expect(await readTeamNotificationConfig(own.teamId)).toBeNull();
    for (const { workspaceId, teamId } of [foreign, shared, inherited]) {
      expect(await readWorkspaceNotificationConfig(workspaceId)).toBeNull();
      expect(await readTeamNotificationConfig(teamId)).toMatchObject({
        from: 'mail@example.test',
      });
    }
  });

  it("leaves a team's mail account in place when its owner is the workspace's", async () => {
    const workspaceOwner = await makeUser();
    const accounts: { email?: Email; host?: string; password?: string; apiKey?: string }[] = [
      { password: 'secret' },
      { host: 'smtp.example.test' },
      { email: 'instance', apiKey: 're_secret' },
    ];
    const teams: { workspaceId: number; teamId: number }[] = [];
    for (const account of accounts) {
      const workspaceId = await makeWorkspace();
      await db
        .insert(workspaceManager)
        .values({ workspaceId, userId: workspaceOwner, role: 'owner' });
      const teamOwner = await makeUser();
      const teamId = await makeTeam(workspaceId, account);
      await db.insert(teamMember).values({ teamId, userId: teamOwner, role: 'owner' });
      // Deleting the account that saved the settings hands the team to the workspace's owner.
      await db.delete(user).where(eq(user.id, teamOwner));
      await db.insert(teamMember).values({ teamId, userId: workspaceOwner, role: 'owner' });
      teams.push({ workspaceId, teamId });
    }

    await runMove();

    for (const [i, { workspaceId, teamId }] of teams.entries()) {
      expect(await readWorkspaceNotificationConfig(workspaceId)).toBeNull();
      expect(await readTeamNotificationConfig(teamId)).toMatchObject({
        smtp: { host: accounts[i]!.host ?? '', password: accounts[i]!.password ?? '' },
        resend: { apiKey: accounts[i]!.apiKey ?? '' },
      });
    }
  });

  it('drops the settings of a team that set up nothing of its own', async () => {
    const single = await makeWorkspace();
    const several = await makeWorkspace();
    const followers = [
      await makeTeam(single, { email: 'instance' }),
      await makeTeam(several, { email: 'instance' }),
    ];
    const emailOff = await makeTeam(several, { email: 'off' });
    const unused = await makeTeam(several, { email: 'instance', password: 'secret' });

    await runMove();

    for (const teamId of followers) expect(await readTeamNotificationConfig(teamId)).toBeNull();
    expect(await readWorkspaceNotificationConfig(single)).toBeNull();
    expect(await readTeamNotificationConfig(emailOff)).toMatchObject({
      system: { enabled: false },
    });
    expect(await readTeamNotificationConfig(unused)).toMatchObject({
      smtp: { enabled: false, password: 'secret' },
    });
  });
});
