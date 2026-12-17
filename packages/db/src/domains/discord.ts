import { eq } from 'drizzle-orm';
import { decryptSecret } from '@repo/crypto';
import { db } from '../client';
import { project, team, workspaceDiscordSetting } from '../schema/app';
import { readSecret } from '../secrets';

// The Discord application notifications go through: the instance's, in app_secret under
// 'discord.app', unless a workspace set one of its own in workspace_discord_setting. Read
// by the api (settings, account connection, enqueue) and by the worker (send). The api
// owns the writes, so a field added here has to be set there too.

export const DISCORD_APP_SECRET_KEY = 'discord.app';

// One Discord application. Its bot sends the direct messages; the client secret runs the
// OAuth sign-in that connects a member's account. applicationId, the OAuth client id, and
// applicationName are resolved from the bot token when it is saved.
export interface DiscordApp {
  botToken: string; // secret
  clientSecret: string; // secret
  applicationId: string;
  applicationName: string;
}

export interface InstanceDiscordConfig extends DiscordApp {
  enabled: boolean;
}

// `own` sends through the application stored with the workspace instead of the
// instance's. `enabled` off sends nothing to Discord from the workspace's projects.
export interface WorkspaceDiscordConfig extends DiscordApp {
  enabled: boolean;
  own: boolean;
}

function emptyApp(): DiscordApp {
  return { botToken: '', clientSecret: '', applicationId: '', applicationName: '' };
}

export async function getInstanceDiscordConfig(): Promise<InstanceDiscordConfig> {
  const stored = await readSecret<InstanceDiscordConfig>(DISCORD_APP_SECRET_KEY);
  return { enabled: false, ...emptyApp(), ...stored };
}

// A workspace that saved nothing sends through the instance application.
function defaultWorkspaceDiscordConfig(): WorkspaceDiscordConfig {
  return { enabled: true, own: false, ...emptyApp() };
}

export async function readWorkspaceDiscordConfig(
  workspaceId: number,
): Promise<WorkspaceDiscordConfig> {
  const [row] = await db
    .select({
      ciphertext: workspaceDiscordSetting.ciphertext,
      iv: workspaceDiscordSetting.iv,
      authTag: workspaceDiscordSetting.authTag,
    })
    .from(workspaceDiscordSetting)
    .where(eq(workspaceDiscordSetting.workspaceId, workspaceId));
  if (!row) return defaultWorkspaceDiscordConfig();
  return {
    ...defaultWorkspaceDiscordConfig(),
    ...(JSON.parse(decryptSecret(row)) as WorkspaceDiscordConfig),
  };
}

// An application sends and connects accounts only once every part of it is set.
export function isDiscordAppUsable(app: DiscordApp): boolean {
  return app.botToken.length > 0 && app.clientSecret.length > 0 && app.applicationId.length > 0;
}

// The application that serves a workspace's projects, or null while Discord is off for them.
export async function discordAppForWorkspace(workspaceId: number): Promise<DiscordApp | null> {
  const workspaceConfig = await readWorkspaceDiscordConfig(workspaceId);
  if (!workspaceConfig.enabled) return null;
  if (workspaceConfig.own) return isDiscordAppUsable(workspaceConfig) ? workspaceConfig : null;
  const instance = await getInstanceDiscordConfig();
  return instance.enabled && isDiscordAppUsable(instance) ? instance : null;
}

export async function discordAppForProject(projectId: number): Promise<DiscordApp | null> {
  const [row] = await db
    .select({ workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(project.id, projectId));
  return row ? discordAppForWorkspace(row.workspaceId) : null;
}
