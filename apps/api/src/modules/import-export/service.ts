import {
  appendImportJobLog,
  countImportJobLog,
  db,
  importJob,
  importRecord,
  readImportJobLog,
  user,
  type ImportLogLevel,
} from '@repo/db';
import { desc, eq, sql } from 'drizzle-orm';
import { encryptSecret } from '@repo/crypto';
import { HttpError, iso } from '#shared/lib';
import { pinnedFetch } from '#shared/net';
import { linearJobFields, type CreateLinearImportJobInput } from './linear';
import { trelloJobFields, type CreateTrelloImportJobInput } from './trello';

// Data access and the Plane connection check for import jobs (Linear's is in
// linear.ts, Trello's in trello.ts). Creating a job only encrypts and stores the
// submitted credential and leaves the row 'pending' for the worker
// (apps/worker/src/import-worker.ts) to pick up and drive through its phases — this
// module never talks to the worker or reads the credential back. Progress is read
// from import_record, the worker's own source-id-to-local-id mapping table.

// Mirrors import_record_source_entity_type_check in packages/db/src/schema/app.ts.
export const IMPORT_ENTITY_TYPES = [
  'issue',
  'comment',
  'label',
  'state',
  'cycle',
  'attachment',
  'checklist',
  'custom_field',
  'issue_type',
  'initiative',
  'worklog',
] as const;
export type ImportEntityType = (typeof IMPORT_ENTITY_TYPES)[number];

export type ImportJobPhase = 'discover' | 'create' | 'link' | 'rewrite' | 'attachments' | 'done';
export type ImportJobStatus = 'pending' | 'running' | 'paused' | 'completed' | 'failed';
export type UnmatchedUserPolicy = 'unassigned' | 'skip';
type StateCategory = 'backlog' | 'unstarted' | 'started' | 'completed' | 'canceled';

interface EntityCount {
  discovered: number;
  created: number;
}

export interface ImportJobDto {
  id: number;
  projectId: number;
  source: string;
  sourceProject: { name: string; url: string | null } | null;
  phase: ImportJobPhase;
  status: ImportJobStatus;
  counts: Record<ImportEntityType, EntityCount>;
  log: { lines: number; warnings: number; errors: number };
  lastError: string | null;
  nextAttemptAt: string;
  createdAt: string;
  updatedAt: string;
}

type ImportJobRow = typeof importJob.$inferSelect;

async function entityCounts(jobId: number): Promise<Record<ImportEntityType, EntityCount>> {
  const rows = await db
    .select({
      entityType: importRecord.sourceEntityType,
      discovered: sql<number>`count(*)::int`,
      created: sql<number>`count(${importRecord.localId})::int`,
    })
    .from(importRecord)
    .where(eq(importRecord.importJobId, jobId))
    .groupBy(importRecord.sourceEntityType);
  const counts = Object.fromEntries(
    IMPORT_ENTITY_TYPES.map((type) => [type, { discovered: 0, created: 0 }]),
  ) as Record<ImportEntityType, EntityCount>;
  for (const row of rows) {
    counts[row.entityType as ImportEntityType] = {
      discovered: row.discovered,
      created: row.created,
    };
  }
  return counts;
}

interface JobCounts {
  counts: Record<ImportEntityType, EntityCount>;
  log: ImportJobDto['log'];
}

async function jobCounts(jobId: number): Promise<JobCounts> {
  const [counts, log] = await Promise.all([entityCounts(jobId), countImportJobLog(jobId)]);
  return { counts, log };
}

