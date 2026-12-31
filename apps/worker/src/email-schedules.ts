import { randomUUID } from 'node:crypto';
import {
  CredentialError,
  pollInbox,
  type MailboxCursor,
  type PollInboxResult,
  type ToolConfig,
} from '@repo/agent-tools';
import { decryptSecret } from '@repo/crypto';
import { agentRun, agentSchedule, db, integrationCredential } from '@repo/db';
import { and, eq, gt, inArray, notInArray, sql } from 'drizzle-orm';
import { buildEmailRunPrompt, emailMailboxKey, emailMessageKey } from './email-prompt';

const EMAIL_POLL_INTERVAL_SECONDS = 60;
const EMAIL_CLAIM_LEASE_SECONDS = 120;
// Shorter than the lease, so no other worker claims a trigger while its poll still runs.
const EMAIL_POLL_TIMEOUT_MS = 60_000;
export const EMAIL_CREDENTIAL_RETRY_SECONDS = 300;
const EMAIL_TRANSIENT_RETRY_SECONDS = 60;
const EMAIL_CLAIM_BATCH_SIZE = 20;

export type InboxPoller = (
  credential: ToolConfig,
  cursor: MailboxCursor | null,
) => Promise<PollInboxResult>;

const pollMailbox: InboxPoller = (credential, cursor) =>
  pollInbox(credential, cursor, { timeoutMs: EMAIL_POLL_TIMEOUT_MS });

type DueEmailSchedule = {
  id: number;
  agentId: number;
  projectId: number;
  prompt: string;
  credentialId: number;
  emailUidValidity: string | null;
  emailLastUid: string | number | null;
  integrationKey: string;
  ciphertext: string;
  iv: string;
  authTag: string;
};

// Claims active email schedules due for a mailbox check and advances email_next_check_at
// by a lease before returning, so concurrent worker replicas skip the same rows and no DB
// transaction stays open during IMAP network I/O.
async function claimDueEmailSchedules(
  limit = EMAIL_CLAIM_BATCH_SIZE,
  inFlight: number[] = [],
): Promise<DueEmailSchedule[]> {
  return db.transaction(async (tx) => {
    const rows = (await tx.execute(sql`
      SELECT
        s.id,
        s.agent_id AS "agentId",
        s.project_id AS "projectId",
        s.prompt,
        s.credential_id AS "credentialId",
        s.email_uid_validity AS "emailUidValidity",
        s.email_last_uid AS "emailLastUid",
        c.integration_key AS "integrationKey",
        c.ciphertext,
        c.iv,
        c.auth_tag AS "authTag"
      FROM agent_schedule s
      JOIN project p ON p.id = s.project_id
      JOIN ai_agent a ON a.id = s.agent_id
      JOIN integration_credential c
        ON c.id = s.credential_id
        AND c.team_id = p.team_id
        AND c.integration_key IN ('email', 'outlook')
      WHERE s.type = 'email'
        AND s.status = 'active'
        AND (s.email_next_check_at IS NULL OR s.email_next_check_at <= now())
        AND ${notInArray(sql`s.id`, inFlight)}
        AND p.archived_at IS NULL
        AND EXISTS (
          SELECT 1 FROM project_member pm
          WHERE pm.user_id = a.user_id AND pm.project_id = s.project_id
        )
      ORDER BY s.email_next_check_at NULLS FIRST, s.id
      FOR UPDATE OF s SKIP LOCKED
      LIMIT ${limit}
    `)) as unknown as DueEmailSchedule[];

    if (rows.length > 0) {
      await tx
        .update(agentSchedule)
        .set({
          emailNextCheckAt: sql`now() + make_interval(secs => ${EMAIL_CLAIM_LEASE_SECONDS})`,
        })
        .where(
          inArray(
            agentSchedule.id,
            rows.map((r) => r.id),
          ),
        );
    }

    return rows;
  });
}

