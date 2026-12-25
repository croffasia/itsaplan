import type { AgentApproval, ApprovalSubjectCard } from '@/lib/api/endpoints/agentApprovals';
import {
  dashboardPath,
  documentPath,
  homeCyclePath,
  homeInitiativePath,
  issuePath,
  notePath,
  projectPath,
  viewPath,
} from './paths';

export const APPROVAL_TABS = ['mine', 'open', 'decided'] as const;
export type ApprovalTab = (typeof APPROVAL_TABS)[number];

const SHORT = 120;

// The arguments that say what an action is about, best first: the object it changes, then the
// name it gives a new one.
const SUBJECTS = ['issueId', 'documentId', 'initiativeId', 'title', 'name', 'subject'];

// What the action is about, in a line: its objects, else one of SUBJECTS, else the first thing its
// arguments point at by id, else the first short text sent with it.
export function approvalSubject({
  args,
  refs,
  subject,
}: Pick<AgentApproval, 'args' | 'refs' | 'subject'>): string {
  if (subject) {
    const [first] = subject.cards;
    const name = [first.key, first.name].filter(Boolean).join(' ');
    return subject.total > 1 ? `${name} +${subject.total - 1}` : name;
  }
  const text = (key: string) => {
    const value = args[key];
    if (refs[key]) return refs[key];
    return typeof value === 'string' && value.length <= SHORT ? value : '';
  };
  const keys = Object.keys(args);
  const key =
    SUBJECTS.find((one) => one in args && text(one)) ??
    keys.find((one) => refs[one]) ??
    keys.find(text);
  return key ? text(key) : '';
}

export function approvalLine(
  approval: Pick<AgentApproval, 'title' | 'args' | 'refs' | 'subject'>,
): string {
  const subject = approvalSubject(approval);
  return subject ? `${approval.title}: ${subject}` : approval.title;
}

// The page of the work item a request is about, null for one about none.
export function approvalIssuePath(
  ws: string,
  { issue, project }: Pick<AgentApproval, 'issue' | 'project'>,
): string | null {
  if (!issue || !project) return null;
  return issuePath(ws, project.ref, Number(issue.identifier.split('-').at(-1)));
}

// The loaded requests the person can open, of those a page lists.
export const openableApprovals = (data: { pages: { items: AgentApproval[] }[] } | undefined) =>
  (data?.pages ?? []).flatMap(({ items }) => items).filter(({ canOpen }) => canOpen);

// The objects known by a person's face.
export const isPersonal = (kind: string) => ['comment', 'member', 'agent'].includes(kind);

// The page of an object, null for one that has none or is no longer there.
export function approvalSubjectPath(
  ws: string,
  { subject, project, status, failed }: AgentApproval,
  { id, key, projectId }: ApprovalSubjectCard,
): string | null {
  const isGone = subject?.effect === 'delete' && status === 'approved' && !failed;
  if (typeof id !== 'number' || isGone) return null;
  if (subject?.kind === 'initiative') return homeInitiativePath(ws, id);
  if (subject?.kind === 'cycle') return homeCyclePath(ws, id);
  if (!project) return null;
  switch (subject?.kind) {
    case 'issue':
      return issuePath(ws, project.ref, Number(key?.split('-').at(-1)));
    case 'document':
      return projectId === project.id ? documentPath(ws, project.ref, id) : null;
    case 'noteBoard':
      return notePath(ws, project.ref, id);
    case 'dashboard':
      return dashboardPath(ws, project.ref, id);
    case 'view':
      return viewPath(ws, project.ref, id);
    case 'project':
      return projectPath(ws, project.ref);
    default:
      return null;
  }
}

export const isBlank = (value: unknown) =>
  value === null || value === '' || (Array.isArray(value) && value.length === 0);

// The arguments that hold the whole of a message, so its text needs no name over it.
const MESSAGES = ['body', 'content', 'message', 'text'];

// The arguments that say nothing to a person: the project stands beside the request, and a position
// is a number of the app's own.
const TECHNICAL = ['projectKey', 'position'];

// The arguments of an action, parted into short values and texts to read. What the cards of its
// objects tell is left out, and so is the work item the request is about, unless nothing else is
// left.
export function approvalContent({
  args,
  refs,
  issue,
  subject,
}: Pick<AgentApproval, 'args' | 'refs' | 'issue' | 'subject'>) {
  const given = Object.entries(args).filter(
    ([key, value]) =>
      !TECHNICAL.includes(key) &&
      !subject?.covers.includes(key) &&
      // A change that takes a value away sends it blank.
      (!isBlank(value) || subject?.effect === 'change'),
  );
  const rest = given.filter(([key, value]) => key !== 'issueId' || value !== issue?.id);
  const facts: [string, unknown][] = [];
  const texts: { key: string; text: string; named: boolean }[] = [];
  for (const [key, value] of rest.length > 0 ? rest : given) {
    const isMessage = MESSAGES.includes(key);
    const text = isBlank(value) ? '' : value;
    // A text taken away is told as one by what it was.
    const sample = text || subject?.before[key];
    const isText =
      typeof text === 'string' &&
      typeof sample === 'string' &&
      !refs[key] &&
      (isMessage || sample.length > SHORT || sample.includes('\n'));
    if (isText) texts.push({ key, text, named: !isMessage });
    else facts.push([key, value]);
  }
  return { facts, texts };
}

// What Markdown leaves out of a page: tags and comments, link definitions and titles, and the words
// after the language of a code block.
const HIDDEN = [
  /<[a-z!/?]/i,
  /\[[^\]]+\]:/,
  /\]\(\s*\S+\s+["'(]/,
  /^[ \t>]*(`{3,}|~{3,})[ \t]*\S+[ \t]+\S/m,
];

export const hidesText = (markdown: string) => HIDDEN.some((one) => one.test(markdown));

// `targetDate` as "Target date" and `issueId` as "Issue": the api names arguments for a program.
export function argumentLabel(name: string): string {
  const words = name
    .replace(/Id(s?)$/, '$1')
    .replace(/_/g, ' ')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Why an approved action failed: the message of the api's error, else the answer as it came.
export function failureText(result: string): string {
  try {
    const { error } = JSON.parse(result);
    return typeof error === 'string' ? error : result;
  } catch {
    return result;
  }
}

// The request a tool call's answer names, in the shape the api refuses a held call with. The
// answer may be JSON inside JSON, so it is not parsed.
export function approvalIdOf(result: string | undefined): number | null {
  if (!result?.includes('needs_approval')) return null;
  const id = result.match(/approvalId\\*"\s*:\s*(\d+)/)?.[1];
  return id ? Number(id) : null;
}