function toDto(row: ImportJobRow, { counts, log }: JobCounts): ImportJobDto {
  return {
    id: row.id,
    projectId: row.projectId,
    source: row.source,
    sourceProject: row.sourceProjectName
      ? { name: row.sourceProjectName, url: row.sourceProjectUrl }
      : null,
    phase: row.phase as ImportJobPhase,
    status: row.status as ImportJobStatus,
    counts,
    log,
    lastError: row.lastError,
    nextAttemptAt: iso(row.nextAttemptAt),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

async function getRow(id: number): Promise<ImportJobRow | null> {
  const rows = await db.select().from(importJob).where(eq(importJob.id, id));
  return rows[0] ?? null;
}

export async function getImportJobProjectId(id: number): Promise<number | null> {
  const rows = await db
    .select({ projectId: importJob.projectId })
    .from(importJob)
    .where(eq(importJob.id, id));
  return rows[0]?.projectId ?? null;
}

export async function getImportJobDto(id: number): Promise<ImportJobDto | null> {
  const row = await getRow(id);
  return row ? toDto(row, await jobCounts(id)) : null;
}

// Not paged: a project accumulates at most a handful of import jobs, never a list
// long enough to need it (see apps/api/AGENTS.md's paged-vs-whole-list rule).
export async function listImportJobs(projectId: number): Promise<ImportJobDto[]> {
  const rows = await db
    .select()
    .from(importJob)
    .where(eq(importJob.projectId, projectId))
    .orderBy(desc(importJob.createdAt));
  return Promise.all(rows.map(async (row) => toDto(row, await jobCounts(row.id))));
}

// Normalizes and validates a base URL without resolving it — the worker's own
// pinnedFetch call (apps/worker/src/plane-adapter.ts) is what enforces the SSRF
// guards against the address actually used, on every request it makes.
function normalizePlaneBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new HttpError(400, 'baseUrl must be a valid URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new HttpError(400, 'baseUrl must be a valid URL');
  }
  return url.origin;
}

export interface ImportJobChoices {
  unmatchedUserPolicy?: UnmatchedUserPolicy;
  stateOverrides?: Record<string, StateCategory>;
}

// A body without `source` is a Plane job, as before Linear existed.
export interface CreatePlaneImportJobInput {
  source?: 'plane';
  baseUrl: string;
  workspaceSlug: string;
  apiToken: string;
  planeProjectId: string;
  planeProjectKey: string;
}

export type CreateImportJobInput = ImportJobChoices &
  (CreatePlaneImportJobInput | CreateLinearImportJobInput | CreateTrelloImportJobInput);

function planeJobFields(input: CreatePlaneImportJobInput) {
  const baseUrl = normalizePlaneBaseUrl(input.baseUrl);
  const workspaceSlug = input.workspaceSlug.trim();
  const apiToken = input.apiToken.trim();
  const planeProjectId = input.planeProjectId.trim();
  const planeProjectKey = input.planeProjectKey.trim();
  if (!workspaceSlug) throw new HttpError(400, 'workspaceSlug is required');
  if (!apiToken) throw new HttpError(400, 'apiToken is required');
  if (!planeProjectId) throw new HttpError(400, 'planeProjectId is required');
  if (!planeProjectKey) throw new HttpError(400, 'planeProjectKey is required');
  return {
    source: 'plane' as const,
    credential: { baseUrl, workspaceSlug, apiKey: apiToken },
    config: { planeProjectId, planeProjectKey },
  };
}

export async function createImportJob(
  projectId: number,
  actorUserId: string,
  input: CreateImportJobInput,
): Promise<ImportJobDto> {
  switch (input.source) {
    case 'linear':
      return insertImportJob(projectId, actorUserId, linearJobFields(input), input);
    case 'trello':
      return insertImportJob(
        projectId,
        actorUserId,
        await trelloJobFields(projectId, input),
        input,
      );
    default:
      return insertImportJob(projectId, actorUserId, planeJobFields(input), input);
  }
}

// Stores the credential encrypted and leaves the job 'pending' — the worker picks it up
// on its next poll and reads `source` to pick its adapter. The plaintext token exists
// only in local variables; it is never persisted or logged. A build's own import routes
// call this for a source they add.
export async function insertImportJob(
  projectId: number,
  actorUserId: string,
  fields: { source: string; credential: object; config: object },
  choices: ImportJobChoices,
): Promise<ImportJobDto> {
  const encrypted = encryptSecret(JSON.stringify(fields.credential));
  const [row] = await db
    .insert(importJob)
    .values({
      projectId,
      createdByUserId: actorUserId,
      source: fields.source,
      config: {
        ...fields.config,
        unmatchedUserPolicy: choices.unmatchedUserPolicy ?? 'unassigned',
        ...(choices.stateOverrides && Object.keys(choices.stateOverrides).length > 0
          ? { stateOverrides: choices.stateOverrides }
          : {}),
      },
      credentialCiphertext: encrypted.ciphertext,
      credentialIv: encrypted.iv,
      credentialAuthTag: encrypted.authTag,
    })
    .returning();
  await logBy(row!.id, 'Created', actorUserId);
  return toDto(row!, await jobCounts(row!.id));
}

// Only import_job.status values the worker's claim query (status = 'pending') will
// ever pick up are eligible to pause; a job the worker has already finished cannot.
export async function pauseImportJob(id: number, actorUserId: string): Promise<ImportJobDto> {
  const row = await getRow(id);
  if (!row) throw new HttpError(404, 'Import job not found');
  if (row.status !== 'pending' && row.status !== 'running') {
    throw new HttpError(409, `Cannot pause a job that is ${row.status}`);
  }
  const [updated] = await db
    .update(importJob)
    .set({ status: 'paused', updatedAt: new Date() })
    .where(eq(importJob.id, id))
    .returning();
  await logBy(id, 'Paused', actorUserId);
  return toDto(updated!, await jobCounts(id));
}

// Resets attempts so the job gets a fresh run of retries. next_attempt_at is only
// reset to now when the job was paused with no real reason to wait (lastError null,
// or a stored deadline that already passed by itself) - pausing does not touch
// either column, so a job paused mid-retry (a rate limit, a transient error) still
// carries its real cooldown. Resuming into "now" regardless would bypass that wait
// entirely: the external rate limit it was waiting out has not actually cleared
// just because the job was paused, so the immediate retry only gets rate-limited
// again right away, with a fresh countdown that reads as if resume broke something.
export async function resumeImportJob(id: number, actorUserId: string): Promise<ImportJobDto> {
  const row = await getRow(id);
  if (!row) throw new HttpError(404, 'Import job not found');
  if (row.status !== 'paused')
    throw new HttpError(409, `Cannot resume a job that is ${row.status}`);
  const now = new Date();
  const nextAttemptAt = row.lastError != null && row.nextAttemptAt > now ? row.nextAttemptAt : now;
  const [updated] = await db
    .update(importJob)
    .set({ status: 'pending', attempts: 0, nextAttemptAt, updatedAt: now })
    .where(eq(importJob.id, id))
    .returning();
  await logBy(id, 'Resumed', actorUserId);
  return toDto(updated!, await jobCounts(id));
}

// import_job_status_check has no 'canceled' value, so a cancel lands on 'failed' —
// the terminal status the worker already treats as done, clearing the credential
// the same way completeImportJob/failImportJob do.
export async function cancelImportJob(id: number, actorUserId: string): Promise<ImportJobDto> {
  const row = await getRow(id);
  if (!row) throw new HttpError(404, 'Import job not found');
  if (row.status === 'completed' || row.status === 'failed') {
    throw new HttpError(409, `Cannot cancel a job that is already ${row.status}`);
  }
  const [updated] = await db
    .update(importJob)
    .set({
      status: 'failed',
      lastError: 'Canceled',
      credentialCiphertext: null,
      credentialIv: null,
      credentialAuthTag: null,
      updatedAt: new Date(),
    })
    .where(eq(importJob.id, id))
    .returning();
  await logBy(id, 'Canceled', actorUserId);
  return toDto(updated!, await jobCounts(id));
}

// A line of the job's log naming who acted on it, by their name when the line is written.
async function logBy(jobId: number, action: string, actorUserId: string): Promise<void> {
  const [actor] = await db.select({ name: user.name }).from(user).where(eq(user.id, actorUserId));
  await appendImportJobLog(jobId, [
    { level: 'info', message: actor ? `${action} by ${actor.name}` : action },
  ]);
}

export interface ImportJobLogLineDto {
  id: number;
  level: ImportLogLevel;
  message: string;
  count: number;
  createdAt: string;
  lastAt: string;
}

// Not paged: a job keeps at most 1,000 lines.
export async function getImportJobLog(id: number): Promise<{ lines: ImportJobLogLineDto[] }> {
  const lines = await readImportJobLog(id);
  return {
    lines: lines.map((line) => ({
      ...line,
      createdAt: iso(line.createdAt),
      lastAt: iso(line.lastAt),
    })),
  };
}

export interface PlaneProjectOption {
  id: string;
  name: string;
  identifier: string;
}

interface PlaneListEnvelope<T> {
  results: T[];
  next_cursor: string | null;
  next_page_results: boolean;
}

// Bound even a broken instance that sends a fresh cursor forever. Never offer
// a partial list as the full set of projects or state overrides.
const MAX_PLANE_LIST_PAGES = 1_000;

async function planeResults<T>(
  url: string,
  token: string,
  fetch: typeof pinnedFetch,
): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();
  let pageUrl = url;
  while (seen.size < MAX_PLANE_LIST_PAGES) {
    let response: Response;
    try {
      response = await fetch(pageUrl, {
        headers: { 'X-Api-Key': token },
        timeoutMs: 15_000,
      });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(502, 'The Plane instance could not be reached.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new HttpError(400, 'Plane rejected the API token.');
    }
    if (!response.ok) {
      throw new HttpError(502, `Plane request failed with status ${response.status}.`);
    }
    const page = (await response.json().catch(() => null)) as PlaneListEnvelope<T> | null;
    if (!Array.isArray(page?.results) || typeof page.next_page_results !== 'boolean') {
      throw new HttpError(502, 'Plane returned an invalid list page.');
    }
    rows.push(...page.results);
    if (!page.next_page_results) return rows;
    const cursor = page.next_cursor;
    if (typeof cursor !== 'string' || !cursor.trim() || seen.has(cursor)) {
      throw new HttpError(502, 'Plane returned a missing or repeated page cursor.');
    }
    seen.add(cursor);
    pageUrl = `${url}?cursor=${encodeURIComponent(cursor)}`;
  }
  throw new HttpError(502, 'Plane returned too many list pages.');
}

// Confirms a submitted token can reach the workspace before it is ever encrypted
// or stored. The create form offers every visible project as a candidate.
export async function testPlaneConnection(
  baseUrl: string,
  workspaceSlug: string,
  apiToken: string,
  fetch: typeof pinnedFetch = pinnedFetch,
): Promise<{ projects: PlaneProjectOption[] }> {
  const url = normalizePlaneBaseUrl(baseUrl);
  const slug = workspaceSlug.trim();
  const token = apiToken.trim();
  if (!slug) throw new HttpError(400, 'workspaceSlug is required');
  if (!token) throw new HttpError(400, 'apiToken is required');

  const projects = await planeResults<PlaneProjectOption>(
    `${url}/api/v1/workspaces/${slug}/projects/`,
    token,
    fetch,
  );
  return {
    projects: projects.map((p) => ({
      id: p.id,
      name: p.name,
      identifier: p.identifier,
    })),
  };
}

export interface PlaneStateOption {
  id: string;
  name: string;
  category: StateCategory;
}

// Mirrors apps/worker/src/plane-adapter.ts's STATE_CATEGORY_MAP/normalizeStateCategory:
// duplicated here rather than imported, since the api does not depend on the worker
// (see root AGENTS.md's dependency graph) - the same reasoning as testPlaneConnection
// above already re-implementing its own small Plane fetch.
const STATE_CATEGORY_MAP: Record<string, StateCategory> = {
  backlog: 'backlog',
  unstarted: 'unstarted',
  started: 'started',
  completed: 'completed',
  cancelled: 'canceled',
  triage: 'backlog',
};

// The source project's states, each with the category itsaplan would automatically
// map it to - what the mapping review step shows before a job is created, so a user
// can override one before anything is imported.
export async function testPlaneStatesPreview(
  baseUrl: string,
  workspaceSlug: string,
  apiToken: string,
  planeProjectId: string,
  fetch: typeof pinnedFetch = pinnedFetch,
): Promise<{ states: PlaneStateOption[] }> {
  const url = normalizePlaneBaseUrl(baseUrl);
  const slug = workspaceSlug.trim();
  const token = apiToken.trim();
  const projectId = planeProjectId.trim();
  if (!slug) throw new HttpError(400, 'workspaceSlug is required');
  if (!token) throw new HttpError(400, 'apiToken is required');
  if (!projectId) throw new HttpError(400, 'planeProjectId is required');

  const states = await planeResults<{ id: string; name: string; group: string }>(
    `${url}/api/v1/workspaces/${slug}/projects/${projectId}/states/`,
    token,
    fetch,
  );
  return {
    states: states.map((s) => ({
      id: s.id,
      name: s.name,
      category: STATE_CATEGORY_MAP[s.group] ?? 'backlog',
    })),
  };
}
