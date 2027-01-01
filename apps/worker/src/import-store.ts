import {
  db,
  project,
  projectColumn,
  label,
  labelGroup,
  cycle,
  issue,
  issueKeyAlias,
  issueType,
  issueWorklog,
  initiative,
  initiativeLabel,
  initiativeAttachment,
  issueLabel,
  issueStatus,
  issueCycle,
  issueActivity,
  issueLink,
  issueAttachment,
  issueWatcher,
  userPreference,
  issueChecklist,
  issueChecklistItem,
  customField,
  customFieldOption,
  issueFieldValue,
  issueFieldOption,
  user,
  projectMember,
  importJob,
  importRecord,
  getStorageSettings,
  mimeAllowed,
  MB,
  projectStoredBytes,
  initiativeStoredBytes,
  lockAttachmentStorage,
  lockWorkspaceStorage,
  lockIssueTree,
  parentLinkProblem,
  team,
} from '@repo/db';
import {
  and,
  eq,
  gt,
  inArray,
  isNull,
  isNotNull,
  or,
  sql,
  type Column,
  type SQL,
} from 'drizzle-orm';
import { decryptSecret, type EncryptedSecret } from '@repo/crypto';
import {
  putObject,
  deleteObject,
  safeAttachmentFilename,
  attachmentObjectKey,
  workspaceAttachmentObjectKey,
} from '@repo/storage';
import type {
  CanonicalState,
  CanonicalLabel,
  CanonicalCycle,
  CanonicalCustomField,
  CanonicalChecklist,
  CanonicalIssueType,
  CanonicalInitiative,
  CanonicalWorklog,
} from './canonical';
import { AttachmentRejectedError } from './attachment-download';
import { fitDates } from './cycle-overlap';
import { SourceNumberTakenError } from './import-retry';
import { statusStretches, type ImportedStatusChange } from './status-history';
import type { SourceProject } from './reader';

export { AttachmentRejectedError };

// All @repo/db access for a source import: claiming due import_job rows (the
// same FOR UPDATE SKIP LOCKED + lease pattern as store.ts uses for
// webhook_delivery), reading/writing a job's progress, the import_record
// upsert primitive, and creating the local rows an import produces. The
// credential decrypt lives here rather than packages/db/src/domains/: that
// directory is for config more than one process reads, and only the worker
// ever decrypts an import job's stored credential — the api only sees the raw
// token once, at creation, before it is encrypted.

const LEASE_SECONDS = 120;

export interface ClaimedImportJob {
  id: number;
  projectId: number;
  source: string;
  phase: string;
  status: string;
  config: Record<string, unknown>;
  cursor: Record<string, unknown>;
  attempts: number;
  credentialCiphertext: string | null;
  credentialIv: string | null;
  credentialAuthTag: string | null;
  // The account time zone of the person who started the import.
  timezone: string;
}

// Claims up to `limit` due import jobs (default 1: import-worker.ts processes
// one job per tick). Claiming pushes next_attempt_at forward by the lease and
// bumps attempts, so a job whose worker crashes mid-tick becomes claimable
// again once the lease expires — status stays 'pending' throughout, the same
// as webhook_delivery, so the lease alone drives crash recovery.
//
// last_error is cleared here too, the moment a claim starts a new attempt —
// not only on success. The Settings UI reads a non-null last_error as "waiting
// out a retry" (see SettingsImportExportJobRow.tsx), computing the countdown
// from next_attempt_at; without this, a poll landing while the new attempt is
// still in flight would show the old error next to the lease's own deadline
// (up to LEASE_SECONDS out) as if it were the retry countdown, even though the
// job is actively working, not waiting.
// Only a job of one of `sources`: a worker of another build, which reads other sources, may
// share the database, and a job waits for a worker that reads it.
export async function claimDueImportJobs(
  sources: readonly string[],
  limit = 1,
): Promise<ClaimedImportJob[]> {
  if (sources.length === 0) return [];
  const rows = await db.execute(sql`
    UPDATE import_job j
    SET attempts = j.attempts + 1,
        next_attempt_at = now() + make_interval(secs => ${LEASE_SECONDS}),
        last_error = NULL
    WHERE j.id IN (
      SELECT id FROM import_job
      WHERE status = 'pending' AND next_attempt_at <= now()
        AND source IN (${sql.join(
          sources.map((source) => sql`${source}`),
          sql`, `,
        )})
      ORDER BY next_attempt_at
      FOR UPDATE SKIP LOCKED
      LIMIT ${limit}
    )
    RETURNING
      j.id,
      j.project_id AS "projectId",
      j.source,
      j.phase,
      j.status,
      j.config,
      j.cursor,
      j.attempts,
      j.credential_ciphertext AS "credentialCiphertext",
      j.credential_iv AS "credentialIv",
      j.credential_auth_tag AS "credentialAuthTag",
      COALESCE(
        (SELECT timezone FROM user_preference WHERE user_id = j.created_by_user_id), 'UTC'
      ) AS timezone
  `);
  return rows as unknown as ClaimedImportJob[];
}

// Keeps the claim while its tick runs, so a second worker does not run the same step.
// The match on attempts and lastError leaves the job alone once the tick has written
// its result. Returns what stops the renewal.
export function holdImportJobLease(
  job: Pick<ClaimedImportJob, 'id' | 'attempts'>,
  everyMs = (LEASE_SECONDS * 1000) / 3,
): () => void {
  const renew = async () => {
    await db
      .update(importJob)
      .set({ nextAttemptAt: sql`now() + make_interval(secs => ${LEASE_SECONDS})` })
      .where(
        and(
          eq(importJob.id, job.id),
          eq(importJob.status, 'pending'),
          eq(importJob.attempts, job.attempts),
          isNull(importJob.lastError),
        ),
      );
  };
  // A renewal that fails is tried again at the next interval.
  const timer = setInterval(() => void renew().catch(() => {}), everyMs);
  return () => clearInterval(timer);
}

export function decryptImportCredential(job: ClaimedImportJob): unknown {
  if (!job.credentialCiphertext || !job.credentialIv || !job.credentialAuthTag) {
    throw new Error(`import job ${job.id} has no stored credential`);
  }
  const encrypted: EncryptedSecret = {
    ciphertext: job.credentialCiphertext,
    iv: job.credentialIv,
    authTag: job.credentialAuthTag,
  };
  return JSON.parse(decryptSecret(encrypted));
}

// A successful tick clears the claim lease (nextAttemptAt) and lastError, and
// resets attempts, so the next tick can claim the job right away instead of
// waiting out the lease claimDueImportJobs set, and a resolved rate limit or
// transient failure doesn't linger as if it were still happening. `attempts`
// counts consecutive claims with no successful tick in between, not ticks
// claimed overall, so a transient error only fails the job after MAX_ATTEMPTS
// in a row.
export async function saveImportJobCursor(
  job: ClaimedImportJob,
  cursor: object,
  phase = job.phase,
  executor: ImportDbExecutor = db,
): Promise<boolean> {
  // An expired worker can finish after the next worker advanced this job.
  const [saved] = await executor
    .update(importJob)
    .set({
      phase,
      cursor,
      attempts: 0,
      nextAttemptAt: sql`now()`,
      lastError: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(importJob.id, job.id),
        inArray(importJob.status, ['pending', 'paused']),
        eq(importJob.phase, job.phase),
        eq(importJob.cursor, job.cursor),
      ),
    )
    .returning({ id: importJob.id });
  return !!saved;
}

const SOURCE_PROJECT_NAME_MAX = 200;

// The web renders a stored address as a link, so only an http(s) one is kept.
function httpUrl(value: string | null): string | null {
  const url = URL.canParse(value ?? '') ? new URL(value!) : null;
  return url && ['http:', 'https:'].includes(url.protocol) ? url.href : null;
}

