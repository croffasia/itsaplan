import { pinnedFetch } from '@repo/net';
import {
  MAX_SOURCE_RESPONSE_BYTES,
  SourceRateLimitedError,
  type AttachmentDownload,
  type ImportLog,
  type Page,
  type SourceProject,
  type SourceReader,
} from './reader';
import type {
  CanonicalState,
  CanonicalStateCategory,
  CanonicalLabel,
  CanonicalCycle,
  CanonicalCustomField,
  CanonicalChecklist,
  CanonicalIssue,
  CanonicalRelation,
  CanonicalComment,
  CanonicalAttachment,
} from './canonical';
import { dayIn } from './source-day';

// The concrete SourceReader for Plane (docs/dev/plane-import-source-notes.md is
// the spec this file follows). Base URL, workspace slug and API key come from
// the operator's own decrypted credential (import-store.ts), never from env —
// this has to work against any self-hosted instance, not one fixed one.

export interface PlaneCredential {
  baseUrl: string;
  workspaceSlug: string;
  apiKey: string;
}

const PER_PAGE = 100;
// Bound ancillary lists even if the server keeps sending fresh cursors.
const MAX_LIST_PAGES = 1_000;

// A 404 confirmed live to mean "this Plane version doesn't have this
// endpoint" (custom properties, work item types, ...) rather than a broken
// import, when it happens on one of those. Nothing catches it specially yet —
// it currently propagates like any other failure — because this milestone
// doesn't call those version-dependent endpoints (custom fields are not
// imported yet).
export class PlaneNotFoundError extends Error {
  constructor(path: string) {
    super(`Plane request failed: GET ${path} -> HTTP 404`);
  }
}

// Plane's GroupEnum uses British spelling ('cancelled') and adds 'triage',
// which itsaplan's project_column.state_type has no equivalent for.
const STATE_CATEGORY_MAP: Record<string, CanonicalStateCategory> = {
  backlog: 'backlog',
  unstarted: 'unstarted',
  started: 'started',
  completed: 'completed',
  cancelled: 'canceled',
  triage: 'backlog',
};

export function normalizeStateCategory(planeGroup: string): CanonicalStateCategory {
  return STATE_CATEGORY_MAP[planeGroup] ?? 'backlog';
}

// Plane's WorkItemRelationTypeEnum. start_before/after and finish_before/after
// are Gantt-style scheduling dependencies with no destination in itsaplan's
// schema at all, so they are dropped rather than mapped.
const RELATION_KIND_MAP: Record<string, CanonicalRelation['kind']> = {
  blocking: 'blocks',
  blocked_by: 'blocks',
  duplicate: 'duplicates',
  relates_to: 'relates',
};

const MIRRORED_KINDS = new Set(['start_after', 'finish_after']);

// Whether next_page_results says there is another page to fetch — the only
// correct loop-termination signal (not "fewer than per_page came back", not
// "cursor unchanged"). Isolated as a pure function because getting this wrong
// silently drops results with no error (confirmed live, see the notes file).
export function nextPageCursor(nextCursor: string | null, hasNextPage: boolean): string | null {
  return hasNextPage ? nextCursor : null;
}

// x-ratelimit-remaining / x-ratelimit-reset are on every response; a 429 was
// never observed live, so Retry-After on it is handled but unconfirmed. Pure
// so the three trigger conditions (Retry-After, 429, remaining-hits-zero) are
// each unit-testable without a network call.
export function rateLimitBackoffMs(
  headers: {
    status: number;
    remaining: string | null;
    resetEpochSec: string | null;
    retryAfterSec: string | null;
  },
  nowMs = Date.now(),
): number | null {
  if (headers.retryAfterSec) return Math.max(1, Number(headers.retryAfterSec)) * 1000;
  if (headers.status === 429) return 60_000;
  if (headers.remaining === '0') {
    if (headers.resetEpochSec) {
      return Math.max(1000, Number(headers.resetEpochSec) * 1000 - nowMs);
    }
    return 60_000;
  }
  return null;
}

