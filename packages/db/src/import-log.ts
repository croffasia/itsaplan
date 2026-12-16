import { createHash } from 'node:crypto';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import { db } from './client';
import { importJobLog } from './schema';

// The log of an import job, written by the worker as it runs the job and by the api
// when a person creates, pauses, resumes or cancels it. Its readers are the people
// who run the import, on the job's card.

export type ImportLogLevel = 'info' | 'warn' | 'error';

export interface ImportLogEntry {
  level: ImportLogLevel;
  message: string;
  // How many times it was written since the last append; 1 when left out.
  count?: number;
  // A fact about the job, such as data the source would not let it read: a later tick that
  // finds it again leaves its count at 1.
  once?: boolean;
}

export interface ImportLogLine {
  id: number;
  level: ImportLogLevel;
  message: string;
  count: number;
  createdAt: Date;
  lastAt: Date;
}

// A job keeps this many lines; past them a line already there still counts, and one
// more line says the rest was left out.
export const MAX_IMPORT_LOG_LINES = 1000;
export const MAX_IMPORT_LOG_MESSAGE_LENGTH = 2000;
const FULL: ImportLogEntry = {
  level: 'warn',
  message: `The log reached ${MAX_IMPORT_LOG_LINES} lines; later lines were left out.`,
};

// One line of text: the source's own text (an error, a file name) may hold line breaks.
// A replace of /\s*[\r\n]+\s*/ is not used: it takes quadratic time on a long run of spaces.
function cleanMessage(message: string): string {
  const line = message
    .split(/[\r\n]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
  return line.length > MAX_IMPORT_LOG_MESSAGE_LENGTH
    ? `${line.slice(0, MAX_IMPORT_LOG_MESSAGE_LENGTH - 1)}…`
    : line;
}

function lineKey(level: ImportLogLevel, message: string): string {
  return createHash('sha256').update(`${level}\n${message}`).digest('hex');
}

async function countExisting(jobId: number, key: string, add: number): Promise<boolean> {
  const updated = await db
    .update(importJobLog)
    .set({ count: sql`${importJobLog.count} + ${add}`, lastAt: new Date() })
    .where(and(eq(importJobLog.importJobId, jobId), eq(importJobLog.lineKey, key)))
    .returning({ id: importJobLog.id });
  return updated.length > 0;
}

async function insertLine(
  jobId: number,
  level: ImportLogLevel,
  message: string,
  times: number,
  add: number,
  capped: boolean,
): Promise<boolean> {
  const key = lineKey(level, message);
  const room = capped
    ? sql`(SELECT count(*) FROM ${importJobLog} WHERE ${importJobLog.importJobId} = ${jobId}) < ${MAX_IMPORT_LOG_LINES}`
    : sql`true`;
  const inserted = (await db.execute(sql`
    INSERT INTO ${importJobLog} (import_job_id, level, message, line_key, count)
    SELECT ${jobId}, ${level}, ${message}, ${key}, ${times}
    WHERE ${room}
    ON CONFLICT (import_job_id, line_key)
    DO UPDATE SET count = ${importJobLog.count} + ${add}, last_at = now()
    RETURNING id
  `)) as unknown as { id: number }[];
  return inserted.length > 0;
}

// Adds the entries in order. A line the job already has counts the new ones, unless it
// is written once.
export async function appendImportJobLog(jobId: number, entries: ImportLogEntry[]): Promise<void> {
  for (const entry of entries) {
    const message = cleanMessage(entry.message);
    if (!message) continue;
    const times = entry.once ? 1 : Math.max(1, Math.floor(entry.count ?? 1));
    const add = entry.once ? 0 : times;
    if (await countExisting(jobId, lineKey(entry.level, message), add)) continue;
    if (await insertLine(jobId, entry.level, message, times, add, true)) continue;
    await insertLine(jobId, FULL.level, FULL.message, 1, 1, false);
  }
}

export async function readImportJobLog(jobId: number): Promise<ImportLogLine[]> {
  const rows = await db
    .select({
      id: importJobLog.id,
      level: importJobLog.level,
      message: importJobLog.message,
      count: importJobLog.count,
      createdAt: importJobLog.createdAt,
      lastAt: importJobLog.lastAt,
    })
    .from(importJobLog)
    .where(eq(importJobLog.importJobId, jobId))
    .orderBy(asc(importJobLog.createdAt), asc(importJobLog.id));
  return rows.map((row) => ({ ...row, level: row.level as ImportLogLevel }));
}

// How many lines each level has, for the job's card before its log is opened.
export async function countImportJobLog(
  jobId: number,
): Promise<{ lines: number; warnings: number; errors: number }> {
  const rows = await db
    .select({ level: importJobLog.level, lines: count() })
    .from(importJobLog)
    .where(eq(importJobLog.importJobId, jobId))
    .groupBy(importJobLog.level);
  const of = (level: ImportLogLevel) => rows.find((row) => row.level === level)?.lines ?? 0;
  return {
    lines: rows.reduce((sum, row) => sum + row.lines, 0),
    warnings: of('warn'),
    errors: of('error'),
  };
}