export async function saveImportJobSourceProject(
  jobId: number,
  project: SourceProject,
): Promise<void> {
  await db
    .update(importJob)
    .set({
      sourceProjectName: project.name.trim().slice(0, SOURCE_PROJECT_NAME_MAX) || null,
      sourceProjectUrl: httpUrl(project.url),
    })
    .where(eq(importJob.id, jobId));
}

// Decides once whether the job keeps the source's issue numbers, and stores the answer
// in its config, so a resumed job or an issue created by hand later cannot change it.
// Yes only when the source asks for it and the project holds no number yet: no issue,
// archived ones included, and no number kept for an issue moved out (issue_key_alias).
// The project row lock waits out an interactive create that is not committed yet.
export async function decideKeepSourceNumbers(
  jobId: number,
  projectId: number,
  wanted: boolean,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: project.id })
      .from(project)
      .where(eq(project.id, projectId))
      .for('update');
    const [job] = await tx
      .select({ keep: sql<boolean | null>`(${importJob.config} ->> 'keepSourceNumbers')::boolean` })
      .from(importJob)
      .where(eq(importJob.id, jobId));
    if (job?.keep != null) return job.keep;
    const issues = await tx
      .select({ id: issue.id })
      .from(issue)
      .where(eq(issue.projectId, projectId))
      .limit(1);
    const aliases = await tx
      .select({ id: issueKeyAlias.issueId })
      .from(issueKeyAlias)
      .where(eq(issueKeyAlias.projectId, projectId))
      .limit(1);
    const keep = wanted && issues.length === 0 && aliases.length === 0;
    await tx
      .update(importJob)
      .set({
        config: sql`${importJob.config} || jsonb_build_object('keepSourceNumbers', ${keep}::boolean)`,
      })
      .where(eq(importJob.id, jobId));
    return keep;
  });
}

// Moves the project's counter past the highest source number Discover has seen, so an
// issue created by hand during the import takes a number the import does not need.
export async function reserveSourceNumbers(projectId: number, highest: number): Promise<void> {
  await db
    .update(project)
    .set({ nextSequence: sql`GREATEST(${project.nextSequence}, ${highest + 1})` })
    .where(eq(project.id, projectId));
}

// Terminal states clear the credential columns: nothing needs to read them
// again once the job can no longer make progress. Only pending jobs can finish:
// an in-flight tick may save progress or a retry deadline during a pause, but
// must leave the job resumable. No tick can overwrite a terminal outcome.
export async function completeImportJob(jobId: number): Promise<boolean> {
  const [updated] = await db
    .update(importJob)
    .set({
      status: 'completed',
      phase: 'done',
      lastError: null,
      updatedAt: new Date(),
      credentialCiphertext: null,
      credentialIv: null,
      credentialAuthTag: null,
    })
    .where(and(eq(importJob.id, jobId), eq(importJob.status, 'pending')))
    .returning({ id: importJob.id });
  return !!updated;
}

// Resume resets attempts. A failure from the previous retry budget must not
// stop the resumed job even though its status is already pending again.
export async function failImportJob(
  job: Pick<ClaimedImportJob, 'id' | 'attempts'>,
  error: string,
): Promise<boolean> {
  const [updated] = await db
    .update(importJob)
    .set({
      status: 'failed',
      lastError: error.slice(0, 500),
      updatedAt: new Date(),
      credentialCiphertext: null,
      credentialIv: null,
      credentialAuthTag: null,
    })
    .where(
      and(
        eq(importJob.id, job.id),
        eq(importJob.status, 'pending'),
        eq(importJob.attempts, job.attempts),
      ),
    )
    .returning({ id: importJob.id });
  return !!updated;
}

// A transient failure (rate limited, a network error, an unreachable
// instance): reschedule rather than fail the job outright. A tick that does not
// count as an attempt (a rate limit) gives back the bump its claim made.
export async function retryImportJobLater(
  jobId: number,
  delayMs: number,
  error: string,
  countsAsAttempt: boolean,
): Promise<boolean> {
  const delaySeconds = Math.max(1, Math.ceil(delayMs / 1000));
  const [updated] = await db
    .update(importJob)
    .set({
      ...(countsAsAttempt ? {} : { attempts: sql`greatest(${importJob.attempts} - 1, 0)` }),
      nextAttemptAt: sql`now() + make_interval(secs => ${delaySeconds})`,
      lastError: error.slice(0, 500),
      updatedAt: new Date(),
    })
    .where(and(eq(importJob.id, jobId), inArray(importJob.status, ['pending', 'paused'])))
    .returning({ id: importJob.id });
  return !!updated;
}

export type ImportEntityType =
  | 'issue'
  | 'comment'
  | 'label'
  | 'state'
  | 'cycle'
  | 'attachment'
  | 'checklist'
  | 'custom_field'
  | 'issue_type'
  | 'initiative'
  | 'worklog'
  | 'initiative_attachment';

// Bulk id-only snapshot write for the Discover phase: rows start with no local
// mapping. Idempotent — a source id already recorded (from an earlier attempt
// at this same phase) is left alone.
export async function insertDiscoveredIds(
  jobId: number,
  entityType: ImportEntityType,
  sourceIds: string[],
): Promise<void> {
  if (sourceIds.length === 0) return;
  await db
    .insert(importRecord)
    .values(
      sourceIds.map((sourceId) => ({ importJobId: jobId, sourceEntityType: entityType, sourceId })),
    )
    .onConflictDoNothing();
}

// Runs against either the plain db or a transaction, so the local-row insert
// and the import_record upsert below can share one transaction and commit
// atomically — see createLocalStateAndRecord/createLocalCycleAndRecord/
// createLocalIssueAndRecord.
type ImportDbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

// The idempotent-upsert primitive keyed on the unique index
// (import_job_id, source_entity_type, source_id): inserts a fresh mapping, or
// overwrites the local mapping of one that already exists (Discover wrote it
// with no local id, Create is now filling it in).
async function upsertImportRecordWith(
  executor: ImportDbExecutor,
  jobId: number,
  entityType: ImportEntityType,
  sourceId: string,
  localEntityType: ImportEntityType | null,
  localId: number | null,
  sourceDisplayId: string | null = null,
): Promise<void> {
  await executor
    .insert(importRecord)
    .values({
      importJobId: jobId,
      sourceEntityType: entityType,
      sourceId,
      sourceDisplayId,
      localEntityType,
      localId,
    })
    .onConflictDoUpdate({
      target: [importRecord.importJobId, importRecord.sourceEntityType, importRecord.sourceId],
      set: { localEntityType, localId, sourceDisplayId },
    });
}

// True for a local row this job has not mapped yet. A row the same job already
// mapped belongs to another source record, so it is never that record's duplicate:
// two source issues may share a title, two comments a body and a timestamp. A row an
// earlier job mapped stays reusable, which is what makes a re-run not duplicate.
function notMappedByJob(
  jobId: number,
  entityType: ImportEntityType,
  localId: Column,
  localEntityType: string = entityType,
) {
  return sql`NOT EXISTS (
    SELECT 1 FROM ${importRecord}
    WHERE ${importRecord.importJobId} = ${jobId}
      AND ${importRecord.sourceEntityType} = ${entityType}
      AND ${importRecord.localEntityType} = ${localEntityType}
      AND ${importRecord.localId} = ${localId}
  )`;
}

export async function upsertImportRecord(
  jobId: number,
  entityType: ImportEntityType,
  sourceId: string,
  localEntityType: ImportEntityType | null,
  localId: number | null,
): Promise<void> {
  await upsertImportRecordWith(db, jobId, entityType, sourceId, localEntityType, localId);
}