// Minimal HTML-to-markdown conversion for description_html (Tiptap-flavored
// markup, confirmed live — see "Descriptions" in the notes file). No
// HTML-to-markdown library is already a dependency anywhere in the monorepo
// (marked is markdown-to-HTML; tiptap-markdown needs a browser editor
// instance), so this is a small tag-by-tag pass rather than a new dependency
// for one conversion. Best-effort: nested structures beyond one level (a list
// inside a blockquote, say) are not guaranteed to round-trip perfectly.
export function htmlToMarkdown(html: string): string {
  if (!html) return '';
  // A held character in the source would come out as a bare "<", ">" or "&".
  let out = html.replace(HELD_CODE_CHAR, '');

  out = out.replace(
    /<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi,
    (_m, body: string) => `\n\`\`\`\n${holdCode(body)}\n\`\`\`\n`,
  );
  out = out.replace(
    /<code[^>]*>([\s\S]*?)<\/code>/gi,
    (_m, body: string) => `\`${holdCode(body)}\``,
  );

  out = out.replace(
    /<img[^>]*\balt="([^"]*)"[^>]*\bsrc="([^"]*)"[^>]*>/gi,
    (_m, alt: string, src: string) => `![${alt}](${src})`,
  );
  out = out.replace(
    /<img[^>]*\bsrc="([^"]*)"[^>]*\balt="([^"]*)"[^>]*>/gi,
    (_m, src: string, alt: string) => `![${alt}](${src})`,
  );
  out = out.replace(/<img[^>]*\bsrc="([^"]*)"[^>]*>/gi, (_m, src: string) => `![](${src})`);
  out = out.replace(
    /<a[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi,
    (_m, href: string, text: string) => `[${stripTags(text)}](${href})`,
  );

  out = out.replace(
    /<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi,
    (_m, _tag, text: string) => `**${text}**`,
  );
  out = out.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _tag, text: string) => `*${text}*`);

  // Task-list items (Tiptap: <li data-checked="true|false">) before plain
  // list items, so the checkbox marker is not lost to the generic <li> rule.
  out = out.replace(
    /<li[^>]*\bdata-checked="(true|false)"[^>]*>([\s\S]*?)<\/li>/gi,
    (_m, checked: string, text: string) =>
      `\n- [${checked === 'true' ? 'x' : ' '}] ${stripTags(text).trim()}`,
  );
  out = out.replace(
    /<li[^>]*>([\s\S]*?)<\/li>/gi,
    (_m, text: string) => `\n- ${stripTags(text).trim()}`,
  );
  out = out.replace(/<\/?(ul|ol)[^>]*>/gi, '\n');

  for (let level = 6; level >= 1; level--) {
    const tag = `h${level}`;
    out = out.replace(
      new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'gi'),
      (_m, text: string) => `\n${'#'.repeat(level)} ${stripTags(text).trim()}\n`,
    );
  }

  out = out.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, text: string) => {
    const lines = stripTags(text).trim().split('\n');
    return `\n${lines.map((line) => `> ${line}`).join('\n')}\n`;
  });

  out = out.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_m, text: string) => `\n${text.trim()}\n`);
  out = out.replace(/<br\s*\/?>/gi, '\n');
  out = out.replace(/<hr\s*\/?>/gi, '\n---\n');

  out = decodeEntities(stripTags(out), TEXT_ENTITY).replace(
    HELD_CODE_CHAR,
    (char) => RELEASED[char]!,
  );
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

function stripTags(html: string): string {
  let out = html;
  let prev: string;
  do {
    prev = out;
    out = out.replace(/<[^>]*>/g, '');
  } while (out !== prev);
  return out;
}

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
};

