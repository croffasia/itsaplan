import type { DbExecutor } from './client';
import { team, teamMember } from './schema';

// A team with `ownerId` as its owner. Run it in a transaction so neither row is written
// without the other.
export async function insertOwnedTeam(
  executor: DbExecutor,
  workspaceId: number,
  name: string,
  ownerId: string,
  slug: string | null,
) {
  const [row] = await executor.insert(team).values({ workspaceId, name, slug }).returning();
  const [membership] = await executor
    .insert(teamMember)
    .values({ teamId: row!.id, userId: ownerId, role: 'owner' })
    .returning();
  return { team: row!, membership: membership! };
}
