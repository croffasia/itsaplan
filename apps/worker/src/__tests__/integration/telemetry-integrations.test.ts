import { beforeEach, describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { apikey, db, project, team, webhook, workspace } from '@repo/db';
import { readSnapshot } from '../../telemetry';

const DAY = 24 * 60 * 60 * 1000;

async function makeProject(): Promise<number> {
  const [ws] = await db
    .insert(workspace)
    .values({ name: 'Integrations', slug: `integrations-${randomUUID()}` })
    .returning({ id: workspace.id });
  const [teamRow] = await db
    .insert(team)
    .values({ workspaceId: ws!.id, name: 'Integrations' })
    .returning({ id: team.id });
  const [row] = await db
    .insert(project)
    .values({ teamId: teamRow!.id, key: randomUUID().slice(0, 8), name: 'Integrations' })
    .returning({ id: project.id });
  return row!.id;
}

function key(fields: { enabled?: boolean | null; expiresAt?: Date | null }) {
  const now = new Date();
  return {
    id: randomUUID(),
    referenceId: randomUUID(),
    key: randomUUID(),
    createdAt: now,
    updatedAt: now,
    ...fields,
  };
}

describe('readSnapshot integrations', () => {
  // The flags are read over the whole instance, so the suites that ran before this in
  // the shared test database must not leave a webhook or a key behind.
  beforeEach(async () => {
    await db.delete(webhook);
    await db.delete(apikey);
  });

  it('reports webhooks and API keys only when one is switched on', async () => {
    const projectId = await makeProject();
    const hook = { projectId, url: 'https://example.test/hook', secret: 's' };
    await db.insert(webhook).values({ ...hook, isActive: false });
    await db
      .insert(apikey)
      .values([key({ enabled: false }), key({ expiresAt: new Date(Date.now() - DAY) })]);

    const off = (await readSnapshot()).counts;
    expect(off.hasWebhooks).toBe(false);
    expect(off.hasApiKeys).toBe(false);

    await db.insert(webhook).values(hook);
    await db.insert(apikey).values(key({ expiresAt: new Date(Date.now() + DAY) }));

    const on = (await readSnapshot()).counts;
    expect(on.hasWebhooks).toBe(true);
    expect(on.hasApiKeys).toBe(true);
  });

  it('counts a key with no expiry and no enabled value as switched on', async () => {
    await db.insert(apikey).values(key({ enabled: null }));

    expect((await readSnapshot()).counts.hasApiKeys).toBe(true);
  });
});
