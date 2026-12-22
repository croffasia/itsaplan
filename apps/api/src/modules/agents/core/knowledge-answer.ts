import { assertPermission, requireUser } from '#shared/access';
import type { SessionUser } from '#shared/auth-context';
import { HttpError } from '#shared/lib';
import { getDocument, listDocuments } from '#modules/documents/service';
import { projectSpace } from '#modules/documents/space';
import type { ProjectRow } from '#modules/projects/service';
import { getAgentInProject, assertChatEnabled, listAgents } from './service';
import { runRefusal } from './run-refusal';
import { assertKnowledgeModelAvailable, runKnowledgeModel } from './runtime';

const MAX_DOCUMENTS = 10;
const MAX_CONTEXT_LENGTH = 50_000;
const noAnswer = { status: 'no_answer' as const, answer: null, sources: [] };

function rateLimit(error: unknown): HttpError | undefined {
  if (!error || typeof error !== 'object' || !('statusCode' in error) || error.statusCode !== 429)
    return;
  const headers =
    'responseHeaders' in error && error.responseHeaders && typeof error.responseHeaders === 'object'
      ? (error.responseHeaders as Record<string, unknown>)
      : {};
  const retry = headers['retry-after'];
  const safe =
    typeof retry === 'string' &&
    (/^\d{1,6}$/.test(retry) ||
      (/^[A-Za-z0-9,:\- ]{1,64}$/.test(retry) && Number.isFinite(Date.parse(retry))));
  return new HttpError(
    429,
    'Knowledge model rate limit reached',
    undefined,
    safe ? { 'Retry-After': retry } : undefined,
  );
}

export async function listKnowledgeAgents(project: ProjectRow, user: SessionUser | null) {
  requireUser(user);
  await assertPermission(project.id, user, 'documents', 'read');
  const agents = await listAgents(project.teamId, project.id);
  if (agents.length > 100) throw new HttpError(503, 'Too many project agents');
  const eligible = await Promise.all(
    agents.map(async (agent) => {
      if (agent.kind !== 'internal' || !agent.chatEnabled) return null;
      try {
        await assertKnowledgeModelAvailable(agent);
      } catch (error) {
        if (error instanceof HttpError && error.status === 400) return null;
        throw new HttpError(503, 'Agent eligibility is unavailable');
      }
      return { id: agent.id, name: agent.name };
    }),
  );
  return { items: eligible.filter((agent): agent is NonNullable<typeof agent> => agent !== null) };
}