export async function findImportRecord(
  jobId: number,
  entityType: ImportEntityType,
  sourceId: string,
): Promise<{ localId: number | null } | null> {
  const rows = await db
    .select({ localId: importRecord.localId })
    .from(importRecord)
    .where(
      and(
        eq(importRecord.importJobId, jobId),
        eq(importRecord.sourceEntityType, entityType),
        eq(importRecord.sourceId, sourceId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

// A moved issue keeps an alias in the import project. Its new number can belong
// to a different issue there.
export async function importedIssueReference(job: ClaimedImportJob, sourceDisplayId: string) {
  const [row] = await db
    .select({
      id: issue.id,
      key: project.key,
      number: sql<number | null>`case when ${issue.projectId} = ${project.id}
        then ${issue.sequenceNumber} else ${issueKeyAlias.sequenceNumber} end`,
    })
    .from(importRecord)
    .innerJoin(issue, eq(issue.id, importRecord.localId))
    .innerJoin(project, eq(project.id, job.projectId))
    .leftJoin(
      issueKeyAlias,
      and(eq(issueKeyAlias.issueId, issue.id), eq(issueKeyAlias.projectId, project.id)),
    )
    .where(
      and(
        eq(importRecord.importJobId, job.id),
        eq(importRecord.sourceEntityType, 'issue'),
        eq(importRecord.sourceDisplayId, sourceDisplayId),
      ),
    )
    .orderBy(issueKeyAlias.sequenceNumber)
    .limit(1);
  return row;
}

export interface ImportRecordRow {
  id: number;
  sourceId: string;
}

// How many of each kind the job found in the source and created here.
export async function importRecordCounts(
  jobId: number,
): Promise<{ entityType: ImportEntityType; discovered: number; created: number }[]> {
  const rows = await db
    .select({
      entityType: importRecord.sourceEntityType,
      discovered: sql<number>`count(*)::int`,
      created: sql<number>`count(${importRecord.localId})::int`,
    })
    .from(importRecord)
    .where(eq(importRecord.importJobId, jobId))
    .groupBy(importRecord.sourceEntityType);
  return rows.map((row) => ({ ...row, entityType: row.entityType as ImportEntityType }));
}

export async function listImportRecords(
  jobId: number,
  entityType: ImportEntityType,
  afterId: number,
  limit: number,
): Promise<ImportRecordRow[]> {
  return db
    .select({ id: importRecord.id, sourceId: importRecord.sourceId })
    .from(importRecord)
    .where(
      and(
        eq(importRecord.importJobId, jobId),
        eq(importRecord.sourceEntityType, entityType),
        gt(importRecord.id, afterId),
      ),
    )
    .orderBy(importRecord.id)
    .limit(limit);
}

// The next chunk of this job's snapshot that has not been materialized yet,
// keyset-paginated on import_record's own id — itsaplan's own position in the
// snapshot list, not the source's pagination cursor (see the notes file). A
// retried tick naturally skips rows a crashed earlier attempt already created,
// since those no longer match "local id still null".
export async function listUncreatedImportRecords(
  jobId: number,
  entityType: ImportEntityType,
  afterId: number,
  limit: number,
): Promise<ImportRecordRow[]> {
  return db
    .select({ id: importRecord.id, sourceId: importRecord.sourceId })
    .from(importRecord)
    .where(
      and(
        eq(importRecord.importJobId, jobId),
        eq(importRecord.sourceEntityType, entityType),
        gt(importRecord.id, afterId),
        isNull(importRecord.localId),
      ),
    )
    .orderBy(importRecord.id)
    .limit(limit);
}

export interface CreatedImportRecordRow extends ImportRecordRow {
  // Guaranteed set by the isNotNull(localId) filter below; the column itself
  // is nullable so the query builder can't narrow it on its own.
  localId: number;
}

// The next chunk of this job's already-created issues, for the Link phase to
// fetch relations for.
export async function listCreatedImportRecords(
  jobId: number,
  entityType: ImportEntityType,
  afterId: number,
  limit: number,
): Promise<CreatedImportRecordRow[]> {
  const rows = await db
    .select({ id: importRecord.id, sourceId: importRecord.sourceId, localId: importRecord.localId })
    .from(importRecord)
    .where(
      and(
        eq(importRecord.importJobId, jobId),
        eq(importRecord.sourceEntityType, entityType),
        gt(importRecord.id, afterId),
        isNotNull(importRecord.localId),
      ),
    )
    .orderBy(importRecord.id)
    .limit(limit);
  return rows as CreatedImportRecordRow[];
}

// State mappings can point at columns deleted between import ticks.
export async function importStateColumns(job: ClaimedImportJob, sourceIds: string[]) {
  const rows = await db
    .select({ sourceId: importRecord.sourceId, columnId: projectColumn.id })
    .from(importRecord)
    .innerJoin(projectColumn, eq(projectColumn.id, importRecord.localId))
    .where(
      and(
        eq(importRecord.importJobId, job.id),
        eq(importRecord.sourceEntityType, 'state'),
        eq(projectColumn.projectId, job.projectId),
        inArray(importRecord.sourceId, [...new Set(sourceIds)]),
      ),
    );
  return new Map(rows.map((row) => [row.sourceId, row.columnId]));
}

export async function firstProjectColumnId(projectId: number): Promise<number | null> {
  const rows = await db
    .select({ id: projectColumn.id })
    .from(projectColumn)
    .where(eq(projectColumn.projectId, projectId))
    .orderBy(projectColumn.position)
    .limit(1);
  return rows[0]?.id ?? null;
}

// One piece of an issue's text: its description, a comment, or the value of a markdown
// custom field. `id` is the row it is kept in.
export interface IssueText {
  kind: 'description' | 'comment' | 'field';
  id: number;
  text: string;
}

// What the Rewrite and Attachments phases scan, each already local (no more source
// requests needed for them).
export async function getIssueTexts(jobId: number, issueId: number): Promise<IssueText[]> {
  const [issueRow] = await db
    .select({ description: issue.description })
    .from(issue)
    .where(eq(issue.id, issueId));
  const comments = await db
    .select({ id: issueActivity.id, body: issueActivity.body })
    .from(issueActivity)
    .innerJoin(
      importRecord,
      and(
        eq(importRecord.importJobId, jobId),
        eq(importRecord.localEntityType, 'comment'),
        eq(importRecord.localId, issueActivity.id),
      ),
    )
    .where(and(eq(issueActivity.issueId, issueId), eq(issueActivity.kind, 'comment')));
  const fields = await db
    .select({ id: issueFieldValue.id, text: issueFieldValue.valueText })
    .from(issueFieldValue)
    .innerJoin(customField, eq(customField.id, issueFieldValue.fieldId))
    .where(and(eq(issueFieldValue.issueId, issueId), eq(customField.fieldType, 'markdown')));
  return [
    { kind: 'description', id: issueId, text: issueRow?.description ?? '' },
    ...comments.map((c) => ({ kind: 'comment' as const, id: c.id, text: c.body ?? '' })),
    ...fields.map((f) => ({ kind: 'field' as const, id: f.id, text: f.text ?? '' })),
  ];
}

export interface ImportText {
  kind: IssueText['kind'] | 'initiative';
  id: number;
  previous: string;
  text: string;
}

export async function updateImportText(
  piece: ImportText,
  executor: ImportDbExecutor = db,
): Promise<void> {
  const { id, text, previous } = piece;
  let updated: { id: number }[];
  if (piece.kind === 'initiative') {
    updated = await executor
      .update(initiative)
      .set({ description: text })
      .where(and(eq(initiative.id, id), eq(initiative.description, previous)))
      .returning({ id: initiative.id });
  } else if (piece.kind === 'description') {
    updated = await executor
      .update(issue)
      .set({ description: text })
      .where(and(eq(issue.id, id), eq(issue.description, previous)))
      .returning({ id: issue.id });
  } else if (piece.kind === 'comment') {
    updated = await executor
      .update(issueActivity)
      .set({ body: text })
      .where(and(eq(issueActivity.id, id), eq(issueActivity.body, previous)))
      .returning({ id: issueActivity.id });
  } else {
    updated = await executor
      .update(issueFieldValue)
      .set({ valueText: text })
      .where(and(eq(issueFieldValue.id, id), eq(issueFieldValue.valueText, previous)))
      .returning({ id: issueFieldValue.id });
  }
  if (!updated.length) throw new Error('Text changed during import');
}

// With the same project key on both sides, a retry could renumber a reference twice.
export async function saveImportRewrites(
  job: ClaimedImportJob,
  cursor: object,
  edits: ImportText[],
) {
  if (!edits.length) {
    await saveImportJobCursor(job, cursor);
    return;
  }
  await db.transaction(async (tx) => {
    if (!(await saveImportJobCursor(job, cursor, job.phase, tx))) return;
    for (const edit of edits) await updateImportText(edit, tx);
  });
}

export async function getInitiativeDescription(initiativeId: number): Promise<string> {
  const [row] = await db
    .select({ description: initiative.description })
    .from(initiative)
    .where(eq(initiative.id, initiativeId));
  return row?.description ?? '';
}

// project_column has no unique constraint to upsert against like label does,
// so an exact name match within the project is looked up first and reused —
// otherwise every project's own default columns (every new project starts
// with a "Backlog") collide with Plane's own states of the same name and
// duplicate them. A match reuses the existing column's stateType rather than
// overwriting it with Plane's category: unlike a label's color, a column's
// category can move issues between board sections, so an import should not
// silently change how an existing, possibly hand-configured column behaves.
// The lookup and the insert-or-reuse share one transaction for the same
// crash-safety reason as before — a project_column still has nothing to fall
// back on for a retry once created.
export async function createLocalStateAndRecord(
  jobId: number,
  sourceId: string,
  projectId: number,
  state: CanonicalState,
): Promise<number> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: projectColumn.id })
      .from(projectColumn)
      .where(and(eq(projectColumn.projectId, projectId), eq(projectColumn.name, state.name)));
    if (existing) {
      await upsertImportRecordWith(tx, jobId, 'state', sourceId, 'state', existing.id);
      return existing.id;
    }
    const [posRow] = await tx
      .select({ pos: sql<number>`COALESCE(MAX(${projectColumn.position}), 0) + 1` })
      .from(projectColumn)
      .where(eq(projectColumn.projectId, projectId));
    const [row] = await tx
      .insert(projectColumn)
      .values({
        projectId,
        name: state.name,
        stateType: state.category,
        position: Number(posRow!.pos),
      })
      .returning({ id: projectColumn.id });
    await upsertImportRecordWith(tx, jobId, 'state', sourceId, 'state', row!.id);
    return row!.id;
  });
}

