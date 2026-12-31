import { and, eq, ne, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { DbExecutor } from './client';
import { team, teamMember, userPreference } from './schema';

// Whether the database can count days in a time zone. Its zone names and those of the
// runtime can differ, and one it does not know fails every query that reads the row.
export const databaseKnowsTimezone = (name: SQLWrapper | string): SQL<boolean> =>
  sql<boolean>`exists (select 1 from pg_timezone_names z where z.name = ${name})`;

// The time zone of an account, or null while it has none: 'UTC' is what an account holds
// until the web app saves the zone of its browser.
async function accountTimezone(executor: DbExecutor, userId: string): Promise<string | null> {
  const [account] = await executor
    .select({ timezone: userPreference.timezone })
    .from(userPreference)
    .where(
      and(
        eq(userPreference.userId, userId),
        ne(userPreference.timezone, 'UTC'),
        databaseKnowsTimezone(userPreference.timezone),
      ),
    );
  return account?.timezone ?? null;
}

// A team with `ownerId` as its owner, in the time zone of their account, or in `noZone` while
// the account has none. Run it in a transaction so neither row is written without the other.
export async function insertOwnedTeam(
  executor: DbExecutor,
  workspaceId: number,
  name: string,
  ownerId: string,
  slug: string | null,
  noZone: string | null = null,
) {
  const timezone = (await accountTimezone(executor, ownerId)) ?? noZone;
  const [row] = await executor
    .insert(team)
    .values({ workspaceId, name, slug, timezone })
    .returning();
  const [membership] = await executor
    .insert(teamMember)
    .values({ teamId: row!.id, userId: ownerId, role: 'owner' })
    .returning();
  return { team: row!, membership: membership! };
}
