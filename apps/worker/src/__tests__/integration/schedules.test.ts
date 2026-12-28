import { describe, it, expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import {
  db,
  team,
  workspace,
  project,
  projectMember,
  user,
  aiAgent,
  agentSchedule,
  agentRun,
} from '@repo/db';
import { inArray } from 'drizzle-orm';
import { enqueueDueSchedules } from '../../schedules';

// The api writes the agent's project_member row when it attaches the agent to a project.
async function makeDueSchedule(
  teamId: number,
  agent: { id: number; userId: string },
  { archivedAt = null, member = true }: { archivedAt?: Date | null; member?: boolean } = {},
) {
  const [projectRow] = await db
    .insert(project)
    .values({ teamId, key: randomUUID().slice(0, 8), name: 'Scheduled', archivedAt })
    .returning({ id: project.id });
  if (member) {
    await db.insert(projectMember).values({ projectId: projectRow!.id, userId: agent.userId });
  }
  const [row] = await db
    .insert(agentSchedule)
    .values({
      agentId: agent.id,
      projectId: projectRow!.id,
      name: 'Daily',
      prompt: 'Summarise',
      cron: '0 9 * * *',
      timezone: 'UTC',
      nextRunAt: new Date(Date.now() - 1000),
    })
    .returning({ id: agentSchedule.id });
  return row!.id;
}

describe('enqueueDueSchedules', () => {
  it('queues a due schedule of an active project and skips one of an archived project or of a detached agent', async () => {
    const [ws] = await db
      .insert(workspace)
      .values({ name: 'Schedulers', slug: `schedulers-${crypto.randomUUID()}` })
      .returning({ id: workspace.id });
    const [teamRow] = await db
      .insert(team)
      .values({ workspaceId: ws!.id, name: 'Schedulers' })
      .returning();
    const userId = randomUUID();
    await db.insert(user).values({ id: userId, name: 'Bot', email: `${userId}@example.test` });
    const [agent] = await db
      .insert(aiAgent)
      .values({ teamId: teamRow!.id, userId, username: 'bot', kind: 'internal' })
      .returning({ id: aiAgent.id, userId: aiAgent.userId });

    const active = await makeDueSchedule(teamRow!.id, agent!);
    const archived = await makeDueSchedule(teamRow!.id, agent!, { archivedAt: new Date() });
    const detached = await makeDueSchedule(teamRow!.id, agent!, { member: false });

    await enqueueDueSchedules();

    const runs = await db
      .select({ scheduleId: agentRun.scheduleId, threadId: agentRun.threadId })
      .from(agentRun)
      .where(inArray(agentRun.scheduleId, [active, archived, detached]));
    expect(runs).toEqual([{ scheduleId: active, threadId: `schedule:${active}:${agent!.id}` }]);
    const skipped = await db
      .select({ lastRunAt: agentSchedule.lastRunAt })
      .from(agentSchedule)
      .where(inArray(agentSchedule.id, [archived, detached]));
    expect(skipped).toEqual([{ lastRunAt: null }, { lastRunAt: null }]);
  });
});