// A label of the same name already existing (created by hand before the
// import ran) is reused rather than duplicated, matching label's own
// unique(project_id, name). A new label joins its group, made by name when the
// project lacks it; a reused one stays in the group it is in.
export async function createLocalLabel(
  projectId: number,
  canonicalLabel: CanonicalLabel,
): Promise<number> {
  const color = canonicalLabel.color ?? '#6b7280';
  const groupId = canonicalLabel.group ? await labelGroupId(projectId, canonicalLabel.group) : null;
  const [row] = await db
    .insert(label)
    .values({ projectId, name: canonicalLabel.name, color, groupId })
    .onConflictDoUpdate({ target: [label.projectId, label.name], set: { color } })
    .returning({ id: label.id });
  return row!.id;
}

async function labelGroupId(projectId: number, name: string): Promise<number> {
  await db.insert(labelGroup).values({ projectId, name }).onConflictDoNothing();
  const [row] = await db
    .select({ id: labelGroup.id })
    .from(labelGroup)
    .where(and(eq(labelGroup.projectId, projectId), eq(labelGroup.name, name)));
  return row!.id;
}

// An issue type of the same name is reused, matching issue_type's own
// unique(project_id, name).
export async function createLocalIssueTypeAndRecord(
  jobId: number,
  sourceId: string,
  projectId: number,
  type: CanonicalIssueType,
): Promise<number> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: issueType.id })
      .from(issueType)
      .where(and(eq(issueType.projectId, projectId), eq(issueType.name, type.name)));
    let typeId = existing?.id;
    if (typeId == null) {
      const [row] = await tx
        .insert(issueType)
        .values({
          projectId,
          name: type.name,
          position: sql<number>`(select coalesce(max(${issueType.position}), -1) + 1 from ${issueType} where ${eq(issueType.projectId, projectId)})`,
        })
        .returning({ id: issueType.id });
      typeId = row!.id;
    }
    await upsertImportRecordWith(tx, jobId, 'issue_type', sourceId, 'issue_type', typeId);
    return typeId;
  });
}

export interface NewLocalInitiative {
  projectId: number;
  ownerUserId: string | null;
  labelIds: number[];
}

// An initiative with the same title, not mapped by this job, is reused, the way an
// issue is: a second import of the same source lands on what the first one made.
export async function createLocalInitiativeAndRecord(
  jobId: number,
  item: CanonicalInitiative,
  input: NewLocalInitiative,
): Promise<number> {
  return db.transaction(async (tx) => {
    const [target] = await tx
      .select({ teamId: project.teamId, workspaceId: team.workspaceId })
      .from(project)
      .innerJoin(team, eq(team.id, project.teamId))
      .where(eq(project.id, input.projectId));
    const { teamId, workspaceId } = target!;
    const [existing] = await tx
      .select({ id: initiative.id })
      .from(initiative)
      .where(
        and(
          eq(initiative.teamId, teamId),
          sql`lower(btrim(${initiative.title})) = lower(btrim(${item.title}))`,
          notMappedByJob(jobId, 'initiative', initiative.id),
        ),
      )
      .orderBy(initiative.id)
      .limit(1);
    let initiativeId = existing?.id;
    if (initiativeId == null) {
      const [row] = await tx
        .insert(initiative)
        .values({
          workspaceId,
          teamId,
          title: item.title || '(untitled)',
          description: item.descriptionMarkdown,
          status: item.status,
          ownerUserId: input.ownerUserId,
          priority: item.priority,
          startDate: item.startDate,
          targetDate: item.targetDate,
          position: sql<number>`(select coalesce(max(${initiative.position}), 0) + 1000 from ${initiative} where ${eq(initiative.workspaceId, workspaceId)})`,
          createdAt: sourceTimestamp(item.createdAt),
          updatedAt: sourceTimestamp(item.updatedAt),
        })
        .returning({ id: initiative.id });
      initiativeId = row!.id;
    }
    if (input.labelIds.length > 0) {
      await tx
        .insert(initiativeLabel)
        .values(input.labelIds.map((labelId) => ({ initiativeId: initiativeId!, labelId })))
        .onConflictDoNothing();
    }
    await upsertImportRecordWith(
      tx,
      jobId,
      'initiative',
      item.sourceId,
      'initiative',
      initiativeId,
    );
    return initiativeId;
  });
}

