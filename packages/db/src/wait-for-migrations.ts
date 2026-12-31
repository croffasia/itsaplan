// Init container of the worker and bot pods in the Helm chart: exits once the database
// holds every migration of this release, a build's own included. The api pods' migrate
// init container applies them; this one only waits, so the dump stays with the api pods.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import postgres, { type Sql } from 'postgres';
import { pendingMigrations } from './backup';

type Journal = { entries: { when: number; tag: string }[] };
const readJournal = (folder: string): Journal =>
  JSON.parse(readFileSync(`${folder}/meta/_journal.json`, 'utf8'));

const coreJournal = readJournal(fileURLToPath(new URL('../drizzle', import.meta.url)));
const latest = Math.max(...coreJournal.entries.map((e) => e.when));

// The table name migrate.ts gives a build's migrations.
const BUILD_TABLE = '__build_migrations';

// A refused connection and a missing drizzle table both read as "not yet".
export async function migrationsApplied(
  sql: Sql,
  buildFolder = process.env.BUILD_MIGRATIONS_DIR,
): Promise<boolean> {
  const [applied] = await sql<{ last: string | null }[]>`
    select max(created_at)::text as last from drizzle.__drizzle_migrations
  `.catch(() => [{ last: null }]);
  if (!applied?.last || Number(applied.last) < latest) return false;
  if (!buildFolder) return true;
  const pending = await pendingMigrations(sql, readJournal(buildFolder), BUILD_TABLE).catch(
    () => null,
  );
  return pending?.length === 0;
}

if (import.meta.main) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set — cannot check migrations.');
  }

  const sql = postgres(connectionString, { max: 1 });
  const RETRY_DELAY_MS = 3000;

  while (!(await migrationsApplied(sql))) {
    console.log('⏳ Waiting for the database migrations to be applied...');
    await Bun.sleep(RETRY_DELAY_MS);
  }

  await sql.end();
  console.log('✅ Database is migrated');
}
