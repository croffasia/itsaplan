import { aiAgent, db, issueActivity, projectMember, team, user } from '@repo/db';
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { getAgentInProject, type AiAgentRow } from '#modules/agents/core/service';
import { askModel } from '#modules/agents/core/runtime/index';
import { getIssue } from '#modules/issues/service';
import { getProjectById } from '#modules/projects/service';

// A thread longer than this keeps its first comment, which usually states the problem,
// and its most recent ones, so a long thread does not run past the model's context.
const MAX_THREAD_CHARS = 60_000;
const COMMENT_CHARS = 4_000;

const INSTRUCTIONS = `You summarise the comment thread of an issue for a member of the team who has not read it.
Answer in Markdown, in the language most of the comments are written in, with these sections and nothing else:

**Decision so far** — what the thread agreed on, or "None yet."
**Open questions** — a short list, or "None."
**Waiting on** — who has to do or answer what, by the names used in the thread, or "Nobody."

Use only what the comments say. Do not invent names, dates or decisions. Keep the whole answer under 200 words.`;

// The agent that answers: the first of the team's default agents that can, then any internal
// agent working in the project with a model set. One that cannot run gives the reason the
// caller sees, so a team knows what to set up.
async function summaryAgent(projectId: number, teamId: number): Promise<AiAgentRow> {
  const [row] = await db
    .select({ defaults: team.defaultAgentIds })
    .from(team)
    .where(eq(team.id, teamId));
  const others = await db
    .select({ id: aiAgent.id })
    .from(aiAgent)
    .innerJoin(projectMember, eq(projectMember.userId, aiAgent.userId))
    .where(
      and(
        eq(projectMember.projectId, projectId),
        eq(aiAgent.kind, 'internal'),
        isNotNull(aiAgent.modelCredentialId),
      ),
    )
    .orderBy(asc(aiAgent.id));
  const ids = [...new Set([...(row?.defaults ?? []), ...others.map((other) => other.id)])];
  for (const id of ids) {
    const agent = await getAgentInProject(id, projectId);
    if (agent?.kind === 'internal' && agent.modelCredentialId != null) return agent;
  }
  throw new HttpError(
    409,
    'No internal agent with an AI provider works in this project',
    'no_summary_agent',
  );
}

async function threadText(issueId: number): Promise<string> {
  const rows = await db
    .select({ author: user.name, actorName: issueActivity.actorName, body: issueActivity.body })
    .from(issueActivity)
    .leftJoin(user, eq(user.id, issueActivity.actorUserId))
    .where(
      and(
        eq(issueActivity.issueId, issueId),
        eq(issueActivity.kind, 'comment'),
        sql`coalesce(${issueActivity.body}, '') <> ''`,
      ),
    )
    .orderBy(asc(issueActivity.createdAt), asc(issueActivity.id));
  const comments = rows.map(
    (row) => `${row.author ?? row.actorName ?? 'Someone'}: ${row.body!.slice(0, COMMENT_CHARS)}`,
  );
  const [first, ...rest] = comments;
  if (first === undefined) throw new HttpError(400, 'The issue has no comments to summarise');
  const recent: string[] = [];
  let length = first.length;
  for (let i = rest.length - 1; i >= 0; i--) {
    length += rest[i]!.length + 2;
    if (length > MAX_THREAD_CHARS && recent.length > 0) break;
    recent.unshift(rest[i]!);
  }
  return [first, ...recent].join('\n\n');
}

export async function summarizeThread(
  issueId: number,
  projectId: number,
  userId: string,
): Promise<{ summary: string; agentName: string }> {
  const [issue, project] = await Promise.all([getIssue(issueId), getProjectById(projectId)]);
  if (!issue || !project) throw new HttpError(404, 'Issue not found');
  const thread = await threadText(issueId);
  const agent = await summaryAgent(projectId, project.teamId);
  const summary = await askModel(agent, projectId, {
    instructions: INSTRUCTIONS,
    prompt: `Issue ${issue.identifier}: ${issue.title}\n\nComments, oldest first:\n\n${thread}`,
    userId,
    trigger: 'summary',
  });
  if (!summary) throw new HttpError(502, 'The model returned no summary');
  return { summary, agentName: agent.name };
}
