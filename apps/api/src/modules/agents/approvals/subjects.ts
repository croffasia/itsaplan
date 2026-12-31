import { assertSubtasksChosen } from '#modules/issues/subtasks';
import { approvalExtension } from './extension';
import { contentsOfMany, issueNames, selectedIssues } from './issues';
import { argumentNames, reachedProjects } from './refs';
import { ruleActionFor } from './rules';
import { SUBJECT_SOURCES } from './subject-sources';

// What an action changes, read when the agent calls it, so a person sees the object itself and
// what goes with it, and still reads it after it is deleted.

// Something that belongs to the object. `stays` marks what outlives it.
export interface SubjectContent {
  of: string;
  count: number;
  stays?: boolean;
  // How many of them only the readers of internal comments see.
  internal?: number;
}

type SubjectState = { name: string; type: string; color: string };
type SubjectPerson = { id: string; name: string; image: string | null };

export interface SubjectSubtask {
  id: number;
  name: string;
  key: string;
  state: SubjectState;
  person: SubjectPerson | null;
  priority: string | null;
}

export interface SubjectCard {
  // Null for an object the action creates.
  id: number | string | null;
  name: string;
  // The project a page belongs to, null for one of a team or of the workspace.
  projectId?: number | null;
  key?: string;
  state?: SubjectState;
  color?: string;
  icon?: string | null;
  // The first lines of what is written in it.
  text?: string;
  person?: SubjectPerson | null;
  // Where it is: the work item of a comment, the page a document is under.
  place?: string;
  priority?: string | null;
  start?: string | null;
  end?: string | null;
  progress?: { completed: number; canceled: number; total: number };
  minutes?: number;
  bytes?: number;
  isOwner?: boolean;
  contents?: SubjectContent[];
  // The first subtasks right under an issue that is deleted or archived.
  subtasks?: SubjectSubtask[];
  // The notes of a canvas: x, y, width, height and color of each.
  notes?: [number, number, number, number, string][];
  noteChanges?: NoteChange[];
}

// What a call does to the notes of a canvas, with the first texts, and to the lines between them.
// Moving a note is not told.
export interface NoteChange {
  kind: 'added' | 'changed' | 'removed' | 'linked' | 'unlinked';
  count: number;
  texts: string[];
}

export type SubjectEffect = 'create' | 'change' | 'archive' | 'delete';

export interface ApprovalSubject {
  kind: string;
  effect: SubjectEffect;
  cards: SubjectCard[];
  // More than there are cards for an action on many objects. `others` names the rest, and
  // `contents` is what belongs to all of them.
  total: number;
  others?: string[];
  contents?: SubjectContent[];
  // The arguments the cards already tell, and those that change nothing.
  covers: string[];
  // What the arguments change, by argument, and the names of what those values point at.
  before: Record<string, unknown>;
  beforeRefs: Record<string, string>;
}

// The agent that calls, and the projects its work is bound to, if it is.
export interface Caller {
  userId: string;
  teamId: number;
  boundProjectIds: number[] | null;
}

export interface SubjectReach {
  userId: string;
  teamId: number;
  // The projects the agent reaches in this work.
  projects: number[];
  // The project of the call.
  projectId: number | null;
}

export interface LoadedSubject {
  card: SubjectCard;
  // Overrides the source's default kind when one route spans several object types (trash).
  kind?: string;
  // What the object holds now, under the names the arguments have.
  values?: Record<string, unknown>;
}

export interface SubjectSource {
  kind: string;
  load: (
    ids: (number | string)[],
    reach: SubjectReach,
    args: Record<string, unknown>,
    effect: SubjectEffect,
  ) => PromiseLike<LoadedSubject[]>;
}

const SHOWN = 5;

const SCOPE = /^\/(?:projects|teams|workspaces)\/:\w+(?=\/|$)/;

// The object of a route is the first one its address names after the scope: the issue of
// `/issues/:issueId/watchers/:userId`. A comment or a file of a page is an object of its own.
export function addressed(path: string): { place: string; argument?: string } | null {
  const own = path.match(/^\/documents\/:documentId\/(comments|assets)\/:(\w+)/);
  if (own) return { place: `documents/${own[1]}`, argument: own[2] };
  const rest = path.replace(SCOPE, '');
  if (rest === '') return { place: 'projects' };
  const trash = rest.match(/^\/trash\/:kind\/:(\w+)/);
  if (trash) return { place: 'trash', argument: trash[1] };
  const [, place, argument] = rest.match(/^\/([\w-]+(?:\/items)?)(?:\/:(\w+))?/) ?? [];
  return place ? { place, argument } : null;
}

