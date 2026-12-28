import { db } from '@repo/db';
import { sql } from 'drizzle-orm';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Orders concurrent requests in a test: a transaction holds a row lock, and the test sends the
// next request only once the one before it is waiting.

// The pid of a request waiting on a lock that `blocker` holds, or that `tx` holds when it is
// null. Null once `settled` says the request answered without waiting.
export async function blockedBy(
  tx: Transaction,
  blocker: number | null,
  settled: () => boolean = () => false,
): Promise<number | null> {
  for (let n = 0; n < 200 && !settled(); n++) {
    const [row] = await tx.execute(sql`
      SELECT pid FROM pg_locks WHERE NOT granted
        AND coalesce(${blocker}::int, pg_backend_pid()) = ANY(pg_blocking_pids(pid))
    `);
    if (row) return Number(row.pid);
    await Bun.sleep(10);
  }
  return null;
}

export function send(request: () => Promise<{ status: number }>) {
  const sent = { done: false, response: request() };
  void sent.response.finally(() => {
    sent.done = true;
  });
  return sent;
}
