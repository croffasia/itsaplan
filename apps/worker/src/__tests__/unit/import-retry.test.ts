import { describe, it, expect } from 'bun:test';
import { DrizzleQueryError } from 'drizzle-orm';
import { tickErrorOutcome, MAX_ATTEMPTS, SourceNumberTakenError } from '../../import-retry';
import { SourceRateLimitedError } from '../../reader';

describe('tickErrorOutcome', () => {
  it('waits out a rate limit with the exact last_error the Settings page matches', () => {
    expect(tickErrorOutcome(new SourceRateLimitedError(45_000), 1)).toEqual({
      action: 'retry',
      delayMs: 45_000,
      lastError: 'rate limited',
      countsAsAttempt: false,
    });
  });

  it('never fails a job for a rate limit, however many attempts ran', () => {
    expect(tickErrorOutcome(new SourceRateLimitedError(1000), MAX_ATTEMPTS + 5).action).toBe(
      'retry',
    );
  });

  it('retries any other error with backoff and its message', () => {
    const outcome = tickErrorOutcome(new Error('Plane request failed: HTTP 502'), 1);
    expect(outcome).toMatchObject({
      action: 'retry',
      lastError: 'Plane request failed: HTTP 502',
      countsAsAttempt: true,
    });
    const delayMs = (outcome as { delayMs: number }).delayMs;
    expect(delayMs).toBeGreaterThanOrEqual(30_000);
    expect(delayMs).toBeLessThanOrEqual(60_000);
  });

  it('fails the job once the consecutive attempts reach the limit', () => {
    expect(tickErrorOutcome(new Error('still broken'), MAX_ATTEMPTS)).toEqual({
      action: 'fail',
      lastError: 'still broken',
      logLine: 'Stopped after 10 failed tries in a row: still broken',
    });
  });

  it("keeps a failed query's SQL and values out, with Postgres's message", () => {
    const error = new DrizzleQueryError(
      'insert into "user" ("email") values ($1)',
      ['ada@example.test'],
      new Error('duplicate key value violates unique constraint "user_email_key"'),
    );
    expect(tickErrorOutcome(error, 1)).toMatchObject({
      lastError:
        'A database query failed: duplicate key value violates unique constraint "user_email_key"',
    });
  });

  it('fails the job at once when a kept source number is already taken, and counts no tries', () => {
    expect(tickErrorOutcome(new SourceNumberTakenError('number 7 is taken'), 1)).toEqual({
      action: 'fail',
      lastError: 'number 7 is taken',
      logLine: 'Stopped: number 7 is taken',
    });
  });

  it('records a thrown non-Error as its string form', () => {
    expect(tickErrorOutcome('boom', MAX_ATTEMPTS)).toMatchObject({
      action: 'fail',
      lastError: 'boom',
    });
  });
});
