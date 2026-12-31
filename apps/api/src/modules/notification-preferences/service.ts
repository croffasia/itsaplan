import {
  db,
  deliveryEmailConfig,
  getDeliveryConfigs,
  project,
  projectMember,
  team,
  teamMember,
  userNotificationDefault,
  userNotificationPreference,
} from '@repo/db';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { outsideLockedWorkspaces } from '#shared/workspace-locks';
import { slackAppsByWorkspace } from '#modules/slack/service';
import { discordWorkspaces } from '#modules/discord/service';
import { telegramSendersByTeam } from '#modules/telegram/service';
import { workspaceGrants } from '#modules/workspaces/service';
import { extraRequestEvents, type CoreRequestEvent } from '#modules/notifications/request-events';

// A user's own notification preferences: for each event type, whether they want it
// by email, Telegram, Slack, Discord and/or Web Push. A project they set has a row of its own;
// every other project follows their defaults. Without either they receive nothing
// (opt-in).

// The events a member can subscribe to: those matching the inbox notification types, and those of
// requests, which an extension of the api adds to (`setRequestEvents`).
export type EventKey =
  'assigned' | 'mentioned' | 'commented' | 'state_changed' | 'reacted' | CoreRequestEvent;
export type EventToggles = Record<EventKey, boolean> & Record<string, boolean>;

export interface NotificationPreferenceDto {
  emailEvents: EventToggles;
  telegramEvents: EventToggles;
  slackEvents: EventToggles;
  discordEvents: EventToggles;
  pushEvents: EventToggles;
}

export interface ProjectPreferenceDto {
  id: number;
  name: string;
  team: { id: number; name: string };
  telegramBot: string | null;
  slackTeamId: string | null;
  discord: boolean;
  email: boolean;
  // Null while the project follows the defaults.
  preferences: NotificationPreferenceDto | null;
}

export interface AccountNotificationPreferencesDto {
  defaults: NotificationPreferenceDto;
  defaultsEmail: boolean;
  projects: ProjectPreferenceDto[];
}

// The body's shape: `reacted` and the events of requests are optional.
type OptionalKey = 'reacted' | CoreRequestEvent;
type EventTogglesInput = Record<Exclude<EventKey, OptionalKey>, boolean> &
  Partial<Record<OptionalKey, boolean>>;

export interface AccountNotificationPreferencesInput {
  defaults?: Required<ProjectPreferenceInput>;
  resetProjects?: boolean;
  projects?: { projectId: number; preferences: Required<ProjectPreferenceInput> | null }[];
}

export interface ProjectPreferenceInput {
  emailEvents: EventTogglesInput;
  telegramEvents: EventTogglesInput;
  // Left out, what the project sends there now is kept.
  slackEvents?: EventTogglesInput;
  discordEvents?: EventTogglesInput;
  pushEvents?: EventTogglesInput;
}

// Fills a set that may lack keys into a full EventToggles. A missing key reads as off.
function toToggles(value: unknown): EventToggles {
  const o = (value ?? {}) as Partial<EventToggles>;
  return {
    ...Object.fromEntries(extraRequestEvents().map((event) => [event, Boolean(o[event])])),
    assigned: Boolean(o.assigned),
    mentioned: Boolean(o.mentioned),
    commented: Boolean(o.commented),
    state_changed: Boolean(o.state_changed),
    reacted: Boolean(o.reacted),
    request_received: Boolean(o.request_received),
    request_assigned: Boolean(o.request_assigned),
    request_decided: Boolean(o.request_decided),
  };
}

function toDto(row?: {
  emailEvents: unknown;
  telegramEvents: unknown;
  slackEvents: unknown;
  discordEvents: unknown;
  pushEvents: unknown;
}): NotificationPreferenceDto {
  return {
    emailEvents: toToggles(row?.emailEvents),
    telegramEvents: toToggles(row?.telegramEvents),
    slackEvents: toToggles(row?.slackEvents),
    discordEvents: toToggles(row?.discordEvents),
    pushEvents: toToggles(row?.pushEvents),
  };
}

