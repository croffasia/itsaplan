import { isCalendarDay } from './schemas';

// Shared helpers for the planner API (projects, issues, and their dependent
// entities). Each feature folder under modules/ holds a service.ts (Drizzle data
// access) and an index.ts (Elysia routes) that exposes it over HTTP.

// An error carrying an HTTP status. Services and routes throw it. The planner
// plugin's onError maps it to a { error } JSON response with that status.
//
// `code` names the failure for a caller that has to branch on it rather than show
// the message — an agent moving issues without a human watching. Most failures
// leave it unset: the status and the message are enough to render. `details` adds
// fields to the body for a client that shows more than the message.
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public headers?: Record<string, string>,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

// A timestamptz column comes back from Drizzle as a JS Date; callers return it
// as an ISO string. `date` columns come back as raw 'YYYY-MM-DD' strings
// (Drizzle's default mode for date), so no timezone is ever applied to them.
export const iso = (value: Date): string => value.toISOString();

// Whether a share link with this expiry still works: no expiry, or one still ahead.
// Issues, views, documents and the share module all read a link's state through it.
export const shareLive = (expiresAt: Date | null): boolean =>
  expiresAt === null || expiresAt.getTime() > Date.now();

// A timestamp from a query string. Empty means not set: a tool-calling model fills
// optional fields with "".
export function instantParam(name: string, value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) throw new HttpError(400, `${name} is not a valid ISO timestamp`);
  return at;
}

// A calendar day from a query string. Empty means not set, as in instantParam.
export function dayParam(name: string, value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (!isCalendarDay(value)) throw new HttpError(400, `${name} is not a valid YYYY-MM-DD date`);
  return value;
}

// The items grouped by `key`, each group in the order of the items.
export function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = out.get(k);
    if (group) group.push(item);
    else out.set(k, [item]);
  }
  return out;
}

// numeric columns come back as strings; coerce to a JS number.
export const num = (value: unknown): number => (value == null ? 0 : Number(value));

// The same coercion for a nullable numeric column, where null is a value.
export const numOrNull = (value: string | null): number | null =>
  value == null ? null : Number(value);

// The largest value of a Postgres integer column. Postgres refuses a larger parameter
// for one (22003), and no row holds it.
export const PG_INT_MAX = 2_147_483_647;

// The term with its LIKE wildcards escaped, so a query with a % in it looks for that
// character.
export function escapeLike(term: string): string {
  return term.replace(/([\\%_])/g, '\\$1');
}

// The ILIKE pattern for a term anywhere in the text.
export function likePattern(term: string): string {
  return `%${escapeLike(term)}%`;
}

// Postgres holds no NUL character, in text (22021) or in jsonb (22P05), and jsonb holds no
// half of a UTF-16 surrogate pair. A runner forwards what its command printed, and a model
// or a tool returns what it likes: either would fail the write on every retry of the batch.
// Each one becomes U+FFFD, in any string or object key at any depth.
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

export function storable<T>(value: T): T {
  if (typeof value === 'string') {
    return value.replaceAll('\u0000', '\uFFFD').replace(LONE_SURROGATE, '\uFFFD') as T;
  }
  if (Array.isArray(value)) return value.map(storable) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [storable(key), storable(item)]),
    ) as T;
  }
  return value;
}

// The Postgres SQLSTATE of a driver error. Drizzle wraps the driver error in a
// DrizzleQueryError with the original as `.cause`, so the code may be one level
// down; unwrap the cause chain to find it.
export function pgErrorCode(err: unknown): string | undefined {
  let current: unknown = err;
  for (let depth = 0; current && typeof current === 'object' && depth < 5; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

// Maps a Postgres unique_violation (a duplicate name on a UNIQUE constraint) to
// a clean 409, so the UI shows "already exists" instead of an opaque 500. Any
// other error is rethrown unchanged.
export function rethrowDuplicate(err: unknown, what: string): never {
  if (pgErrorCode(err) === '23505') {
    const article = /^[aeiou]/i.test(what) ? 'An' : 'A';
    throw new HttpError(409, `${article} ${what} with this name already exists.`);
  }
  throw err;
}

interface UnionSchema {
  type?: string;
  const?: unknown;
  anyOf?: UnionSchema[];
}

interface ValidationFault {
  summary?: string;
  schema?: UnionSchema;
}

const unionValues = ({ anyOf, type, const: value }: UnionSchema): unknown[] =>
  anyOf ? anyOf.flatMap(unionValues) : [type === 'null' ? null : value];

// Elysia names the members of a union by their type: "should be one of: 'string', 'string'".
// A union of literals is answered with their values.
function validationSummary(fault: ValidationFault): string | undefined {
  const values = unionValues(fault.schema ?? {});
  if (values.includes(undefined)) return fault.summary;
  const listed = values.map((value) => JSON.stringify(value)).join(', ');
  return fault.summary?.replace(/(?<=should be one of: ).*/, () => listed);
}

// The status and the { error } body the planner answers an error with. `code` is the
// one Elysia hands to onError.
export function errorAnswer(
  code: unknown,
  error: unknown,
): { status: number; body: { error: string; code?: string } & Record<string, unknown> } {
  if (error instanceof HttpError) {
    const body = error.code ? { error: error.message, code: error.code } : { error: error.message };
    return { status: error.status, body: { ...error.details, ...body } };
  }
  if (code === 'VALIDATION') {
    // The validator's first message is enough for the UI; the full report is
    // large JSON that the client would just show verbatim.
    const [first] = (error as { all?: ValidationFault[] }).all ?? [];
    const summary = first && validationSummary(first);
    return { status: 400, body: { error: summary ?? 'Invalid request body' } };
  }
  if (code === 'PARSE') return { status: 400, body: { error: 'Invalid request body' } };
  if (code === 'NOT_FOUND') return { status: 404, body: { error: 'Not found' } };
  const pgCode = pgErrorCode(error);
  if (pgCode === '23505') {
    return { status: 409, body: { error: 'A record with this name already exists.' } };
  }
  // A number from the request that an integer column cannot hold, such as an id past
  // PG_INT_MAX: most id schemas leave the size open.
  if (pgCode === '22003') return { status: 400, body: { error: 'A number is out of range' } };
  // drizzle puts the failed statement and its parameters in the message, and the public
  // routes would hand that to anyone.
  return { status: 500, body: { error: 'Internal server error' } };
}