const effectOf = (action: string): SubjectEffect => {
  if (/(^|_)(?:delete|purge)_|^remove_member$/.test(action)) return 'delete';
  if (/(^|_)archive_/.test(action)) return 'archive';
  return /^create_/.test(action) ? 'create' : 'change';
};

// The arguments a person has no use for, or reads in the consequences the card lists, and the
// place in the address of the action.
const toldBy = (path: string): string[] => {
  const scope = path.match(SCOPE)?.[0].split(':')[1];
  return [
    // In an address it says which version the action takes.
    ...(path.includes('/:version') ? [] : ['version']),
    'subtasks',
    'issueCount',
    ...(scope ? [scope] : []),
  ];
};

const isBlank = (value: unknown) =>
  value === null || value === '' || (Array.isArray(value) && value.length === 0);

const LONG_TEXT = 20_000;

const cut = (value: unknown) =>
  typeof value === 'string' && value.length > LONG_TEXT ? `${value.slice(0, LONG_TEXT)}…` : value;

export async function subjectOf(
  tool: { name: string; path: string },
  args: Record<string, unknown>,
  caller: Caller,
  projectId: number | null,
): Promise<ApprovalSubject | null> {
  const address = addressed(tool.path);
  const source = address && { ...SUBJECT_SOURCES, ...approvalExtension().subjects }[address.place];
  if (!address || !source) return null;
  const effect = effectOf(ruleActionFor(tool.name));
  const subject = { kind: source.kind, effect };

  const many =
    projectId != null && address.place === 'issues' && Array.isArray(args.ids ?? args.keys)
      ? await selectedIssues(projectId, args)
      : null;
  let ids: (number | string)[] = many ?? [];
  if (address.argument) ids = [args[address.argument] as number | string];
  else if (address.place === 'projects' && effect !== 'create' && projectId != null) {
    ids = [projectId];
  }
  if (ids.length === 0) {
    const key = ['title', 'name', 'email', 'url'].find((one) => typeof args[one] === 'string');
    if (effect !== 'create' || !key) return null;
    const color = typeof args.color === 'string' ? args.color : undefined;
    return {
      ...subject,
      cards: [{ id: null, name: args[key] as string, color }],
      total: 1,
      covers: [...toldBy(tool.path), key, 'color'],
      before: {},
      beforeRefs: {},
    };
  }

  const isLeaving = effect === 'delete' || effect === 'archive';
  // Nobody is asked to approve what the api would then refuse.
  if (address.place === 'issues' && isLeaving && projectId != null) {
    await assertSubtasksChosen(projectId, ids as number[], args.subtasks);
  }
  const reach = { ...caller, projects: await reachedProjects(caller), projectId };
  const found = await source.load(ids.slice(0, SHOWN), reach, args, effect);
  if (found.length === 0) return null;
  const values = many ? {} : (found[0].values ?? {});
  const before: Record<string, unknown> = {};
  const covers = toldBy(tool.path);
  if (address.argument) covers.push(address.argument);
  if (address.place === 'trash') covers.push('kind');
  if (many) covers.push('ids', 'keys');
  if (effect === 'delete') covers.push('mode');
  if (address.place.startsWith('documents/')) covers.push('documentId');
  for (const [key, value] of Object.entries(args)) {
    if (covers.includes(key) || !(key in values)) continue;
    const isSame =
      JSON.stringify(values[key]) === JSON.stringify(value) ||
      (isBlank(values[key]) && isBlank(value));
    if (isSame) covers.push(key);
    else before[key] = cut(values[key]);
  }
  const kind = found[0].kind ?? subject.kind;
  return {
    ...subject,
    kind,
    cards: found.map(({ card }) => card),
    total: ids.length,
    ...(many && {
      others: await issueNames(many.slice(SHOWN)),
      contents: await contentsOfMany(many, args.subtasks),
    }),
    covers,
    before,
    beforeRefs: await argumentNames(before, caller, kind),
  };
}
