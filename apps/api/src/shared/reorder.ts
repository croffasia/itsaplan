import { sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { t } from 'elysia';

// The ids a reorder sends, in their new order. The bound caps the list one request makes
// the database read.
export const orderedIdsField = t.Array(t.Integer(), { minItems: 1, maxItems: 1000 });

// One UPDATE places every listed row: `position` goes in `set`, `listed` in `where`. A row
// takes the index of its id's first place in the list, so a repeated id moves it once, and
// an id no row in scope holds matches nothing.
export function listedOrder(id: AnyColumn, orderedIds: number[]): { position: SQL; listed: SQL } {
  const ids = sql`${sql.param(orderedIds)}::int[]`;
  return { position: sql`array_position(${ids}, ${id}) - 1`, listed: sql`${id} = ANY(${ids})` };
}