// Same name-match-and-reuse reasoning as createLocalStateAndRecord: a cycle
// has no unique constraint to upsert against, so an existing cycle of the
// same name is reused rather than duplicated. While the project's team runs team cycles,
// an import creates none: a team cycle is planned in Home for every project of the team,
// so a source cycle joins the team's unfinished cycle of the same name, or its issues
// stay off any cycle. Returns null then. A project has one cycle at a time, so a source cycle
// parallel to another one joins it, and `parallelTo` is its name.
export async function createLocalCycleAndRecord(
  jobId: number,
  sourceId: string,
  projectId: number,
  canonicalCycle: CanonicalCycle,
): Promise<{ id: number; parallelTo: string | null } | null> {
  return db.transaction(async (tx) => {
    const [target] = await tx
      .select({ teamId: team.id, teamCycles: team.teamCycles, timezone: team.timezone })
      .from(project)
      .innerJoin(team, eq(team.id, project.teamId))
      .where(eq(project.id, projectId))
      // As apps/api's createCycle does, so a change of the zone finds the new cycle.
      .for('share', { of: team });
    const [existing] = await tx
      .select({ id: cycle.id })
      .from(cycle)
      .where(
        and(
          eq(cycle.name, canonicalCycle.name),
          target!.teamCycles
            ? and(
                eq(cycle.teamId, target!.teamId),
                isNull(cycle.completedAt),
                sql`${cycle.endDate} >= (now() at time zone ${cycle.timezone})::date`,
              )
            : eq(cycle.projectId, projectId),
        ),
      );
    if (existing) {
      await upsertImportRecordWith(tx, jobId, 'cycle', sourceId, 'cycle', existing.id);
      return { id: existing.id, parallelTo: null };
    }
    if (target!.teamCycles) return null;
    // A cycle finished early gave up the rest of its days (apps/api modules/cycles/service.ts).
    const taken = await tx
      .select({
        id: cycle.id,
        name: cycle.name,
        startDate: cycle.startDate,
        endDate: sql<string>`coalesce((${cycle.completedAt} at time zone ${cycle.timezone})::date - 1, ${cycle.endDate})::text`,
      })
      .from(cycle)
      .where(eq(cycle.projectId, projectId))
      .orderBy(cycle.startDate, cycle.id);
    const fit = fitDates(canonicalCycle, taken);
    if ('parallelTo' in fit) {
      const { id, name } = fit.parallelTo;
      await upsertImportRecordWith(tx, jobId, 'cycle', sourceId, 'cycle', id);
      return { id, parallelTo: name };
    }
    const [row] = await tx
      .insert(cycle)
      .values({
        projectId,
        name: canonicalCycle.name,
        goal: canonicalCycle.goal ?? '',
        timezone: target!.timezone ?? 'UTC',
        ...fit.dates,
      })
      .returning({ id: cycle.id });
    await upsertImportRecordWith(tx, jobId, 'cycle', sourceId, 'cycle', row!.id);
    return { id: row!.id, parallelTo: null };
  });
}

export interface NewLocalIssue {
  projectId: number;
  columnId: number;
  typeId?: number | null;
  initiativeId?: number | null;
  cycleId: number | null;
  parentId: number | null;
  assigneeUserId: string | null;
  title: string;
  description: string;
  priority: string | null;
  startDate: string | null;
  dueDate: string | null;
  estimatePoints?: number | null;
  estimateMinutes?: number | null;
  // The source's own ISO timestamps. Absent or unparseable leaves the column default, now().
  createdAt?: string;
  updatedAt?: string;
  archivedAt?: string | null;
  // The source's own number, for a job that keeps them (decideKeepSourceNumbers).
  sequenceNumber?: number | null;
  // The columns the issue moved through, oldest first, when the source records them.
  // Absent, the issue spent its whole life in columnId.
  statusHistory?: ImportedStatusChange[];
}