const ANY_ENTITY = /&(nbsp|amp|lt|gt|quot|#39);/g;
// Text keeps "&lt;" and "&gt;", as the editor writes them: the markdown is rendered with
// HTML on, so a bare "<" in text would start a tag.
const TEXT_ENTITY = /&(nbsp|amp|quot|#39);/g;

function decodeEntities(text: string, entity: RegExp): string {
  return text.replace(entity, (_m, name: string) => ENTITIES[name]!);
}

// Code is decoded once, and its "<", ">" and "&" are held as private-use characters
// until the last pass, so no pass in between reads them as a tag or an entity.
const HELD: Record<string, string> = { '<': '\uE000', '>': '\uE001', '&': '\uE002' };
const RELEASED = Object.fromEntries(Object.entries(HELD).map(([char, held]) => [held, char]));
const HELD_CODE_CHAR = /[\uE000-\uE002]/g;

function holdCode(html: string): string {
  return decodeEntities(stripTags(html), ANY_ENTITY).replace(/[<>&]/g, (char) => HELD[char]!);
}

interface PlaneMember {
  id: string;
  email: string;
  display_name?: string;
  first_name?: string;
  last_name?: string;
}

interface PlaneListEnvelope<T> {
  results: T[];
  next_cursor: string | null;
  next_page_results: boolean;
}

export class PlaneReader implements SourceReader {
  private membersPromise: Promise<Map<string, PlaneMember>> | null = null;

  constructor(
    private readonly credential: PlaneCredential,
    private readonly projectId: string,
    private readonly fetch: typeof pinnedFetch = pinnedFetch,
    private readonly log?: ImportLog,
  ) {}

  async describeSource(): Promise<SourceProject> {
    const project = await this.getJson<{ name: string }>('/');
    // Plane Cloud serves its API and its app on two hosts; a self-hosted instance on one.
    const app = new URL(this.credential.baseUrl);
    if (app.host === 'api.plane.so') app.host = 'app.plane.so';
    const base = app.href.replace(/\/$/, '');
    const slug = encodeURIComponent(this.credential.workspaceSlug);
    return {
      name: project.name,
      url: `${base}/${slug}/projects/${encodeURIComponent(this.projectId)}/issues/`,
    };
  }

  async listStates(): Promise<CanonicalState[]> {
    const rows = await this.getResults<{ id: string; name: string; group: string }>('/states/');
    return rows.map((s) => ({
      sourceId: s.id,
      name: s.name,
      category: normalizeStateCategory(s.group),
    }));
  }

  async listLabels(): Promise<CanonicalLabel[]> {
    const rows = await this.getResults<{ id: string; name: string; color?: string }>('/labels/');
    return rows.map((l) => ({ sourceId: l.id, name: l.name, color: l.color }));
  }

  async listCycles(): Promise<CanonicalCycle[]> {
    const rows = await this.getResults<{
      id: string;
      name: string;
      start_date: string | null;
      end_date: string | null;
      description?: string;
    }>('/cycles/');
    // Plane keeps a cycle's days as moments of the project's time zone.
    const { timezone } = await this.getJson<{ timezone?: string }>('/');
    const dayOf = (moment: string) => (timezone ? dayIn(timezone, moment) : moment.slice(0, 10));
    for (const c of rows) {
      if (c.start_date && c.end_date) continue;
      this.log?.warn(
        `Cycle "${c.name}" has no start or end date in Plane: it is left out, and its work items come without a cycle.`,
        { once: true },
      );
    }
    return rows
      .filter((c) => c.start_date && c.end_date)
      .map((c) => ({
        sourceId: c.id,
        name: c.name,
        startDate: dayOf(c.start_date!),
        endDate: dayOf(c.end_date!),
        goal: c.description || undefined,
      }));
  }

  async listIssues(cursor: string | null): Promise<Page<CanonicalIssue>> {
    const query = `per_page=${PER_PAGE}&expand=assignees,labels,state${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const envelope = await this.getJson<PlaneListEnvelope<PlaneWorkItem>>(`/work-items/?${query}`);
    // Discover reads each page once, so a line here counts the work items.
    for (const raw of envelope.results) {
      if ((raw.assignees?.length ?? 0) > 1) {
        this.log?.warn(
          'A work item has more than one assignee in Plane: the first is its assignee, the others are left out.',
        );
      }
    }
    return {
      items: envelope.results.map(mapWorkItem),
      cursor: nextPageCursor(envelope.next_cursor, envelope.next_page_results),
    };
  }

  async getIssue(sourceId: string): Promise<CanonicalIssue> {
    const raw = await this.getJson<PlaneWorkItem>(
      `/work-items/${sourceId}/?expand=assignees,labels,state`,
    );
    return mapWorkItem(raw);
  }

  async listIssueRelations(issueSourceId: string): Promise<CanonicalRelation[]> {
    // Not a list: one array per relation kind, each holding the related issue's
    // id directly (confirmed live) — {blocking: [...], blocked_by: [...], ...},
    // not {relation_type, related_work_item}[].
    const grouped = await this.getJson<Record<string, string[]>>(
      `/work-items/${issueSourceId}/relations/`,
    );
    return Object.entries(grouped).flatMap(([planeKind, targetIds]) => {
      const kind = RELATION_KIND_MAP[planeKind];
      if (!kind) {
        // Plane lists a scheduling relation on both its work items, "start_before" on one and
        // "start_after" on the other: it is counted from one side.
        if (MIRRORED_KINDS.has(planeKind)) return [];
        const text = `A "${planeKind.replace(/_/g, ' ')}" relation is left out: this project has no such kind of link.`;
        // A key Plane adds may hold anything: it never fails the read.
        if (Array.isArray(targetIds)) targetIds.forEach(() => this.log?.warn(text));
        return [];
      }
      const isInward = planeKind === 'blocked_by';
      return targetIds.map((relatedId) => ({
        kind,
        sourceIssueSourceId: isInward ? relatedId : issueSourceId,
        targetIssueSourceId: isInward ? issueSourceId : relatedId,
      }));
    });
  }

  async listIssueComments(issueSourceId: string): Promise<CanonicalComment[]> {
    const rows = await this.getResults<{
      id: string;
      comment_html: string;
      created_by: string;
      created_at: string;
      reply_to_comment?: string | null;
    }>(`/work-items/${issueSourceId}/comments/`);
    if (rows.length === 0) return [];
    const members = await this.members();
    return rows.map((c) => {
      const author = members.get(c.created_by);
      if (!author) {
        this.log?.warn(
          'The author of a comment is not a member of the Plane project: the comment comes in under "Unknown".',
        );
      }
      return {
        sourceId: c.id,
        authorEmail: author?.email ?? null,
        authorName: author ? memberName(author) : 'Unknown',
        bodyMarkdown: htmlToMarkdown(c.comment_html),
        createdAt: c.created_at,
        replyToSourceId: c.reply_to_comment ?? null,
      };
    });
  }

  async listCustomFields(): Promise<CanonicalCustomField[]> {
    return [];
  }

  async listIssueChecklists(): Promise<CanonicalChecklist[]> {
    return [];
  }

  async listIssueAttachments(issueSourceId: string): Promise<CanonicalAttachment[]> {
    const rows = await this.getJson<
      { id: string; attributes: { name: string; type: string; size: number } }[]
    >(`/work-items/${issueSourceId}/attachments/`);
    return rows.map((a) => ({
      sourceId: a.id,
      filename: a.attributes.name,
      contentType: a.attributes.type,
      sizeBytes: a.attributes.size,
    }));
  }

  // Two-hop resolve, confirmed live (see "Attachments" in the notes file): this
  // call itself 302s to an S3 URL valid for exactly an hour, needing no Plane
  // auth — never resolved ahead of the moment it's actually downloaded.
  async resolveAttachmentDownload(
    issueSourceId: string,
    attachmentSourceId: string,
  ): Promise<AttachmentDownload> {
    const path = `/work-items/${issueSourceId}/attachments/${attachmentSourceId}/`;
    const res = await this.requestRaw(path);
    const location = res.headers.get('location');
    if (res.status < 300 || res.status >= 400 || !location) {
      throw new Error(
        `Plane attachment resolve did not redirect: GET ${path} -> HTTP ${res.status}`,
      );
    }
    return { url: location };
  }

  // members/ is flat, unpaginated, and carries email directly — exactly what
  // comment authors (bare user ids, since expand does not reach the comments
  // endpoint) need to be matched against. Fetched once per job run and cached.
  private members(): Promise<Map<string, PlaneMember>> {
    if (!this.membersPromise) {
      this.membersPromise = this.getJson<PlaneMember[]>('/members/').then(
        (rows) => new Map(rows.map((m) => [m.id, m])),
      );
    }
    return this.membersPromise;
  }

  private async getJson<T>(path: string): Promise<T> {
    const res = await this.request(path);
    return (await res.json()) as T;
  }

  // Work items have a resumable cursor. For these smaller lists the importer
  // expects all pages in one call, so a broken cursor must fail the whole read.
  private async getResults<T>(path: string): Promise<T[]> {
    const rows: T[] = [];
    const seen = new Set<string>();
    let pagePath = path;
    while (seen.size < MAX_LIST_PAGES) {
      const page = await this.getJson<PlaneListEnvelope<T>>(pagePath);
      if (!Array.isArray(page?.results) || typeof page.next_page_results !== 'boolean') {
        throw new Error(`Plane returned an invalid list page for ${path}`);
      }
      rows.push(...page.results);
      if (!page.next_page_results) return rows;
      const cursor = page.next_cursor;
      if (typeof cursor !== 'string' || !cursor.trim() || seen.has(cursor)) {
        throw new Error(`Plane returned a missing or repeated page cursor for ${path}`);
      }
      seen.add(cursor);
      pagePath = `${path}?cursor=${encodeURIComponent(cursor)}`;
    }
    throw new Error(`Plane returned too many list pages for ${path}`);
  }

  private async request(path: string): Promise<Response> {
    const res = await this.requestRaw(path);
    if (!res.ok) throw new Error(`Plane request failed: GET ${path} -> HTTP ${res.status}`);
    return res;
  }

  // The rate-limit and 404 checks every Plane call needs, without requiring a
  // 2xx status — resolveAttachmentDownload's whole point is a 3xx response.
  private async requestRaw(path: string): Promise<Response> {
    const base = this.credential.baseUrl.replace(/\/$/, '');
    const url = `${base}/api/v1/workspaces/${this.credential.workspaceSlug}/projects/${this.projectId}${path}`;
    const res = await this.fetch(url, {
      headers: { 'X-Api-Key': this.credential.apiKey },
      timeoutMs: 15_000,
      maxBytes: MAX_SOURCE_RESPONSE_BYTES,
    });
    const backoff = rateLimitBackoffMs({
      status: res.status,
      remaining: res.headers.get('x-ratelimit-remaining'),
      resetEpochSec: res.headers.get('x-ratelimit-reset'),
      retryAfterSec: res.headers.get('retry-after'),
    });
    // x-ratelimit-remaining reaching 0 counts too, not only a 429.
    if (backoff !== null) throw new SourceRateLimitedError(backoff, 'Plane rate limit reached');
    if (res.status === 404) throw new PlaneNotFoundError(path);
    return res;
  }
}

function memberName(m: PlaneMember): string {
  return m.display_name || [m.first_name, m.last_name].filter(Boolean).join(' ') || m.email;
}

// Plane's work-item shape. title/cycle/parent/due-date field names below are a
// best-effort reading (name / cycle_id / parent_id / target_date) — the notes
// file confirms description_html, state, assignees and labels live but does
// not pin these down; verify against a live response if issues import with an
// empty title, or a missing cycle/parent/due date.
interface PlaneWorkItem {
  id: string;
  name?: string;
  title?: string;
  sequence_id: number;
  description_html: string;
  state?: { id: string } | string;
  assignees?: ({ email: string } | string)[];
  labels?: ({ id: string } | string)[];
  cycle_id?: string | null;
  cycle?: string | null;
  parent_id?: string | null;
  parent?: string | null;
  priority?: string | null;
  start_date?: string | null;
  target_date?: string | null;
  due_date?: string | null;
  created_at: string;
  updated_at: string;
}

function mapWorkItem(raw: PlaneWorkItem): CanonicalIssue {
  return {
    sourceId: raw.id,
    sequenceId: raw.sequence_id,
    title: raw.name ?? raw.title ?? '',
    descriptionMarkdown: htmlToMarkdown(raw.description_html),
    stateSourceId: typeof raw.state === 'string' ? raw.state : (raw.state?.id ?? ''),
    assigneeEmail: firstAssigneeEmail(raw.assignees),
    watcherEmails: [],
    labelSourceIds: (raw.labels ?? []).map((l) => (typeof l === 'string' ? l : l.id)),
    cycleSourceId: raw.cycle_id ?? raw.cycle ?? null,
    parentSourceId: raw.parent_id ?? raw.parent ?? null,
    priority: raw.priority === 'none' ? null : (raw.priority ?? null),
    startDate: raw.start_date ?? null,
    dueDate: raw.target_date ?? raw.due_date ?? null,
    // Custom fields are not read by this adapter: Plane scopes them to a work
    // item type with no project-wide list endpoint, and 404s outright on a
    // real self-hosted instance (see "Custom properties" in the notes file).
    customFields: [],
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    archivedAt: null,
  };
}

function firstAssigneeEmail(assignees: PlaneWorkItem['assignees']): string | null {
  const first = assignees?.[0];
  if (!first) return null;
  return typeof first === 'string' ? null : first.email;
}
