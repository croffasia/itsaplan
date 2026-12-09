import { agentSchedule, db } from '@repo/db';
import { and, eq } from 'drizzle-orm';
import { actorId } from '#modules/issues/activity';
import { setScheduleTypes } from '#modules/agents/schedules/extension';
import { queueScheduleRuns } from '#modules/agents/schedules/issue-runs';
import { onProjectEvent, type ProjectEvent } from '#modules/webhooks/emit';

// Agent schedules that start on what happens to an issue. Each type is named after the
// project event it starts on; 'issue.label_added' starts on an issue.label_changed that
// added a label.

export const EVENT_SCHEDULE_TYPES = [
  'issue.created',
  'issue.assigned',
  'issue.label_added',
  'comment.created',
] as const;
type EventScheduleType = (typeof EVENT_SCHEDULE_TYPES)[number];

interface Payload {
  id: number;
  issueId?: number;
  assigneeUserId?: string | null;
  labelChange?: { added: unknown[] };
}

type Lead = (issue: { identifier: string; title: string }) => string;

const LEADS: Record<EventScheduleType, Lead> = {
  'issue.created': (i) => `Work item ${i.identifier}: "${i.title}" was created.`,
  'issue.assigned': (i) => `Work item ${i.identifier}: "${i.title}" was assigned.`,
  'issue.label_added': (i) => `A label was added to work item ${i.identifier}: "${i.title}".`,
  'comment.created': (i) => `A comment was added to work item ${i.identifier}: "${i.title}".`,
};

// The schedule type an event starts and the issues it starts on, or null for none.
function match(
  event: ProjectEvent,
  payloads: Payload[],
): { type: EventScheduleType; issueIds: number[] } | null {
  switch (event.type) {
    case 'issue.created':
      return { type: 'issue.created', issueIds: payloads.map((p) => p.id) };
    case 'issue.assigned':
      // The event also fires when the assignee is removed.
      return {
        type: 'issue.assigned',
        issueIds: payloads.filter((p) => p.assigneeUserId).map((p) => p.id),
      };
    case 'issue.label_changed':
      return {
        type: 'issue.label_added',
        issueIds: payloads.filter((p) => p.labelChange?.added.length).map((p) => p.id),
      };
    case 'comment.created':
      return {
        type: 'comment.created',
        issueIds: payloads.flatMap((p) => (p.issueId ? [p.issueId] : [])),
      };
    default:
      return null;
  }
}

const WATCHED = new Set([
  'issue.created',
  'issue.assigned',
  'issue.label_changed',
  'comment.created',
]);

async function onEvent(event: ProjectEvent): Promise<void> {
  if (!WATCHED.has(event.type)) return;
  const type = event.type === 'issue.label_changed' ? 'issue.label_added' : event.type;
  const schedules = await db
    .select({ id: agentSchedule.id })
    .from(agentSchedule)
    .where(
      and(
        eq(agentSchedule.projectId, event.projectId),
        eq(agentSchedule.type, type),
        eq(agentSchedule.status, 'active'),
      ),
    );
  if (schedules.length === 0) return;
  const matched = match(event, (await event.load()) as Payload[]);
  if (!matched || matched.issueIds.length === 0) return;
  await queueScheduleRuns(
    schedules.map((s) => s.id),
    matched.issueIds,
    actorId(event.actor),
    LEADS[matched.type],
  );
}

let installed: (() => void) | null = null;

export function installEventSchedules(): void {
  setScheduleTypes([...EVENT_SCHEDULE_TYPES]);
  installed ??= onProjectEvent(onEvent);
}

export function removeEventSchedules(): void {
  setScheduleTypes();
  installed?.();
  installed = null;
}