// Only the events the body names, so one a client does not know keeps its value (`overStored`).
function toStored(input: ProjectPreferenceInput): NotificationPreferenceDto {
  const named = (events: Partial<EventTogglesInput> = {}) =>
    Object.fromEntries(
      Object.entries(toToggles(events)).filter(([event]) => event in events),
    ) as EventToggles;
  return {
    emailEvents: named(input.emailEvents),
    telegramEvents: named(input.telegramEvents),
    slackEvents: named(input.slackEvents),
    discordEvents: named(input.discordEvents),
    pushEvents: named(input.pushEvents),
  };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const eventColumns = {
  emailEvents: userNotificationPreference.emailEvents,
  telegramEvents: userNotificationPreference.telegramEvents,
  slackEvents: userNotificationPreference.slackEvents,
  discordEvents: userNotificationPreference.discordEvents,
  pushEvents: userNotificationPreference.pushEvents,
};

// Replaces what a row has with the inserted sets, and keeps the events they do not name.
function overStored(table: typeof userNotificationPreference | typeof userNotificationDefault) {
  return {
    emailEvents: sql`${table.emailEvents} || excluded.email_events`,
    telegramEvents: sql`${table.telegramEvents} || excluded.telegram_events`,
    slackEvents: sql`${table.slackEvents} || excluded.slack_events`,
    discordEvents: sql`${table.discordEvents} || excluded.discord_events`,
    pushEvents: sql`${table.pushEvents} || excluded.push_events`,
    updatedAt: sql`now()`,
  };
}

const defaultColumns = {
  emailEvents: userNotificationDefault.emailEvents,
  telegramEvents: userNotificationDefault.telegramEvents,
  slackEvents: userNotificationDefault.slackEvents,
  discordEvents: userNotificationDefault.discordEvents,
  pushEvents: userNotificationDefault.pushEvents,
};

// Gives projects that follow the defaults a copy of them as their own settings, so what the body
// leaves out keeps its value there too.
async function startFromDefaults(tx: Tx, userId: string, projectIds: number[]): Promise<void> {
  const [defaults] = await tx
    .select(defaultColumns)
    .from(userNotificationDefault)
    .where(eq(userNotificationDefault.userId, userId));
  if (!defaults) return;
  await tx
    .insert(userNotificationPreference)
    .values(projectIds.map((projectId) => ({ userId, projectId, ...defaults })))
    .onConflictDoNothing();
}

// The teams whose projects have an email provider to send through.
async function emailTeams(teamIds: number[]): Promise<Set<number>> {
  const configs = await getDeliveryConfigs(teamIds);
  const sends = await Promise.all(
    [...configs].map(
      async ([id, config]) => [id, (await deliveryEmailConfig(config)) !== null] as const,
    ),
  );
  return new Set(sends.flatMap(([id, on]) => (on ? [id] : [])));
}

// The defaults and every project the user is a member of, hidden ones included: those
// notify too. An archived project, or one in a locked workspace, sends nothing.
export async function getAccountPreferences(
  userId: string,
): Promise<AccountNotificationPreferencesDto> {
  const open = await outsideLockedWorkspaces(project.id);
  const [[defaults], granted, rows] = await Promise.all([
    db
      .select(defaultColumns)
      .from(userNotificationDefault)
      .where(eq(userNotificationDefault.userId, userId)),
    workspaceGrants(userId),
    db
      .select({
        id: project.id,
        name: project.name,
        teamId: team.id,
        teamName: team.name,
        workspaceId: team.workspaceId,
        preferences: eventColumns,
      })
      .from(projectMember)
      .innerJoin(project, eq(project.id, projectMember.projectId))
      .innerJoin(team, eq(team.id, project.teamId))
      .leftJoin(
        userNotificationPreference,
        and(
          eq(userNotificationPreference.projectId, project.id),
          eq(userNotificationPreference.userId, userId),
        ),
      )
      .where(and(eq(projectMember.userId, userId), isNull(project.archivedAt), open))
      .orderBy(sql`lower(${team.name})`, team.id, sql`lower(${project.name})`, project.id),
  ]);
  // A request of no project goes out through any project of its team, by the defaults, to a
  // member of the team or to someone whose workspace role reaches it.
  const requestTeams = await db
    .selectDistinct({ teamId: project.teamId })
    .from(project)
    .where(
      and(
        or(
          inArray(
            project.teamId,
            db
              .select({ teamId: teamMember.teamId })
              .from(teamMember)
              .where(eq(teamMember.userId, userId)),
          ),
          inArray(project.teamId, [...granted.keys()]),
        ),
        open,
      ),
    );
  const workspaceIds = [...new Set(rows.map((r) => r.workspaceId))];
  const teamIds = [...new Set(rows.map((r) => r.teamId))];
  const [telegram, slackApps, discord, email] = await Promise.all([
    telegramSendersByTeam(teamIds),
    slackAppsByWorkspace(workspaceIds),
    discordWorkspaces(workspaceIds),
    emailTeams([...new Set([...teamIds, ...requestTeams.map((r) => r.teamId)])]),
  ]);
  return {
    defaults: toDto(defaults),
    defaultsEmail: email.size > 0,
    projects: rows.map((row) => ({
      id: row.id,
      name: row.name,
      team: { id: row.teamId, name: row.teamName },
      telegramBot: telegram.get(row.teamId)?.bot ?? null,
      slackTeamId: slackApps.get(row.workspaceId)?.slackTeamId ?? null,
      discord: discord.has(row.workspaceId),
      email: email.has(row.teamId),
      preferences: row.preferences && toDto(row.preferences),
    })),
  };
}

// Replaces the defaults and the settings of the listed projects, all or nothing.
export async function updateAccountPreferences(
  userId: string,
  { defaults, resetProjects, projects = [] }: AccountNotificationPreferencesInput,
): Promise<void> {
  const byProject = new Map(projects.map((p) => [p.projectId, p.preferences]));
  const projectIds = [...byProject.keys()];
  const following = projectIds.filter((id) => byProject.get(id) === null);
  const own = [...byProject].flatMap(([projectId, preferences]) =>
    preferences ? [{ userId, projectId, ...toStored(preferences) }] : [],
  );
  const open = await outsideLockedWorkspaces(project.id);
  await db.transaction(async (tx) => {
    if (projectIds.length > 0) {
      const memberships = await tx
        .select({ projectId: projectMember.projectId })
        .from(projectMember)
        .innerJoin(project, eq(project.id, projectMember.projectId))
        .where(
          and(
            eq(projectMember.userId, userId),
            inArray(projectMember.projectId, projectIds),
            isNull(project.archivedAt),
            open,
          ),
        );
      if (memberships.length < projectIds.length) {
        throw new HttpError(
          403,
          'One of these projects is archived, or you are not a member of it',
        );
      }
    }
    if (defaults) {
      await tx
        .insert(userNotificationDefault)
        .values({ userId, ...toStored(defaults) })
        .onConflictDoUpdate({
          target: userNotificationDefault.userId,
          set: overStored(userNotificationDefault),
        });
    }
    if (resetProjects) {
      await tx
        .delete(userNotificationPreference)
        .where(eq(userNotificationPreference.userId, userId));
    }
    if (following.length > 0) {
      await tx
        .delete(userNotificationPreference)
        .where(
          and(
            eq(userNotificationPreference.userId, userId),
            inArray(userNotificationPreference.projectId, following),
          ),
        );
    }
    if (own.length > 0) {
      await startFromDefaults(
        tx,
        userId,
        own.map(({ projectId }) => projectId),
      );
      await tx
        .insert(userNotificationPreference)
        .values(own)
        .onConflictDoUpdate({
          target: [userNotificationPreference.userId, userNotificationPreference.projectId],
          set: overStored(userNotificationPreference),
        });
    }
  });
}

// What a member gets from one project: its own settings, or the defaults it follows.
export async function getProjectPreferences(
  userId: string,
  projectId: number,
): Promise<NotificationPreferenceDto> {
  return (await getPreferencesForUsers(projectId, [userId])).get(userId) ?? toDto();
}

// Gives a project settings of its own and returns the stored result. A channel or an event left
// out keeps what the project sends now.
export async function setProjectPreferences(
  userId: string,
  projectId: number,
  input: ProjectPreferenceInput,
): Promise<NotificationPreferenceDto> {
  return db.transaction(async (tx) => {
    await startFromDefaults(tx, userId, [projectId]);
    const [stored] = await tx
      .insert(userNotificationPreference)
      .values({ userId, projectId, ...toStored(input) })
      .onConflictDoUpdate({
        target: [userNotificationPreference.userId, userNotificationPreference.projectId],
        set: overStored(userNotificationPreference),
      })
      .returning(eventColumns);
    return toDto(stored);
  });
}

// What each of a set of members gets from one project, or by their defaults when it is null, keyed
// by user id. Members with neither settings of the project nor defaults are omitted; the caller
// treats them as opted out. Used by the outbound enqueue path to decide which channels each
// recipient wants.
export async function getPreferencesForUsers(
  projectId: number | null,
  userIds: string[],
): Promise<Map<string, NotificationPreferenceDto>> {
  if (userIds.length === 0) return new Map();
  const [defaults, own] = await Promise.all([
    db
      .select({ userId: userNotificationDefault.userId, ...defaultColumns })
      .from(userNotificationDefault)
      .where(inArray(userNotificationDefault.userId, userIds)),
    projectId === null
      ? []
      : db
          .select({ userId: userNotificationPreference.userId, ...eventColumns })
          .from(userNotificationPreference)
          .where(
            and(
              eq(userNotificationPreference.projectId, projectId),
              inArray(userNotificationPreference.userId, userIds),
            ),
          ),
  ]);
  return new Map([...defaults, ...own].map((r) => [r.userId, toDto(r)]));
}
