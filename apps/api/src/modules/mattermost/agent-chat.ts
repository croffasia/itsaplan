import {
  agentRun,
  aiAgent,
  db,
  mattermostAgentPost,
  mattermostAgentRun,
  mattermostThreadProject,
  project,
  projectMember,
  team,
  user,
} from '@repo/db';
import { and, eq, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import { checkPermission, readableProjectIds } from '#shared/access';
import { enqueueAgentRun, rootRunOf } from '#modules/agents/core/run-queue';
import { runRefusal } from '#modules/agents/core/run-refusal';
import { setToolCallRefusal, type ToolCall } from '#modules/agents/core/runtime/tools/route-tools';
import { onProjectEvent, type ProjectEvent } from '#modules/webhooks/emit';
import {
  getThread,
  getUser,
  MattermostError,
  patchPost,
  reply,
  type MattermostPost,
} from './client';
import type { AgentBot } from './agent-bots';
import { connectionOf } from './service';

// What a message to an agent's bot does: the person is matched to an account here by email
// address, a project both they and the agent reach is picked, and a run is queued for them.
// The bot answers in the thread with "Working on it", which the answer replaces when the run
// ends. The agent works with the rights both it and the person hold in that project.

const THREAD_CHARS = 12_000;
const ANSWER_CHARS = 15_000;

export interface IncomingPost {
  post: MattermostPost;
  // A direct message to the bot, or a post in a channel that mentions it.
  direct: boolean;
}

interface Asker {
  userId: string;
  name: string;
}

// The account with the Mattermost user's address. The address is trusted only where the
// workspace turned on matching by email, which says its server verifies addresses. A server
// may hide addresses from bots: the person is then refused, as one with no account here is.
async function askerOf(bot: AgentBot, mattermostUserId: string): Promise<Asker | null> {
  const person = await getUser(bot.server, mattermostUserId);
  if (person.is_bot || !person.email) return null;
  const [row] = await db
    .select({ userId: user.id, name: user.name })
    .from(user)
    .where(sql`lower(${user.email}) = lower(${person.email})`);
  return row ?? null;
}

interface Choice {
  id: number;
  key: string;
  name: string;
}

// The projects of the bot's workspace where the agent works and the person may read work
// items, the agent's view of a project.
async function sharedProjects(bot: AgentBot, userId: string): Promise<Choice[]> {
  const readable = new Set(await readableProjectIds(userId, [['work_items', 'read']]));
  const rows = await db
    .select({ id: project.id, key: project.key, name: project.name })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .innerJoin(projectMember, eq(projectMember.projectId, project.id))
    .innerJoin(aiAgent, eq(aiAgent.userId, projectMember.userId))
    .where(
      and(
        eq(aiAgent.id, bot.agentId),
        eq(team.workspaceId, bot.workspaceId),
        isNull(project.archivedAt),
      ),
    )
    .orderBy(project.key);
  return rows.filter((row) => readable.has(row.id));
}

// A project key the message names as a word of its own, such as "HUB".
function namedProject(message: string, choices: Choice[]): Choice | null {
  const words = new Set(message.toUpperCase().match(/[A-Z][A-Z0-9]+/g) ?? []);
  return choices.find((choice) => words.has(choice.key.toUpperCase())) ?? null;
}

async function threadProject(bot: AgentBot, rootId: string) {
  const [row] = await db
    .select({ projectId: mattermostThreadProject.projectId })
    .from(mattermostThreadProject)
    .where(
      and(
        eq(mattermostThreadProject.botId, bot.id),
        eq(mattermostThreadProject.rootPostId, rootId),
      ),
    );
  return row;
}

async function rememberProject(bot: AgentBot, rootId: string, projectId: number | null) {
  await db
    .insert(mattermostThreadProject)
    .values({ botId: bot.id, rootPostId: rootId, projectId })
    .onConflictDoUpdate({
      target: [mattermostThreadProject.botId, mattermostThreadProject.rootPostId],
      set: { projectId },
    });
}

// Whether the bot asked this thread which project to work in and waits for the answer, so a
// reply there that does not mention the bot is read.
export async function awaitsProject(bot: AgentBot, rootId: string): Promise<boolean> {
  const row = await threadProject(bot, rootId);
  return row !== undefined && row.projectId === null;
}

// The thread so far, oldest first, trimmed from the start to fit. Each post names its author.
async function threadText(bot: AgentBot, rootId: string): Promise<string> {
  const posts = await getThread(bot.server, rootId);
  const names = new Map<string, string>();
  const lines: string[] = [];
  for (const post of posts) {
    if (!names.has(post.user_id)) {
      const author = await getUser(bot.server, post.user_id).catch(() => null);
      names.set(post.user_id, author?.username ?? 'someone');
    }
    lines.push(`@${names.get(post.user_id)}: ${post.message}`);
  }
  const text = lines.join('\n\n');
  return text.length > THREAD_CHARS ? `…${text.slice(-THREAD_CHARS)}` : text;
}

// Takes the post on once: a post heard live and again when the socket catches up is answered
// by whichever comes first.
async function claimPost(bot: AgentBot, postId: string): Promise<boolean> {
  const claimed = await db
    .insert(mattermostAgentPost)
    .values({ botId: bot.id, postId })
    .onConflictDoNothing()
    .returning({ postId: mattermostAgentPost.postId });
  return claimed.length > 0;
}

// Handles one message to the bot. Every refusal is a reply in the thread, and so is a failure,
// so the person is never left without an answer.
export async function handlePost(bot: AgentBot, incoming: IncomingPost): Promise<void> {
  if (!(await claimPost(bot, incoming.post.id))) return;
  try {
    await takeOn(bot, incoming);
  } catch (error) {
    console.error(`[mattermost] @${bot.botUsername} could not take on a post:`, error);
    const { post } = incoming;
    await reply(bot.server, {
      channelId: post.channel_id,
      rootId: post.root_id || post.id,
      message: ':x: Something went wrong on my side. Please write again in a moment.',
    }).catch(() => undefined);
  }
}

async function takeOn(bot: AgentBot, incoming: IncomingPost): Promise<void> {
  const { post } = incoming;
  const rootId = post.root_id || post.id;
  const answer = (message: string) =>
    reply(bot.server, { channelId: post.channel_id, rootId, message });

  const connection = await connectionOf(bot.workspaceId);
  if (!connection?.matchByEmail) {
    await answer(
      'I can only work for people matched by email address, and this workspace has that ' +
        'turned off. An admin turns it on in the Mattermost settings of the project tracker.',
    );
    return;
  }
  const asker = await askerOf(bot, post.user_id);
  if (!asker) {
    await answer(
      'I could not find an account with your email address in the project tracker, so I ' +
        'cannot work for you. Ask an admin to invite you with the address you use here.',
    );
    return;
  }
  const choices = await sharedProjects(bot, asker.userId);
  if (choices.length === 0) {
    await answer('We share no project, so there is nothing I can work on for you.');
    return;
  }
  const kept = (await threadProject(bot, rootId))?.projectId;
  const picked =
    namedProject(post.message, choices) ??
    choices.find((choice) => choice.id === kept) ??
    (choices.length === 1 ? choices[0] : null);
  if (!picked) {
    await rememberProject(bot, rootId, null);
    await answer(
      `Which project should I work in? Reply with its key: ${choices.map((c) => c.key).join(', ')}.`,
    );
    return;
  }
  await rememberProject(bot, rootId, picked.id);

  const [agent] = await db
    .select({ teamId: aiAgent.teamId })
    .from(aiAgent)
    .where(eq(aiAgent.id, bot.agentId));
  const refused = await runRefusal({
    agentId: bot.agentId,
    teamId: agent!.teamId,
    projectId: picked.id,
    userId: asker.userId,
  });
  if (refused) {
    await answer(refused);
    return;
  }

  const thread = await threadText(bot, rootId);
  const pending = await answer(`:hourglass_flowing_sand: Working on it in ${picked.key}…`);
  const runId = await enqueueAgentRun({
    agentId: bot.agentId,
    projectId: picked.id,
    issueId: null,
    sourceActivityId: null,
    requestedByUserId: asker.userId,
    startedByUserId: asker.userId,
    trigger: 'chat_channel',
    prompt:
      `${asker.name} wrote to you on Mattermost${incoming.direct ? ' in a direct message' : ''}.` +
      ` You work in project ${picked.key} (${picked.name}).\n\n## The conversation\n\n${thread}`,
    // One conversation per thread, person and project, so a follow-up recalls what was said
    // and never another person's or project's work.
    conversation: {
      id: `mattermost:${bot.id}:${rootId}:${asker.userId}:${picked.id}`,
      continues: true,
    },
  });
  await db.insert(mattermostAgentRun).values({
    runId,
    botId: bot.id,
    channelId: post.channel_id,
    rootPostId: rootId,
    replyPostId: pending.id,
  });
}

// Replaces "Working on it" with the answer, or with why there is none. A run whose answer
// could not be posted is posted again by `postMissedAnswers`.
async function onRunFinished(event: ProjectEvent): Promise<void> {
  if (event.type !== 'agent_run.finished') return;
  const runs = (await event.load()) as { id: number }[];
  await postAnswers(runs.map((run) => run.id));
}

async function postAnswers(runIds: number[]): Promise<void> {
  if (runIds.length === 0) return;
  const rows = await db
    .select({
      runId: mattermostAgentRun.runId,
      replyPostId: mattermostAgentRun.replyPostId,
      botId: mattermostAgentRun.botId,
      status: agentRun.status,
      output: agentRun.output,
      error: agentRun.lastError,
    })
    .from(mattermostAgentRun)
    .innerJoin(agentRun, eq(agentRun.id, mattermostAgentRun.runId))
    .where(
      and(
        inArray(mattermostAgentRun.runId, runIds),
        isNull(mattermostAgentRun.answeredAt),
        ne(agentRun.status, 'pending'),
      ),
    );
  for (const row of rows) {
    const bot = await botById(row.botId);
    if (!bot) continue;
    try {
      // A reply someone deleted, or one the bot may no longer change, is given up on.
      await patchPost(bot.server, row.replyPostId, answerText(row)).catch((error: unknown) => {
        if (!(error instanceof MattermostError && error.status >= 400 && error.status < 500))
          throw error;
      });
      await db
        .update(mattermostAgentRun)
        .set({ answeredAt: new Date() })
        .where(eq(mattermostAgentRun.runId, row.runId));
    } catch (error) {
      console.error('[mattermost] could not post an agent answer:', error);
    }
  }
}

// The posts taken on before the catch-up window cannot come back, so their claims go.
export async function forgetOldPosts(): Promise<void> {
  await db
    .delete(mattermostAgentPost)
    .where(lt(mattermostAgentPost.createdAt, sql`now() - interval '1 day'`));
}

// The answers of finished runs that never reached their thread, oldest first.
export async function postMissedAnswers(): Promise<void> {
  const rows = await db
    .select({ runId: mattermostAgentRun.runId })
    .from(mattermostAgentRun)
    .innerJoin(agentRun, eq(agentRun.id, mattermostAgentRun.runId))
    .where(and(isNull(mattermostAgentRun.answeredAt), ne(agentRun.status, 'pending')))
    .orderBy(mattermostAgentRun.runId)
    .limit(100);
  await postAnswers(rows.map((row) => row.runId));
}

function answerText(run: { status: string; output: string | null; error: string | null }) {
  if (run.status === 'success') {
    const text = run.output?.trim() || 'Done.';
    return text.length > ANSWER_CHARS ? `${text.slice(0, ANSWER_CHARS)}…` : text;
  }
  if (run.status === 'canceled') return 'The run was stopped.';
  return `:x: I could not finish: ${run.error ?? 'the run failed'}`;
}

let botById: (id: number) => Promise<AgentBot | null> = async () => null;

// What the person may not do in the project, the agent may not do for them either. Reads have
// no permission of their own beyond the project, which the person reaches.
async function personMayCall(call: ToolCall): Promise<string | null> {
  if (!call.work.runId || !call.permission || !call.work.initiator) return null;
  // A run another agent queued for the work keeps the initiator, so the chain's first run
  // says whether the work came from chat.
  const [root] = await db
    .select({ trigger: agentRun.trigger })
    .from(agentRun)
    .where(eq(agentRun.id, rootRunOf(call.work.runId)!));
  if (root?.trigger !== 'chat_channel') return null;
  const [resource, action] = call.permission;
  const allowed = await checkPermission(
    call.projectId,
    { id: call.work.initiator },
    resource,
    action,
  );
  return allowed ? null : `The person you work for may not ${action} ${resource} in this project`;
}

let installed: (() => void) | null = null;

export function installAgentChat(findBot: (id: number) => Promise<AgentBot | null>): void {
  botById = findBot;
  setToolCallRefusal(personMayCall);
  installed ??= onProjectEvent(onRunFinished);
}

export function removeAgentChat(): void {
  setToolCallRefusal();
  installed?.();
  installed = null;
}