function sourceTimestamp(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

// An issue whose title matches one already in the project (case- and
// whitespace-insensitive, the same comparison the file-based importer uses), and
// that this job has not already mapped to another source issue, is reused
// instead of duplicated — the same protection createLocalLabel and
// createLocalStateAndRecord give their own entities. Comments and labels the
// import attaches afterward land on that existing issue rather than being
// orphaned. Skipped for a blank title: input.title falls back to
// '(untitled)' below, and matching on that fallback would merge every
// untitled Plane issue into whichever one happened to import first, which is
// not a duplicate in any real sense.
//
// Sequence numbers ("MKT-42") are issued under a row lock on project, the
// same pattern apps/api's createIssue uses, so a bulk import never collides
// with a concurrent interactive create. The import_record mapping is written
// in the same transaction as the insert: an issue has no unique constraint a
// retry could fall back on (a fresh sequence number is issued every time),
// so a crash between the insert and the mapping would otherwise duplicate
// the issue on the next attempt. sourceDisplayId (the source's own issue
// number) is stashed on that same mapping either way, for the Rewrite phase.
//
// With input.sequenceNumber the issue takes that number instead, and the counter moves
// past it under the same lock. The number already identifies the issue, so no issue is
// reused by title, and a number already taken stops the job (SourceNumberTakenError).
export async function createLocalIssueAndRecord(
  jobId: number,
  sourceId: string,
  sourceDisplayId: string,
  input: NewLocalIssue,
): Promise<number> {
  const kept = input.sequenceNumber ?? null;
  return db.transaction(async (tx) => {
    if (kept === null && input.title.trim()) {
      const [existing] = await tx
        .select({ id: issue.id })
        .from(issue)
        .where(
          and(
            eq(issue.projectId, input.projectId),
            sql`lower(btrim(${issue.title})) = lower(btrim(${input.title}))`,
            notMappedByJob(jobId, 'issue', issue.id),
          ),
        )
        .orderBy(issue.id)
        .limit(1);
      if (existing) {
        await upsertImportRecordWith(
          tx,
          jobId,
          'issue',
          sourceId,
          'issue',
          existing.id,
          sourceDisplayId,
        );
        return existing.id;
      }
    }
    if (input.parentId !== null) await lockIssueTree(tx, input.projectId);
    let sequenceNumber: number;
    if (kept === null) {
      const [seqRow] = await tx
        .update(project)
        .set({ nextSequence: sql`next_sequence + 1` })
        .where(eq(project.id, input.projectId))
        .returning({ seq: sql<number>`next_sequence - 1` });
      sequenceNumber = Number(seqRow!.seq);
    } else {
      await tx
        .update(project)
        .set({ nextSequence: sql`GREATEST(next_sequence, ${kept + 1})` })
        .where(eq(project.id, input.projectId));
      if (await sequenceNumberTaken(tx, input.projectId, kept)) {
        throw new SourceNumberTakenError(
          `Issue number ${kept} is already taken in this project, so the import cannot keep ` +
            "the source's numbers. It stops here rather than mix kept and new numbers.",
        );
      }
      sequenceNumber = kept;
    }
    const [posRow] = await tx
      .select({ pos: sql<number>`COALESCE(MAX(${issue.position}), 0) + 1000` })
      .from(issue)
      .where(eq(issue.columnId, input.columnId));
    const parentId =
      input.parentId !== null &&
      !(await importedParentProblem(tx, input.projectId, null, input.parentId))
        ? input.parentId
        : null;
    const [row] = await tx
      .insert(issue)
      .values({
        projectId: input.projectId,
        sequenceNumber,
        columnId: input.columnId,
        typeId: input.typeId ?? null,
        initiativeId: input.initiativeId ?? null,
        cycleId: input.cycleId,
        parentId,
        assigneeUserId: input.assigneeUserId,
        title: input.title || '(untitled)',
        description: input.description,
        priority: input.priority,
        startDate: input.startDate,
        dueDate: input.dueDate,
        estimatePoints: input.estimatePoints == null ? null : String(input.estimatePoints),
        estimateMinutes: input.estimateMinutes ?? null,
        position: Number(posRow!.pos),
        createdAt: sourceTimestamp(input.createdAt),
        updatedAt: sourceTimestamp(input.updatedAt),
        archivedAt: input.archivedAt ? (sourceTimestamp(input.archivedAt) ?? new Date()) : null,
      })
      .returning({ id: issue.id, createdAt: issue.createdAt });
    await openIssueHistory(
      tx,
      row!.id,
      row!.createdAt,
      input.columnId,
      input.cycleId,
      input.statusHistory ?? [],
    );
    if (input.assigneeUserId) await watchAsAssignee(tx, row!.id, input.assigneeUserId);
    await upsertImportRecordWith(tx, jobId, 'issue', sourceId, 'issue', row!.id, sourceDisplayId);
    return row!.id;
  });
}

// An assignment in the app makes the person watch the issue, unless they turned that off.
async function watchAsAssignee(
  tx: ImportDbExecutor,
  issueId: number,
  userId: string,
): Promise<void> {
  const [preference] = await tx
    .select({ autoWatch: userPreference.autoWatch })
    .from(userPreference)
    .where(eq(userPreference.userId, userId));
  if (preference?.autoWatch === false) return;
  await tx.insert(issueWatcher).values({ issueId, userId }).onConflictDoNothing();
}

async function sequenceNumberTaken(
  tx: ImportDbExecutor,
  projectId: number,
  sequenceNumber: number,
): Promise<boolean> {
  const issues = await tx
    .select({ id: issue.id })
    .from(issue)
    .where(and(eq(issue.projectId, projectId), eq(issue.sequenceNumber, sequenceNumber)));
  const aliases = await tx
    .select({ id: issueKeyAlias.issueId })
    .from(issueKeyAlias)
    .where(
      and(eq(issueKeyAlias.projectId, projectId), eq(issueKeyAlias.sequenceNumber, sequenceNumber)),
    );
  return issues.length > 0 || aliases.length > 0;
}

// The issue_status and issue_cycle rows apps/api's createIssue writes, which the cycle
// reports and the status timeline read. The issue_status rows follow the source's own
// history when it gave one; the open one is the issue's column. The source does not say
// when an issue joined its cycle, so it joins at the cycle's start, or at its creation
// when that is later. One created after the cycle ended joins now, as through the API.
async function openIssueHistory(
  tx: ImportDbExecutor,
  issueId: number,
  createdAt: Date,
  columnId: number,
  cycleId: number | null,
  history: ImportedStatusChange[],
): Promise<void> {
  const stretches = statusStretches(createdAt, columnId, history);
  const columns = await tx
    .select({ id: projectColumn.id, name: projectColumn.name, stateType: projectColumn.stateType })
    .from(projectColumn)
    .where(
      inArray(projectColumn.id, [
        ...new Set(stretches.map((s) => s.columnId).filter((id) => id !== null)),
      ]),
    )
    .for('key share');
  const byId = new Map(columns.map((c) => [c.id, c]));
  await tx.insert(issueStatus).values(
    stretches.map((stretch) => {
      const column = stretch.columnId === null ? null : byId.get(stretch.columnId);
      return {
        issueId,
        columnId: column?.id ?? null,
        columnName: column?.name ?? null,
        stateType: column?.stateType ?? null,
        enteredAt: stretch.enteredAt,
        leftAt: stretch.leftAt,
      };
    }),
  );
  if (cycleId === null) return;
  const midnight = (day: SQL) => sql`(${day})::timestamp at time zone ${cycle.timezone}`;
  const created = sql`${createdAt.toISOString()}::timestamptz`;
  const joined = tx
    .select({
      at: sql`case when ${created} >= ${midnight(sql`${cycle.endDate} + 1`)} then now()
                   else greatest(${created}, ${midnight(sql`${cycle.startDate}`)}) end`,
    })
    .from(cycle)
    .where(eq(cycle.id, cycleId));
  await tx.insert(issueCycle).values({ issueId, cycleId, enteredAt: sql`(${joined})` });
}

export async function setIssueLabels(issueId: number, labelIds: number[]): Promise<void> {
  if (labelIds.length === 0) return;
  await db
    .insert(issueLabel)
    .values(labelIds.map((labelId) => ({ issueId, labelId })))
    .onConflictDoNothing();
}

// Turns on the estimate kinds and the time log the imported issues bring, so they
// show. The row is written only while one of them is still off.
export async function turnOnProjectTracking(
  projectId: number,
  tracking: { points: boolean; time: boolean; logging: boolean },
): Promise<void> {
  const columns = [
    ...(tracking.points ? [project.pointsEstimateEnabled] : []),
    ...(tracking.time ? [project.timeEstimateEnabled] : []),
    ...(tracking.logging ? [project.timeLoggingEnabled] : []),
  ];
  if (columns.length === 0) return;
  await db
    .update(project)
    .set({
      ...(tracking.points ? { pointsEstimateEnabled: true } : {}),
      ...(tracking.time ? { timeEstimateEnabled: true } : {}),
      ...(tracking.logging ? { timeLoggingEnabled: true } : {}),
    })
    .where(and(eq(project.id, projectId), or(...columns.map((column) => eq(column, false)))));
}

// An entry already on the issue for the same person, day, minutes and note, not
// mapped by this job, is reused: a second import of the same issue lands on it.
export async function createLocalWorklogAndRecord(
  jobId: number,
  issueId: number,
  userId: string,
  worklog: CanonicalWorklog,
): Promise<number> {
  return db.transaction(async (tx) => {
    const note = worklog.note?.trim() || null;
    const [existing] = await tx
      .select({ id: issueWorklog.id })
      .from(issueWorklog)
      .where(
        and(
          eq(issueWorklog.issueId, issueId),
          eq(issueWorklog.userId, userId),
          eq(issueWorklog.spentOn, worklog.spentOn),
          eq(issueWorklog.minutes, worklog.minutes),
          note === null ? isNull(issueWorklog.note) : eq(issueWorklog.note, note),
          notMappedByJob(jobId, 'worklog', issueWorklog.id),
        ),
      )
      .orderBy(issueWorklog.id)
      .limit(1);
    let worklogId = existing?.id;
    if (worklogId == null) {
      const [row] = await tx
        .insert(issueWorklog)
        .values({ issueId, userId, minutes: worklog.minutes, spentOn: worklog.spentOn, note })
        .returning({ id: issueWorklog.id });
      worklogId = row!.id;
    }
    await upsertImportRecordWith(tx, jobId, 'worklog', worklog.sourceId, 'worklog', worklogId);
    return worklogId;
  });
}

export async function addIssueWatchers(issueId: number, userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  await db
    .insert(issueWatcher)
    .values(userIds.map((userId) => ({ issueId, userId })))
    .onConflictDoNothing();
}

// A project-wide field with the same name and type is reused, and a select field
// gets the options it lacks. One with the same name and another type is not: the
// imported values would land in columns that field never reads.
export async function createLocalCustomFieldAndRecord(
  jobId: number,
  sourceId: string,
  projectId: number,
  field: CanonicalCustomField,
): Promise<number> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: customField.id })
      .from(customField)
      .where(
        and(
          eq(customField.projectId, projectId),
          isNull(customField.issueTypeId),
          eq(customField.name, field.name),
          eq(customField.fieldType, field.fieldType),
        ),
      )
      .orderBy(customField.id)
      .limit(1);
    let fieldId = existing?.id;
    if (fieldId == null) {
      const [posRow] = await tx
        .select({ pos: sql<number>`COALESCE(MAX(${customField.position}), -1) + 1` })
        .from(customField)
        .where(and(eq(customField.projectId, projectId), isNull(customField.issueTypeId)));
      const [row] = await tx
        .insert(customField)
        .values({
          projectId,
          name: field.name,
          fieldType: field.fieldType,
          memberScope: field.fieldType === 'member' ? 'humans' : null,
          position: Number(posRow!.pos),
        })
        .returning({ id: customField.id });
      fieldId = row!.id;
    }
    if (field.options.length > 0) {
      const [posRow] = await tx
        .select({ pos: sql<number>`COALESCE(MAX(${customFieldOption.position}), -1) + 1` })
        .from(customFieldOption)
        .where(eq(customFieldOption.fieldId, fieldId));
      await tx
        .insert(customFieldOption)
        .values(
          field.options.map((value, index) => ({
            fieldId: fieldId!,
            value,
            position: Number(posRow!.pos) + index,
          })),
        )
        .onConflictDoNothing();
    }
    await upsertImportRecordWith(tx, jobId, 'custom_field', sourceId, 'custom_field', fieldId);
    return fieldId;
  });
}