export async function knowledgeAnswerWithDeadline(
  project: ProjectRow,
  agentId: number,
  user: SessionUser | null,
  question: string,
  requestSignal: AbortSignal,
) {
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(60_000)]);
  let onAbort: (() => void) | undefined;
  const deadline = new Promise<never>((_, reject) => {
    onAbort = () => reject(new HttpError(504, 'Knowledge answer timed out'));
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([
      knowledgeAnswer(project, agentId, user, question, signal),
      deadline,
    ]);
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

export async function knowledgeAnswer(
  project: ProjectRow,
  agentId: number,
  user: SessionUser | null,
  rawQuestion: string,
  signal: AbortSignal,
) {
  const caller = requireUser(user);
  const question = rawQuestion.trim();
  if (!question || Array.from(question).length > 2000) throw new HttpError(400, 'Invalid question');
  await assertPermission(project.id, user, 'documents', 'read');
  const agent = await getAgentInProject(agentId, project.id);
  if (!agent) throw new HttpError(404, 'Agent not found');
  if (agent.kind !== 'internal')
    throw new HttpError(400, 'Only internal agents support knowledge answers');
  assertChatEnabled(agent);
  try {
    await assertKnowledgeModelAvailable(agent);
  } catch (error) {
    const limited = rateLimit(error);
    if (limited && !signal.aborted) throw limited;
    throw new HttpError(503, 'Agent model is unavailable');
  }
  const refused = await runRefusal({
    agentId: agent.id,
    teamId: agent.teamId,
    projectId: project.id,
    userId: caller.id,
  });
  if (refused) throw new HttpError(403, 'Agent is unavailable');

  const terms = [...new Set(question.match(/[\p{L}\p{N}]{2,}/gu) ?? [])]
    .sort((a, b) => b.length - a.length)
    .slice(0, 3);
  if (!terms.length) throw new HttpError(400, 'Question needs a searchable word');
  const space = projectSpace(project);
  const matches = await Promise.all(
    terms.map((q) =>
      listDocuments([space], caller.id, {
        q,
        publicOnly: true,
        limit: MAX_DOCUMENTS + 1,
        includeFavorites: false,
      }),
    ),
  );
  const candidates = [
    ...new Map(
      matches
        .flat()
        .filter(
          (page) => !page.isPrivate && page.visibility === 'public' && page.archivedAt === null,
        )
        .map((page) => [page.id, page]),
    ).values(),
  ];
  if (candidates.length > MAX_DOCUMENTS) throw new HttpError(503, 'Too many matching documents');
  if (!candidates.length) return noAnswer;

  const documents = await Promise.all(
    candidates.map((page) => getDocument(space, page.id, caller.id)),
  );
  if (
    documents.some(
      (doc) => !doc || doc.isPrivate || doc.visibility !== 'public' || doc.archivedAt !== null,
    )
  ) {
    throw new HttpError(409, 'A source changed; try again');
  }
  const eligible = documents.filter((doc): doc is NonNullable<typeof doc> => doc !== null);
  if (
    eligible.some((doc) => doc.content.includes('data-document-block=')) ||
    eligible.reduce((sum, doc) => sum + doc.content.length, 0) > MAX_CONTEXT_LENGTH
  ) {
    throw new HttpError(503, 'Knowledge sources exceed the supported limit');
  }
  if (signal.aborted) throw new HttpError(504, 'Knowledge answer timed out');
  let text: string;
  try {
    text = await runKnowledgeModel(
      agent,
      JSON.stringify({
        question,
        documents: eligible.map((doc) => ({
          documentId: doc.id,
          title: doc.title,
          content: doc.content,
        })),
      }),
      signal,
      project.id,
      caller.id,
    );
  } catch (error) {
    const limited = rateLimit(error);
    if (limited && !signal.aborted) throw limited;
    throw new HttpError(
      signal.aborted ? 504 : 502,
      signal.aborted ? 'Knowledge answer timed out' : 'Knowledge answer unavailable',
    );
  }
  let output: unknown;
  try {
    output = JSON.parse(text);
  } catch {
    throw new HttpError(422, 'Knowledge answer could not be verified');
  }
  if (!output || typeof output !== 'object' || Array.isArray(output))
    throw new HttpError(422, 'Knowledge answer could not be verified');
  const result = output as Record<string, unknown>;
  if (result.noAnswer === true) return noAnswer;
  if (
    !Number.isSafeInteger(result.documentId) ||
    typeof result.excerpt !== 'string' ||
    !result.excerpt.trim() ||
    result.excerpt.length > 10_000
  ) {
    throw new HttpError(422, 'Knowledge answer could not be verified');
  }
  const source = eligible.find((doc) => doc.id === result.documentId);
  if (!source || !source.content.includes(result.excerpt))
    throw new HttpError(422, 'Knowledge answer could not be verified');
  await assertPermission(project.id, user, 'ai_agents', 'read');
  const currentProject = await assertPermission(project.id, user, 'documents', 'read');
  if (
    currentProject.workspaceId !== project.workspaceId ||
    currentProject.teamId !== project.teamId
  ) {
    throw new HttpError(409, 'The project changed; try again');
  }
  const current = await getDocument(space, source.id, caller.id);
  if (
    !current ||
    current.isPrivate ||
    current.visibility !== 'public' ||
    current.archivedAt !== null ||
    current.version !== source.version ||
    !current.content.includes(result.excerpt)
  ) {
    throw new HttpError(409, 'A source changed; try again');
  }
  if (!current.title.trim()) throw new HttpError(422, 'Knowledge source has no title');
  const path = [
    currentProject.workspaceSlug,
    currentProject.teamRef,
    currentProject.key,
    'docs',
    String(current.id),
  ]
    .map(encodeURIComponent)
    .join('/');
  return {
    status: 'answer' as const,
    answer: result.excerpt,
    sources: [
      { documentId: current.id, title: current.title, excerpt: result.excerpt, path: `/${path}` },
    ],
  };
}