async function pollOneEmailSchedule(row: DueEmailSchedule, poll: InboxPoller): Promise<void> {
  try {
    const config = JSON.parse(
      decryptSecret({ ciphertext: row.ciphertext, iv: row.iv, authTag: row.authTag }),
    ) as ToolConfig;
    const mailboxKey = emailMailboxKey(row.credentialId, config);
    const cursor: MailboxCursor | null =
      row.emailUidValidity != null && row.emailLastUid != null
        ? { uidValidity: row.emailUidValidity, lastUid: Number(row.emailLastUid) }
        : null;

    const result = await poll(config, cursor);

    await db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          id: agentSchedule.id,
          status: agentSchedule.status,
          credentialId: agentSchedule.credentialId,
          emailUidValidity: agentSchedule.emailUidValidity,
          emailLastUid: agentSchedule.emailLastUid,
        })
        .from(agentSchedule)
        .where(eq(agentSchedule.id, row.id))
        .for('update');

      // Schedule was deleted, paused, re-baselined, or switched to another mailbox while polling.
      const currentLastUid = current?.emailLastUid == null ? null : Number(current.emailLastUid);
      const claimedLastUid = row.emailLastUid == null ? null : Number(row.emailLastUid);
      if (
        !current ||
        current.status !== 'active' ||
        current.credentialId !== row.credentialId ||
        current.emailUidValidity !== row.emailUidValidity ||
        currentLastUid !== claimedLastUid
      ) {
        return;
      }

      // A saved credential has a new iv and can name another mailbox. The save resets the schedules
      // after it, so this reads the credential once the schedule is locked.
      const [credential] = await tx
        .select({ iv: integrationCredential.iv })
        .from(integrationCredential)
        .where(eq(integrationCredential.id, row.credentialId));
      if (credential?.iv !== row.iv) return;

      const nextLastUid =
        current.emailUidValidity === result.cursor.uidValidity && current.emailLastUid != null
          ? Math.max(Number(current.emailLastUid), result.cursor.lastUid)
          : result.cursor.lastUid;

      let inserted = 0;
      for (const message of result.messages) {
        const created = await tx
          .insert(agentRun)
          .values({
            agentId: row.agentId,
            projectId: row.projectId,
            scheduleId: row.id,
            trigger: 'email',
            openOnly: true,
            emailMessageKey: emailMessageKey(message, mailboxKey),
            threadId: `email:${row.id}:${row.agentId}:${randomUUID()}`,
            prompt: buildEmailRunPrompt(row.prompt, message, row.integrationKey),
          })
          .onConflictDoNothing()
          .returning({ id: agentRun.id });
        inserted += created.length;
      }

      await tx
        .update(agentSchedule)
        .set({
          emailUidValidity: result.cursor.uidValidity,
          emailLastUid: nextLastUid,
          emailNextCheckAt: result.hasMore
            ? sql`now()`
            : sql`now() + make_interval(secs => ${EMAIL_POLL_INTERVAL_SECONDS})`,
          ...(inserted > 0 ? { lastRunAt: new Date() } : {}),
          updatedAt: new Date(),
        })
        .where(eq(agentSchedule.id, row.id));
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[email-schedule-worker] schedule ${row.id} poll failed: ${message}`);
    const retrySeconds =
      err instanceof CredentialError
        ? EMAIL_CREDENTIAL_RETRY_SECONDS
        : EMAIL_TRANSIENT_RETRY_SECONDS;
    await db
      .update(agentSchedule)
      .set({
        emailNextCheckAt: sql`now() + make_interval(secs => ${retrySeconds})`,
      })
      .where(
        and(
          eq(agentSchedule.id, row.id),
          eq(agentSchedule.credentialId, row.credentialId),
          // A change made during the poll sets a time of its own: now, or none on a pause.
          gt(agentSchedule.emailNextCheckAt, sql`now()`),
        ),
      );
  }
}

// Polls due email schedules without calling any LLM, queuing one agent_run per new email.
export async function pollDueEmailSchedules(poll: InboxPoller = pollMailbox): Promise<void> {
  const claimed = await claimDueEmailSchedules();
  if (claimed.length === 0) return;
  await Promise.all(claimed.map((row) => pollOneEmailSchedule(row, poll)));
}

// Non-blocking poller for the worker loop: keeps at most EMAIL_CLAIM_BATCH_SIZE polls in
// flight, one per trigger, so one slow or hanging IMAP server never delays healthy mailboxes on
// the next tick.
export function createEmailSchedulePoller(poll: InboxPoller = pollMailbox) {
  const inFlight = new Map<number, Promise<void>>();
  return {
    async tick(): Promise<void> {
      const slots = EMAIL_CLAIM_BATCH_SIZE - inFlight.size;
      if (slots <= 0) return;
      const claimed = await claimDueEmailSchedules(slots, [...inFlight.keys()]);
      for (const row of claimed) {
        const task = pollOneEmailSchedule(row, poll)
          .catch((err) => {
            const message = err instanceof Error ? err.message : String(err);
            console.error(`[email-schedule-worker] schedule ${row.id} failed: ${message}`);
          })
          .finally(() => {
            inFlight.delete(row.id);
          });
        inFlight.set(row.id, task);
      }
    },
    async drain(): Promise<void> {
      while (inFlight.size > 0) await Promise.all(inFlight.values());
    },
  };
}