// Written in the column of the field's own type. A value the issue already holds is
// kept, the way a reused issue keeps its title. A member value is an email, matched
// with a project member; one that matches nobody is left out.
export async function setIssueCustomFieldValue(
  issueId: number,
  fieldId: number,
  value: string | number | boolean | string[],
): Promise<void> {
  const [field] = await db
    .select({ fieldType: customField.fieldType, projectId: customField.projectId })
    .from(customField)
    .where(eq(customField.id, fieldId));
  if (!field) return;
  if (field.fieldType === 'select' || field.fieldType === 'multi_select') {
    const texts = Array.isArray(value) ? value : [String(value)];
    if (texts.length === 0) return;
    const options = await db
      .select({ id: customFieldOption.id })
      .from(customFieldOption)
      .where(and(eq(customFieldOption.fieldId, fieldId), inArray(customFieldOption.value, texts)))
      .orderBy(customFieldOption.position);
    if (options.length === 0) return;
    const [held] = await db
      .select({ optionId: issueFieldOption.optionId })
      .from(issueFieldOption)
      .where(and(eq(issueFieldOption.issueId, issueId), eq(issueFieldOption.fieldId, fieldId)))
      .limit(1);
    if (held) return;
    const chosen = field.fieldType === 'select' ? options.slice(0, 1) : options;
    await db
      .insert(issueFieldOption)
      .values(chosen.map((option) => ({ issueId, fieldId, optionId: option.id })))
      .onConflictDoNothing();
    return;
  }
  let column: Partial<typeof issueFieldValue.$inferInsert>;
  switch (field.fieldType) {
    case 'number':
      column = { valueNumber: String(value) };
      break;
    case 'boolean':
      column = { valueBool: Boolean(value) };
      break;
    case 'date': {
      const day = String(value).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
      column = { valueDate: day };
      break;
    }
    case 'datetime': {
      const at = sourceTimestamp(String(value));
      if (!at) return;
      column = { valueDatetime: at };
      break;
    }
    case 'member': {
      const userId = await findProjectMemberUserId(field.projectId, String(value));
      if (!userId) return;
      column = { valueUserId: userId };
      break;
    }
    case 'url': {
      const url = httpUrl(String(value));
      if (!url) return;
      column = { valueText: url };
      break;
    }
    default:
      column = { valueText: Array.isArray(value) ? value.join(', ') : String(value) };
  }
  await db
    .insert(issueFieldValue)
    .values({ issueId, fieldId, ...column })
    .onConflictDoNothing();
}

// A checklist already on the issue with the same title, and not mapped by this job,
// is reused: a second import of the same source issue lands on the issue the first
// one created. The checklist, its items and the mapping are written together, so a
// retry never finds half of one.
export async function createLocalChecklistAndRecord(
  jobId: number,
  issueId: number,
  checklist: CanonicalChecklist,
): Promise<number> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: issueChecklist.id })
      .from(issueChecklist)
      .where(
        and(
          eq(issueChecklist.issueId, issueId),
          eq(issueChecklist.title, checklist.title),
          notMappedByJob(jobId, 'checklist', issueChecklist.id),
        ),
      )
      .orderBy(issueChecklist.id)
      .limit(1);
    if (existing) {
      await upsertImportRecordWith(
        tx,
        jobId,
        'checklist',
        checklist.sourceId,
        'checklist',
        existing.id,
      );
      return existing.id;
    }
    const [row] = await tx
      .insert(issueChecklist)
      .values({
        issueId,
        title: checklist.title,
        position: sql<number>`(select coalesce(max(${issueChecklist.position}), 0) + 1000 from ${issueChecklist} where ${eq(issueChecklist.issueId, issueId)})`,
      })
      .returning({ id: issueChecklist.id });
    if (checklist.items.length > 0) {
      await tx.insert(issueChecklistItem).values(
        checklist.items.map((item, index) => ({
          checklistId: row!.id,
          content: item.content,
          done: item.done,
          position: (index + 1) * 1000,
        })),
      );
    }
    await upsertImportRecordWith(tx, jobId, 'checklist', checklist.sourceId, 'checklist', row!.id);
    return row!.id;
  });
}

// A comment already on the issue with the same body and createdAt (the two
// fields Plane's own record carries verbatim), and not already mapped by this
// job, is reused instead of duplicated — the same reuse-by-content protection
// issues, states, and cycles get, needed here because a second import job
// resolves the parent issue to the same, already-created row and would otherwise
// re-post every comment on it.
export async function createLocalComment(
  jobId: number,
  issueId: number,
  authorUserId: string | null,
  authorName: string,
  bodyMarkdown: string,
  createdAt: Date,
  replyToId: number | null,
  internal?: boolean,
): Promise<number> {
  const [existing] = await db
    .select({ id: issueActivity.id })
    .from(issueActivity)
    .where(
      and(
        eq(issueActivity.issueId, issueId),
        eq(issueActivity.kind, 'comment'),
        eq(issueActivity.body, bodyMarkdown),
        eq(issueActivity.createdAt, createdAt),
        notMappedByJob(jobId, 'comment', issueActivity.id),
      ),
    )
    .orderBy(issueActivity.id)
    .limit(1);
  if (existing) return existing.id;

  const [row] = await db
    .insert(issueActivity)
    .values({
      issueId,
      kind: 'comment',
      body: bodyMarkdown,
      actorUserId: authorUserId,
      actorName: authorName,
      replyToId,
      internal,
      createdAt,
    })
    .returning({ id: issueActivity.id });
  return row!.id;
}

// An import mapping can outlive a move or deletion. Check both ends under the tree
// lock and keep them from being deleted before the parent link is written.
async function inImportProject(tx: ImportDbExecutor, projectId: number, ids: number[]) {
  const rows = await tx
    .select({ id: issue.id })
    .from(issue)
    .where(and(eq(issue.projectId, projectId), inArray(issue.id, ids)))
    .for('key share');
  return rows.length === ids.length;
}

async function importedParentProblem(
  tx: ImportDbExecutor,
  projectId: number,
  issueId: number | null,
  parentId: number,
) {
  if (issueId === parentId) return 'cycle';
  const ids = issueId === null ? [parentId] : [issueId, parentId];
  if (!(await inImportProject(tx, projectId, ids))) return 'missing';
  return parentLinkProblem(issueId, parentId, tx);
}

// Sets an issue's parent the first time one resolves. Create sets parentId from
// whatever import_record knows at that moment, which misses a sub-issue processed
// before its parent exists; Link revisits every issue a second time (see runLink)
// and calls this once the parent is resolvable. The parent_id IS NULL guard makes
// a retry a no-op and never overwrites a parent Create already got right. A parent
// that would put the issue past MAX_SUBTASK_DEPTH, or under itself, is not set: the
// issue is imported without one.
export async function setIssueParentIfUnset(projectId: number, issueId: number, parentId: number) {
  return db.transaction(async (tx) => {
    await lockIssueTree(tx, projectId);
    const problem = await importedParentProblem(tx, projectId, issueId, parentId);
    if (problem) return problem;
    await tx
      .update(issue)
      .set({ parentId })
      .where(and(eq(issue.id, issueId), isNull(issue.parentId)));
    return null;
  });
}

