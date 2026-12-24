import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { asc, sql } from 'drizzle-orm';
import { db, notification, notificationDelivery } from '@repo/db';
import { LOCALES, setExtraEmailTemplates } from '@repo/mailer';
import { authedApi, type Api, createProject, ownWorkspaceId } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { setNotificationKinds, type NotificationKind } from '../../extension';
import { notifyExtension } from '../../service';

// A kind of notification an extension adds (`setNotificationKinds`): its events are in the inbox,
// the preferences and the channels beside the core's.

const WIDGETS = new Map([
  [7, 'Deploy <now>'],
  [8, 'Hidden'],
]);

const widgets: NotificationKind = {
  events: {
    widget_broken: {
      emoji: '🔧',
      emailTemplate: 'widgetBroken',
      action: (locale, actor) => `${actor} broke it (${locale})`,
    },
  },
  readable: () => sql`${notification.extensionId} <> 8`,
  titles: async (ids) => new Map([...WIDGETS].filter(([id]) => ids.includes(id))),
  path: (id) => `/widgets/${id}`,
};

const text = {
  subject: '{actor}: {title}',
  heading: 'Broken',
  body: '{actor} broke {title}',
  button: 'Open',
};

async function setup() {
  const user = await signUpTestUser();
  const api = authedApi(user.cookie);
  const project = (await createProject(api, { key: 'MKT', name: 'Marketing' })).data!;
  return { api, userId: user.userId, email: user.email, projectId: project.id };
}

const broken = (projectId: number, userId: string, extensionId = 7) =>
  notifyExtension({
    type: 'widget_broken',
    projectId,
    extensionId,
    recipientIds: [userId],
    actorUserId: null,
    actorName: 'Ann',
    quote: 'It *smokes*',
  });

const inbox = async (api: Api, query = {}) =>
  (await api.notifications.get({ query })).data!.items.map((n) => ({
    type: n.type,
    extensionId: n.extensionId,
    extensionTitle: n.extensionTitle,
    actorName: n.actorName,
  }));
const unread = async (api: Api) => (await api.notifications.unread.get({ query: {} })).data!.unread;
const item = {
  type: 'widget_broken',
  extensionId: 7,
  extensionTitle: 'Deploy <now>',
  actorName: 'Ann',
};

const core = {
  assigned: false,
  mentioned: false,
  commented: false,
  state_changed: false,
  reacted: false,
};
const all = (events: typeof core) => ({
  emailEvents: events,
  telegramEvents: events,
  slackEvents: events,
  discordEvents: events,
  pushEvents: events,
});
const on = { ...core, widget_broken: true };
const stored = async (api: Api) =>
  (await api.account['notification-preferences'].get()).data!.defaults.emailEvents;

describe('notifications of a kind an extension adds', () => {
  beforeEach(async () => {
    await resetDb();
    setNotificationKinds([widgets]);
    setExtraEmailTemplates([
      {
        key: 'widgetBroken',
        group: 'notifications',
        samples: { actor: 'Ann', title: 'Deploy' },
        samplePath: '/widgets/7',
        texts: Object.fromEntries(LOCALES.map((locale) => [locale, text])) as never,
      },
    ]);
  });
  afterEach(() => {
    setNotificationKinds();
    setExtraEmailTemplates([]);
  });

  it('lists, counts and filters them with the core’s, and clears them', async () => {
    const { api, userId, projectId } = await setup();
    await broken(projectId, userId);

    expect(await inbox(api)).toEqual([item]);
    expect(await inbox(api, { types: 'widget_broken' })).toEqual([item]);
    expect(await inbox(api, { types: 'assigned' })).toEqual([]);
    expect(await unread(api)).toBe(1);

    const read = await api.notifications['read-all'].post({ types: ['widget_broken'] });
    expect(read.data!.count).toBe(1);
    expect(await unread(api)).toBe(0);
    await api.notifications.delete(undefined, { query: { types: 'widget_broken' } });
    expect(await inbox(api)).toEqual([]);
  });

  it('leaves out an object the reader may not open, and every row while the kind is off', async () => {
    const { api, userId, projectId } = await setup();
    await broken(projectId, userId, 8);
    await broken(projectId, userId);
    expect(await inbox(api)).toEqual([item]);
    expect(await unread(api)).toBe(1);

    setNotificationKinds();
    expect(await inbox(api)).toEqual([]);
    expect(await unread(api)).toBe(0);
    const refused = await api.notifications['read-all'].post({ types: ['widget_broken'] });
    expect(refused.status).toBe(400);

    setNotificationKinds([widgets]);
    expect(await inbox(api)).toEqual([item]);
  });

  it('tells only members of the project, and not the one who did it', async () => {
    const { api, userId, projectId } = await setup();
    const stranger = await signUpTestUser();
    await notifyExtension({
      type: 'widget_broken',
      projectId,
      extensionId: 7,
      recipientIds: [userId, stranger.userId],
      actorUserId: userId,
    });

    expect(await inbox(api)).toEqual([]);
    expect(await inbox(authedApi(stranger.cookie))).toEqual([]);
  });

  it('keeps its events in the preferences, through a save while the kind is off', async () => {
    const { api } = await setup();
    const preferences = api.account['notification-preferences'];
    expect(await stored(api)).toEqual({ ...core, widget_broken: false } as typeof core);

    await preferences.patch({ defaults: all(on) });
    expect(await stored(api)).toEqual(on);

    setNotificationKinds();
    expect(await stored(api)).toEqual(core);
    await preferences.patch({ defaults: all({ ...core, assigned: true }) });

    setNotificationKinds([widgets]);
    expect(await stored(api)).toEqual({ ...on, assigned: true });
  });

  it('sends the email to a member who turned the event on, and to nobody else', async () => {
    const { api, userId, email, projectId } = await setup();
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
    await broken(projectId, userId);
    const queued = () =>
      db
        .select({
          recipient: notificationDelivery.recipient,
          payload: notificationDelivery.payload,
        })
        .from(notificationDelivery)
        .orderBy(asc(notificationDelivery.id));
    expect(await queued()).toEqual([]);

    await api.account['notification-preferences'].patch({ defaults: all(on) });
    await broken(projectId, userId);

    const [sent, ...rest] = await queued();
    expect(rest).toEqual([]);
    expect(sent!.recipient).toBe(email);
    expect(sent!.payload.subject).toBe('Ann: Deploy <now>');
    expect(sent!.payload.url).toEndWith('/MKT/widgets/7');
  });

  it('refuses a type the core has, one named twice, and one nobody added', async () => {
    const { projectId, userId } = await setup();
    const taken = { ...widgets, events: { assigned: widgets.events.widget_broken! } };
    expect(() => setNotificationKinds([taken])).toThrow("'assigned' is taken");
    expect(() => setNotificationKinds([widgets, widgets])).toThrow("'widget_broken' is taken");
    setNotificationKinds();
    await expect(broken(projectId, userId)).rejects.toThrow('Unknown notification type');
  });
});
