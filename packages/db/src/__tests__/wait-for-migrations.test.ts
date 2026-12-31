import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { migrationsApplied } from '../wait-for-migrations';

// Runs against the migrated test database, which holds no build migrations.
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const buildFolder = mkdtempSync(join(tmpdir(), 'build-migrations-'));
afterAll(async () => {
  await sql.end();
  rmSync(buildFolder, { recursive: true, force: true });
});

it('waits for the migrations of a build as well as the core ones', async () => {
  mkdirSync(join(buildFolder, 'meta'));
  writeFileSync(
    join(buildFolder, 'meta', '_journal.json'),
    JSON.stringify({ entries: [{ when: 1, tag: '0000_build' }] }),
  );

  expect(await migrationsApplied(sql, '')).toBe(true);
  expect(await migrationsApplied(sql, buildFolder)).toBe(false);

  const conn = await sql.reserve();
  try {
    await conn`begin`;
    await conn`create table drizzle.__build_migrations (id serial primary key, hash text not null, created_at bigint)`;
    await conn`insert into drizzle.__build_migrations (hash, created_at) values ('0000_build', 1)`;
    expect(await migrationsApplied(conn, buildFolder)).toBe(true);
  } finally {
    await conn`rollback`;
    conn.release();
  }
});
