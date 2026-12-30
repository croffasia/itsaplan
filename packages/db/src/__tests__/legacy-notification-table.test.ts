import { describe, expect, it } from 'bun:test';
import { sql } from 'drizzle-orm';
import { db } from '../client';

// Migration 0119 left project_notification_setting behind, out of the schema, with every
// project's encrypted provider credentials in it.

describe('migrations', () => {
  it('drop the project notification settings that 0119 left behind', async () => {
    const [row] = await db.execute<{ name: string | null }>(
      sql`SELECT to_regclass('public.project_notification_setting')::text AS name`,
    );
    expect(row!.name).toBeNull();
  });
});
