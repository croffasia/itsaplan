import { describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../client';
import { normalizePermissions, WORK_ITEM_SECTIONS } from '../permissions';
import { teamRole } from '../schema';

// Migration 0265, which takes from a role what it cannot use without reading work items.

async function migrated(permissions: unknown) {
  const [role] = await db
    .insert(teamRole)
    .values({ name: `Role ${randomUUID()}`, permissions })
    .returning({ id: teamRole.id });
  const file = new URL('../../drizzle/0265_work_item_sections.sql', import.meta.url);
  await db.execute(sql.raw(await Bun.file(file).text()));
  const [row] = await db.select().from(teamRole).where(eq(teamRole.id, role!.id));
  await db.delete(teamRole).where(eq(teamRole.id, role!.id));
  return normalizePermissions(row!.permissions);
}

const all = { read: true, create: true, edit: true, delete: true };
const none = { read: false, create: false, edit: false, delete: false };

describe('migration 0265', () => {
  it('takes the sections of work items from a role that does not read them', async () => {
    const role = await migrated({
      views: all,
      cycles: all,
      team_cycles: all,
      dashboards: all,
      initiatives: all,
      documents: all,
    });
    for (const section of WORK_ITEM_SECTIONS) expect(role[section]).toEqual(none);
    expect(role.initiatives).toEqual(all);
    expect(role.work_items).toEqual(none);
    expect(role.documents).toEqual(all);
  });

  it('takes changing work items from a role that does not read them, and leaves creating', async () => {
    const role = await migrated({ work_items: { ...all, read: 'true' } });
    expect(role.work_items).toEqual({ ...none, create: true });
  });

  it('leaves a role that reads work items as it is', async () => {
    const role = await migrated({ work_items: { read: true }, views: all, cycles: all });
    expect(role.work_items).toEqual({ ...none, read: true });
    expect(role.views).toEqual(all);
    expect(role.cycles).toEqual(all);
  });
});
