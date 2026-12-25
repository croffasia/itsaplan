import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { asc } from 'drizzle-orm';
import { db, notificationDelivery } from '@repo/db';
import { LOCALES, setExtraEmailTemplates } from '@repo/mailer';
import { authedApi, type Api, createProject, ownWorkspaceId } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { setRequestEvents } from '../../request-events';
import { notifyRequest, type RequestNotice } from '../../requests';

// What a member hears of a request: the core's events, and those an extension adds
// (`setRequestEvents`), go out by the channels the member turned on, and never to the inbox.

const EXTRA = {
  request_replied: {
    emoji: '💬',
    emailTemplate: 'widgetReplied',
    action: (locale: string, actor: string) => `${actor} replied (${locale})`,
  },
};
const text = {
  subject: '{actor}: {title}',
  heading: 'Reply',
  body: '{actor} replied to {title}',
  button: 'Open',
};

const NONE = {
  assigned: false,
  mentioned: false,
  commented: false,
  state_changed: false,
  reacted: false,
  request_received: false,
  request_assigned: false,
  request_decided: false,
};
const byEmail = (events: Record<string, boolean>) => ({
  emailEvents: { ...NONE, ...events },
  telegramEvents: NONE,
  slackEvents: NONE,
  discordEvents: NONE,
  pushEvents: NONE,
});

async function setup() {
  const user = await signUpTestUser();
  const api = authedApi(user.cookie);
  const project = (await createProject(api, { key: 'MKT', name: 'Marketing' })).data!;
  await api.workspaces({ workspaceId: await ownWorkspaceId(api) })['notification-settings'].put({
    smtp: {
      enabled: true,
      host: 'smtp.example.com',
      port: 587,
      encryption: 'none',
      username: 'mailer@example.com',
      password: 'secret',
      timeout: null,
    },
  });
  const tell = (notice: Partial<RequestNotice> = {}) =>
    notifyRequest({
      event: 'request_received',
      userId: user.userId,
      of: { projectId: project.id },
      title: 'Deploy <now>',
      url: ({ project: page }) => `${page}/requests?request=7`,
      tag: 'request-7',
      actorUserId: null,
      actorName: 'Ann',
      ...notice,
    });
  return { api, user, project, tell };
}

const preferences = (api: Api) => api.account['notification-preferences'];
const saved = async (api: Api) =>
  (await preferences(api).get()).data!.defaults.emailEvents as Record<string, boolean>;
const sent = async () =>
  (await db.select().from(notificationDelivery).orderBy(asc(notificationDelivery.id))).map(
    ({ recipient, payload }) => ({ recipient, subject: payload.subject, url: payload.url }),
  );

describe('what a member hears of a request', () => {
  beforeEach(async () => {
    await resetDb();
    setRequestEvents(EXTRA);
    setExtraEmailTemplates([
      {
        key: 'widgetReplied',
        group: 'notifications',
        samples: { actor: 'Ann', title: 'Deploy' },
        samplePath: '/requests/7',
        texts: Object.fromEntries(LOCALES.map((locale) => [locale, text])) as never,
      },
    ]);
  });
  afterEach(() => {
    setRequestEvents();
    setExtraEmailTemplates([]);
  });

  it('is sent only for an event the member turned on, and is never in the inbox', async () => {
    const { api, user, tell } = await setup();
    await tell();
    expect(await sent()).toEqual([]);

    await preferences(api).patch({
      defaults: byEmail({ request_received: true, request_replied: true }),
    });
    await tell();
    await tell({ event: 'request_replied' });
    await tell({ event: 'request_decided' });

    const mails = await sent();
    expect(mails.map(({ recipient, subject }) => [recipient, subject])).toEqual([
      [user.email, 'New request: Deploy <now>'],
      [user.email, 'Ann: Deploy <now>'],
    ]);
    expect(mails[0]!.url).toEndWith('/MKT/requests?request=7');
    expect((await api.notifications.get({ query: {} })).data!.items).toEqual([]);
  });

  it('is not sent to the one who did it', async () => {
    const { api, user, tell } = await setup();
    await preferences(api).patch({ defaults: byEmail({ request_received: true }) });
    await tell({ actorUserId: user.userId });
    expect(await sent()).toEqual([]);
  });

  it('follows the settings of its project, and the defaults when it is of a team', async () => {
    const { api, project, tell } = await setup();
    await preferences(api).patch({
      defaults: byEmail({ request_received: true }),
      projects: [{ projectId: project.id, preferences: byEmail({}) }],
    });
    await tell();
    expect(await sent()).toEqual([]);

    await tell({
      of: { teamId: project.teamId },
      url: ({ workspace }) => `${workspace}/-/requests`,
    });
    const [mail, ...rest] = await sent();
    expect(rest).toEqual([]);
    expect(mail!.url).toEndWith('/-/requests');
  });

  it('keeps the choice of an added event while its extension is off', async () => {
    const { api } = await setup();
    expect(await saved(api)).toEqual({ ...NONE, request_replied: false });
    await preferences(api).patch({ defaults: byEmail({ request_replied: true }) });

    setRequestEvents();
    expect(await saved(api)).toEqual(NONE);
    await preferences(api).patch({ defaults: byEmail({ assigned: true }) });

    setRequestEvents(EXTRA);
    expect(await saved(api)).toEqual({ ...NONE, assigned: true, request_replied: true });
  });

  it('keeps the events of requests a client that does not know them leaves out', async () => {
    const { api, project } = await setup();
    const ofProject = api.projects({ projectKey: project.key })['notification-preferences'];
    const on = byEmail({ request_received: true, request_replied: true });
    await preferences(api).patch({ defaults: on });
    await ofProject.put(on);
    const { assigned, mentioned, commented, state_changed } = NONE;
    const old = { assigned, mentioned, commented, state_changed };
    const res = await preferences(api).patch({
      defaults: {
        emailEvents: { ...old, assigned: true },
        telegramEvents: old,
        slackEvents: old,
        discordEvents: old,
        pushEvents: old,
      },
    });
    expect(res.status as number).toBe(204);
    const kept = { ...on.emailEvents, assigned: true };
    expect(await saved(api)).toEqual(kept);

    const own = await ofProject.put({
      emailEvents: { ...old, assigned: true },
      telegramEvents: old,
    });
    expect(own.data!.emailEvents).toEqual(kept);
    expect((await ofProject.get()).data!.emailEvents).toEqual(kept);
  });

  it('keeps them for a project that followed the defaults until now', async () => {
    const { api, project } = await setup();
    const ofProject = api.projects({ projectKey: project.key })['notification-preferences'];
    const on = byEmail({ request_received: true, request_replied: true });
    const { assigned, mentioned, commented, state_changed } = NONE;
    const old = { assigned, mentioned, commented, state_changed };
    const body = { emailEvents: { ...old, assigned: true }, telegramEvents: old };
    const kept = { ...on.emailEvents, assigned: true };

    await preferences(api).patch({ defaults: on });
    expect((await ofProject.put(body)).data!.emailEvents).toEqual(kept);

    await preferences(api).patch({ projects: [{ projectId: project.id, preferences: null }] });
    const own = { ...body, slackEvents: old, discordEvents: old, pushEvents: old };
    await preferences(api).patch({ projects: [{ projectId: project.id, preferences: own }] });
    expect((await ofProject.get()).data!.emailEvents).toEqual(kept);
  });

  it('refuses an event nobody added', async () => {
    const { tell } = await setup();
    setRequestEvents();
    await expect(tell({ event: 'request_replied' })).rejects.toThrow('Unknown request event');
  });
});
