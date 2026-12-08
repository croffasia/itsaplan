// Agent workflows, a Pro feature (apps/api/src/modules/agent-workflows). A workflow passes
// work from one agent to the next: its graph holds the ways in (triggers) and the steps,
// and each run of it queues one agent_run per step it reaches.
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { user } from './auth';
import { agentRun, aiAgent, issue, project } from './app';

export const agentWorkflow = pgTable(
  'agent_workflow',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    status: text('status').notNull().default('active'),
    // The nodes and edges as the editor draws them; the api checks their shape on save.
    graph: jsonb('graph').$type<Record<string, unknown>>().notNull(),
    // The time up to which the schedule triggers have fired. A tick fires the cron times
    // after it and moves it to now in the same update, so two api replicas fire each once.
    scheduleCheckedAt: timestamp('schedule_checked_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdByUserId: text('created_by_user_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('agent_workflow_status_check', sql`${t.status} IN ('active', 'paused')`),
    index('agent_workflow_project_idx').on(t.projectId),
  ],
);

export const agentWorkflowRun = pgTable(
  'agent_workflow_run',
  {
    id: serial('id').primaryKey(),
    workflowId: integer('workflow_id')
      .notNull()
      .references(() => agentWorkflow.id, { onDelete: 'cascade' }),
    // The trigger node the run came in through, and its type at that time.
    triggerNodeId: text('trigger_node_id').notNull(),
    triggerType: text('trigger_type').notNull(),
    issueId: integer('issue_id').references(() => issue.id, { onDelete: 'set null' }),
    // What the trigger handed the first step: the event, the webhook body or a person's text.
    input: text('input').notNull().default(''),
    status: text('status').notNull().default('running'),
    error: text('error'),
    startedByUserId: text('started_by_user_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    check(
      'agent_workflow_run_status_check',
      sql`${t.status} IN ('running', 'success', 'failed', 'canceled')`,
    ),
    index('agent_workflow_run_workflow_idx').on(t.workflowId, t.id.desc()),
  ],
);

export const agentWorkflowRunStep = pgTable(
  'agent_workflow_run_step',
  {
    id: serial('id').primaryKey(),
    runId: integer('run_id')
      .notNull()
      .references(() => agentWorkflowRun.id, { onDelete: 'cascade' }),
    nodeId: text('node_id').notNull(),
    name: text('name').notNull(),
    agentId: integer('agent_id').references(() => aiAgent.id, { onDelete: 'set null' }),
    // 1 on the first pass; each send back to the step starts the next round.
    round: integer('round').notNull().default(1),
    agentRunId: integer('agent_run_id').references(() => agentRun.id, { onDelete: 'set null' }),
    // running -> success | sent_back | failed | canceled
    status: text('status').notNull().default('running'),
    task: text('task').notNull(),
    // What the step got: the trigger's input or the output of the step before it.
    input: text('input').notNull().default(''),
    // The notes of the send back that started this round.
    notes: text('notes'),
    output: text('output'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    check(
      'agent_workflow_run_step_status_check',
      sql`${t.status} IN ('running', 'success', 'sent_back', 'failed', 'canceled')`,
    ),
    index('agent_workflow_run_step_run_idx').on(t.runId, t.id),
    index('agent_workflow_run_step_agent_run_idx')
      .on(t.agentRunId)
      .where(sql`${t.agentRunId} IS NOT NULL`),
  ],
);
