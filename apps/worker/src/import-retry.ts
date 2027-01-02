import { DrizzleQueryError } from 'drizzle-orm';
import { equalJitterBackoffMs } from './backoff';
import { SourceRateLimitedError } from './reader';

// import-store.ts resets job.attempts to 0 on every tick that makes progress, so
// this counts consecutive failed ticks: a long import does not fail itself out.
export const MAX_ATTEMPTS = 10;

// SettingsImportExportJobRetryBanner.tsx (apps/web) matches this exact last_error.
const RATE_LIMITED = 'rate limited';

// A job that keeps the source's numbers found one already taken in its project. A retry
// cannot free it, and a fresh number in its place would break the kept sequence.
export class SourceNumberTakenError extends Error {}

export type TickErrorOutcome =
  | { action: 'retry'; delayMs: number; lastError: string; countsAsAttempt: boolean }
  | { action: 'fail'; lastError: string; logLine: string };

export function tickErrorOutcome(error: unknown, attempts: number): TickErrorOutcome {
  if (error instanceof SourceRateLimitedError) {
    return {
      action: 'retry',
      delayMs: error.retryAfterMs,
      lastError: RATE_LIMITED,
      countsAsAttempt: false,
    };
  }
  const message = errorText(error);
  if (error instanceof SourceNumberTakenError)
    return { action: 'fail', lastError: message, logLine: `Stopped: ${message}` };
  if (attempts >= MAX_ATTEMPTS) {
    const logLine = `Stopped after ${MAX_ATTEMPTS} failed tries in a row: ${message}`;
    return { action: 'fail', lastError: message, logLine };
  }
  return {
    action: 'retry',
    delayMs: equalJitterBackoffMs(attempts),
    lastError: message,
    countsAsAttempt: true,
  };
}

// A failed query's text holds its SQL and parameters, which may carry the source's data
// (an email) into last_error and the job's log: Postgres's own message says enough.
function errorText(error: unknown): string {
  if (error instanceof DrizzleQueryError) {
    const cause = error.cause instanceof Error ? error.cause.message : 'unknown error';
    return `A database query failed: ${cause}`;
  }
  return error instanceof Error ? error.message : String(error);
}