// A move removes links to issues left behind. A later Link tick must not restore them.
export async function createIssueLink(
  projectId: number,
  sourceIssueId: number,
  targetIssueId: number,
  kind: string,
): Promise<boolean> {
  if (sourceIssueId === targetIssueId) return false;
  return db.transaction(async (tx) => {
    await lockIssueTree(tx, projectId);
    if (!(await inImportProject(tx, projectId, [sourceIssueId, targetIssueId]))) return false;
    await tx.insert(issueLink).values({ sourceIssueId, targetIssueId, kind }).onConflictDoNothing();
    return true;
  });
}

// Only a user who already belongs to the project is matched: an import never
// adds someone to the project on its own just because their email matched a
// Plane assignee or comment author.
export async function findProjectMemberUserId(
  projectId: number,
  email: string,
): Promise<string | null> {
  const rows = await db
    .select({ userId: projectMember.userId })
    .from(projectMember)
    .innerJoin(user, eq(user.id, projectMember.userId))
    .where(and(eq(projectMember.projectId, projectId), sql`lower(${user.email}) = lower(${email})`))
    .limit(1);
  return rows[0]?.userId ?? null;
}

export type AttachmentOwner = { issueId: number } | { initiativeId: number };

export type NewLocalAttachment = {
  projectId: number;
  filename: string;
  contentType: string;
  bytes: Buffer;
  // Only for a file of an issue.
  internal?: boolean;
} & AttachmentOwner;

// The path text stores an attachment by, which the web serves through /media.
export function attachmentPath(owner: 'issue' | 'initiative', publicId: string): string {
  return owner === 'issue'
    ? `/media/attachments/${publicId}/raw`
    : `/media/initiative-attachments/${publicId}/raw`;
}

// The stored files this job imported for one issue or initiative, by their source id.
export async function importedAttachmentPaths(
  jobId: number,
  owner: AttachmentOwner,
): Promise<Map<string, string>> {
  const rows =
    'issueId' in owner
      ? await db
          .select({ sourceId: importRecord.sourceId, publicId: issueAttachment.publicId })
          .from(importRecord)
          .innerJoin(issueAttachment, eq(issueAttachment.id, importRecord.localId))
          .where(
            and(
              eq(importRecord.importJobId, jobId),
              eq(importRecord.sourceEntityType, 'attachment'),
              eq(importRecord.localEntityType, 'attachment'),
              eq(issueAttachment.issueId, owner.issueId),
            ),
          )
      : await db
          .select({ sourceId: importRecord.sourceId, publicId: initiativeAttachment.publicId })
          .from(importRecord)
          .innerJoin(initiativeAttachment, eq(initiativeAttachment.id, importRecord.localId))
          .where(
            and(
              eq(importRecord.importJobId, jobId),
              eq(importRecord.sourceEntityType, 'attachment'),
              eq(importRecord.localEntityType, 'initiative_attachment'),
              eq(initiativeAttachment.initiativeId, owner.initiativeId),
            ),
          );
  const kind = 'issueId' in owner ? 'issue' : 'initiative';
  return new Map(rows.map((r) => [r.sourceId, attachmentPath(kind, r.publicId)]));
}

// Reuse-before-duplicate, the same shape as the other entities: an attachment
// already on this issue with the same filename, not mapped by this job, is reused
// rather than re-uploaded on a second import run. Size, mime type, and storage quota
// are all checked against the instance's own settings before the upload, so a file that
// cannot be stored never reaches the object store at all; the quota is checked once
// more inside the lock, right before the insert, the same two-step api's own
// upload route follows — the first check keeps a doomed-to-reject file off the
// object store, the second is the one a concurrent write can't slip past.
export async function createLocalAttachmentAndRecord(
  jobId: number,
  sourceId: string,
  input: NewLocalAttachment,
): Promise<number> {
  const filename = safeAttachmentFilename(input.filename);
  const onIssue = 'issueId' in input;
  const localType = onIssue ? 'attachment' : 'initiative_attachment';
  const [existing] = onIssue
    ? await db
        .select({ id: issueAttachment.id })
        .from(issueAttachment)
        .where(
          and(
            eq(issueAttachment.issueId, input.issueId),
            eq(issueAttachment.filename, filename),
            notMappedByJob(jobId, 'attachment', issueAttachment.id, localType),
          ),
        )
        .orderBy(issueAttachment.id)
        .limit(1)
    : await db
        .select({ id: initiativeAttachment.id })
        .from(initiativeAttachment)
        .where(
          and(
            eq(initiativeAttachment.initiativeId, input.initiativeId),
            eq(initiativeAttachment.filename, filename),
            notMappedByJob(jobId, 'attachment', initiativeAttachment.id, localType),
          ),
        )
        .orderBy(initiativeAttachment.id)
        .limit(1);
  if (existing) {
    await upsertImportRecordWith(db, jobId, 'attachment', sourceId, localType, existing.id);
    return existing.id;
  }

  const limits = await getStorageSettings();
  if (input.bytes.length > limits.maxAttachmentMb * MB) {
    throw new AttachmentRejectedError(
      `"${filename}" is ${Math.ceil(input.bytes.length / MB)} MB, over the ${limits.maxAttachmentMb} MB limit`,
    );
  }
  if (!mimeAllowed(input.contentType, limits.attachmentMimeTypes)) {
    throw new AttachmentRejectedError(
      `"${filename}" is type "${input.contentType}", not accepted on this instance`,
    );
  }
  // An initiative's files belong to no project: those of its workspace share one quota of
  // a project's size, as the api's upload route counts them.
  let workspaceId: number | null = null;
  let key: string;
  if (onIssue) {
    key = attachmentObjectKey(input.projectId, 'attachments', input.issueId, filename);
  } else {
    const [owner] = await db
      .select({ workspaceId: initiative.workspaceId })
      .from(initiative)
      .where(eq(initiative.id, input.initiativeId));
    if (!owner) throw new AttachmentRejectedError(`the initiative of "${filename}" was deleted`);
    workspaceId = owner.workspaceId;
    key = workspaceAttachmentObjectKey(workspaceId, 'initiatives', input.initiativeId, filename);
  }
  const assertQuota = async (executor: ImportDbExecutor = db) => {
    if (limits.projectQuotaMb === 0) return;
    const used =
      workspaceId == null
        ? await projectStoredBytes(input.projectId, executor)
        : await initiativeStoredBytes(workspaceId, executor);
    if (used + input.bytes.length > limits.projectQuotaMb * MB) {
      throw new AttachmentRejectedError(
        workspaceId == null
          ? `the project has used its ${limits.projectQuotaMb} MB storage quota`
          : `the initiatives of the workspace have used their ${limits.projectQuotaMb} MB storage quota`,
      );
    }
  };
  await assertQuota();
  await putObject(key, input.bytes, input.contentType);

  try {
    return await db.transaction(async (tx) => {
      if (workspaceId == null) await lockAttachmentStorage(tx, input.projectId);
      else await lockWorkspaceStorage(tx, workspaceId);
      // Re-checked against the lock: the check above ran before the upload, outside any
      // lock, so a concurrent write could have landed since.
      await assertQuota(tx);
      const file = {
        s3Key: key,
        filename,
        contentType: input.contentType,
        sizeBytes: input.bytes.length,
      };
      const [row] = onIssue
        ? await tx
            .insert(issueAttachment)
            .values({ issueId: input.issueId, internal: input.internal, ...file })
            .returning({ id: issueAttachment.id })
        : await tx
            .insert(initiativeAttachment)
            .values({ initiativeId: input.initiativeId, ...file })
            .returning({ id: initiativeAttachment.id });
      await upsertImportRecordWith(tx, jobId, 'attachment', sourceId, localType, row!.id);
      return row!.id;
    });
  } catch (error) {
    await deleteObject(key).catch(() => {});
    throw error;
  }
}
