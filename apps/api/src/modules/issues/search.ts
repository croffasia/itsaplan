import { inArray, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { db, issue, issueActivity } from '@repo/db';
import { escapeLike, PG_INT_MAX } from '#shared/lib';
import { queryWords, TYPO_SIMILARITY, typoMatch } from '#shared/search';
import { shownEntriesAcross } from './internal-comments';

// 'every': each word anywhere in a text. 'some', when no issue holds every word: a word
// has to start a word of the text, so "ai" finds "AI-based" but not "training".
export type MatchMode = 'every' | 'some';

interface IssueNumber {
  key: string | null;
  seq: number;
}

// The issue number in a text query: a bare number, or "KEY-42". A number no issue can
// have is text.
function parseIssueNumber(raw: string): IssueNumber | null {
  const m = raw.match(/^(?:([A-Za-z][A-Za-z0-9]*)-)?(\d+)$/);
  const seq = Number(m?.[2]);
  return m && seq <= PG_INT_MAX ? { key: m[1] ?? null, seq } : null;
}

// 'some' leaves out a word with no letter or digit, which would start a word of nearly
// any text.
const hasLetter = (word: string) => /[\p{L}\p{N}]/u.test(word);

function searchWords(raw: string, mode: MatchMode): string[] {
  const all = queryWords(raw);
  return mode === 'every' ? all : all.filter(hasLetter);
}

const SEPARATOR = '[[:space:][:punct:]]';

const escapeRegex = (word: string) => word.replace(/[\\^$.|?*+()[\]{}]/g, '\\$&');

// The regex for word. In 'some' a punctuation mark in it matches any separator, as in
// wordStartAt.
function wordPattern(word: string, mode: MatchMode): string {
  if (mode === 'every') return escapeRegex(word);
  return word
    .split(/[\p{P}\p{S}]/u)
    .map(escapeRegex)
    .join(SEPARATOR);
}

// The regex for one of words, case-insensitive with ~*.
function wordsRegex(words: string[], mode: MatchMode): string {
  const any = `(${words.map((word) => wordPattern(word, mode)).join('|')})`;
  return mode === 'every' ? any : `(^|${SEPARATOR})${any}`;
}

function textHolds(text: SQLWrapper, words: string[], mode: MatchMode): SQL {
  return sql`${text} ~* ${wordsRegex(words, mode)}`;
}

export interface IssueHitOptions {
  scope?: number[];
  limit: number;
  perProjectLimit?: number;
  // Of the projects searched, those whose internal comments the reader sees.
  internalProjects: number[];
}

// The ids of the issues of projectIds that match raw, best first, and the search that
// found them. An 'every' hit holds every word, in its title (a long word also with a
// typo), description, a comment, a custom field text value or option label; or it is the
// issue numbered as raw. When no issue holds every word, in projectIds or in scope (the
// projects a search shown beside this one covers), the 'some' hits hold some words.
// perProjectLimit caps the hits of each project.
export async function findIssueHits(
  projectIds: number[],
  raw: string,
  opts: IssueHitOptions,
): Promise<{ ids: number[]; mode: MatchMode }> {
  if (!projectIds.length || !raw) return { ids: [], mode: 'every' };
  return db.transaction(async (tx) => {
    // JIT compiles this many-branched statement for longer than it runs. <% reads its
    // threshold from a setting.
    await tx.execute(sql`select set_config('jit', 'off', true),
      set_config('pg_trgm.word_similarity_threshold', ${String(TYPO_SIMILARITY)}, true)`);
    const [every] = await tx.execute<{ ids: number[]; anywhere: boolean }>(
      everyHits(projectIds, raw, opts),
    );
    const some = searchWords(raw, 'some');
    if (every!.ids.length || every!.anywhere || queryWords(raw).length < 2 || !some.length)
      return { ids: every!.ids, mode: 'every' as const };
    const [found] = await tx.execute<{ ids: number[] }>(someHits(projectIds, raw, some, opts));
    return { ids: found!.ids, mode: 'some' as const };
  });
}

// The 'every' hits, and whether an issue of the projects searched holds every word.
// Each word with three letters or digits in a row is looked up through the trigram
// index of each text. A shorter word gives the index nothing to look up, so it is read
// only in the issues that hold every longer word.
function everyHits(projectIds: number[], raw: string, opts: IssueHitOptions): SQL {
  const words = queryWords(raw);
  const long = words.flatMap((word, k) => (/[\p{L}\p{N}]{3}/u.test(word) ? [k] : []));
  const short = words.flatMap((_, k) => (long.includes(k) ? [] : [k]));
  const number = parseIssueNumber(raw);
  const searched = sql`i.project_id in (select id from searched) and i.deleted_at is null`;
  const rows = (ks: number[], within: SQL) =>
    ks.flatMap((k) =>
      wordPlaces(words[k]!, 'every', opts.internalProjects).map(
        (place) =>
          sql`select i.id, i.project_id, ${k}::int from ${place.from}
            where ${within} and ${place.holds}`,
      ),
    );
  const union = (selects: SQL[]) => sql.join(selects, sql` union all `);
  const ctes = [scopes(projectIds, opts.scope)];
  if (long.length)
    ctes.push(
      sql`long_places(issue_id, project_id, word) as (${union(rows(long, searched))})`,
      // A word no text holds rules out every hit, and then the places of the other words
      // are not read.
      sql`long_found(issue_id, project_id) as (
        select issue_id, project_id from long_places
        where ${sql.join(
          long.map((k) => sql`exists (${union(rows([k], searched))})`),
          sql` and `,
        )}
        group by issue_id, project_id having count(distinct word) = ${long.length})`,
    );
  if (short.length)
    ctes.push(
      sql`short_places(issue_id, project_id, word) as (${union(
        rows(short, long.length ? sql`i.id in (select issue_id from long_found)` : searched),
      )})`,
      sql`short_found(issue_id, project_id) as (
        select issue_id, project_id from short_places
        group by issue_id, project_id having count(distinct word) = ${short.length})`,
    );
  const everyFound =
    long.length && short.length
      ? sql`select * from long_found where issue_id in (select issue_id from short_found)`
      : sql`select * from ${sql.raw(long.length ? 'long_found' : 'short_found')}`;
  return sql`
    with ${sql.join(ctes, sql`, `)},
    every_found(issue_id, project_id) as (${everyFound}),
    numbered(id) as (
      ${
        number
          ? sql`select i.id from issue i join project p on p.id = i.project_id
              where i.project_id in (select id from projects) and i.deleted_at is null
                and i.sequence_number = ${number.seq}
                and (${number.key}::text is null or lower(p.key) = lower(${number.key}))`
          : sql`select null::int where false`
      }),
    candidates(id, number_rank, score, title_holds_all) as (
      select i.id, case when i.id in (select id from numbered) then 0 else 1 end,
        t.words, t.words = ${words.length}
      from issue i
      cross join lateral (select ${sql.join(
        words.map((word) => sql`(i.title ~* ${wordsRegex([word], 'every')})::int`),
        sql` + `,
      )} as words) t
      where i.id in (
        select issue_id from every_found where project_id in (select id from projects)
        union select id from numbered)),
    ${hits(raw)}
    select ${rankedIds(opts)} as ids, exists (select 1 from every_found) as anywhere`;
}

// The 'some' hits: the issues of projectIds where words start a word of a text, or
// are in the title with a typo. A word scores 2 in the title, 1 elsewhere, 0 for a typo.
function someHits(projectIds: number[], raw: string, words: string[], opts: IssueHitOptions): SQL {
  const rows = words.flatMap((word, k) =>
    wordPlaces(word, 'some', opts.internalProjects).map(
      (place) =>
        sql`select i.id, ${k}::int, ${place.points}::int from ${place.from}
          where i.project_id in (select id from projects) and i.deleted_at is null and ${place.holds}`,
    ),
  );
  return sql`
    with ${scopes(projectIds)},
    places(issue_id, word, points) as (${sql.join(rows, sql` union all `)}),
    found(issue_id, points) as (
      select issue_id, max(points) from places group by issue_id, word),
    candidates(id, number_rank, score, title_holds_all) as (
      select issue_id, 1, sum(points), false from found group by issue_id),
    ${hits(raw)}
    select ${rankedIds(opts)} as ids`;
}

function scopes(projectIds: number[], scope: number[] = []): SQL {
  const idList = (ids: number[]) =>
    sql.join(
      ids.map((id) => sql`(${id}::int)`),
      sql`, `,
    );
  return sql`projects(id) as (values ${idList(projectIds)}),
    searched(id) as (values ${idList([...new Set([...projectIds, ...scope])])})`;
}

// The hits CTE: the candidates CTE (id, number_rank, score, title_holds_all) with what
// orders them.
function hits(raw: string): SQL {
  return sql`hits as (
    select i.id, i.project_id, i.updated_at, c.number_rank, c.score,
      case when lower(btrim(i.title)) = lower(${raw}) then 0
        when i.title ilike ${`${escapeLike(raw)}%`} then 1
        when c.title_holds_all then 2
        else 3 end as title_rank,
      case when i.archived_at is not null then 2
        when s.state_type in ('completed', 'canceled') then 1
        else 0 end as state_rank
    from candidates c
    join issue i on i.id = c.id and i.deleted_at is null
    join project_column s on s.id = i.column_id)`;
}

// The ids of the hits CTE best first, as an array: the number, then a title that is the
// query or starts with it, then one that holds every word, then the score, open issues
// before closed ones, the most recently updated first.
function rankedIds(opts: { limit: number; perProjectLimit?: number }): SQL {
  const order = sql`number_rank, title_rank, score desc, state_rank, updated_at desc, id desc`;
  const from = opts.perProjectLimit
    ? sql`(select *, row_number() over (partition by project_id order by ${order}) as project_rank
        from hits) ranked
      where project_rank <= ${opts.perProjectLimit}`
    : sql`hits`;
  return sql`array(select id from ${from} order by ${order} limit ${opts.limit})`;
}

// The places of an issue i that hold word: the FROM and WHERE of a select over them.
// points: what word adds to the score of a 'some' hit there.
function wordPlaces(
  word: string,
  mode: MatchMode,
  internalProjects: number[],
): { from: SQL; holds: SQL; points: number }[] {
  const regex = wordsRegex([word], mode);
  const places = [
    { from: sql`issue i`, holds: sql`i.title ~* ${regex}`, points: 2 },
    { from: sql`issue i`, holds: sql`i.description ~* ${regex}`, points: 1 },
    {
      from: sql`issue_activity a join issue i on i.id = a.issue_id`,
      holds: sql`a.kind = 'comment' and a.deleted_at is null and a.body ~* ${regex}
        and (not a.internal or ${inArray(sql`i.project_id`, internalProjects)})`,
      points: 1,
    },
    {
      from: sql`issue_field_value v join issue i on i.id = v.issue_id`,
      holds: sql`v.value_text ~* ${regex}`,
      points: 1,
    },
    {
      from: sql`issue_field_option o join custom_field_option c on c.id = o.option_id
        join issue i on i.id = o.issue_id`,
      holds: sql`c.value ~* ${regex}`,
      points: 1,
    },
  ];
  // <% finds the titles near the word through the index, typoMatch the typo itself.
  const typo = typoMatch(word, sql`i.title`);
  if (typo)
    places.push({ from: sql`issue i`, holds: sql`${word} <% i.title and ${typo}`, points: 0 });
  return places;
}

// Where word starts a word of text, 0 where it does not. Punctuation separates words,
// in the text and in the query word alike.
function wordStartAt(text: SQLWrapper, word: string): SQL {
  const bare = word.replace(/[\p{P}\p{S}]/gu, ' ');
  return sql`strpos(' ' || lower(regexp_replace(${text}, ${SEPARATOR}, ' ', 'g')), ' ' || lower(${bare}))`;
}

// Where word is in text for the search, 0 where it is not.
function wordAt(text: SQLWrapper, word: string, mode: MatchMode): SQL {
  return mode === 'every' ? sql`strpos(lower(${text}), lower(${word}))` : wordStartAt(text, word);
}

function titleMatch(word: string, mode: MatchMode): SQL {
  const typo = typoMatch(word, issue.title);
  return typo
    ? sql`(${textHolds(issue.title, [word], mode)} or ${typo})`
    : textHolds(issue.title, [word], mode);
}

const CONTEXT_BEFORE = 30;
const CONTEXT_LENGTH = 160;

// Why a hit whose title lacks a query word was found: the text around the first such
// word in the description, else in the newest comment that holds one. A text that
// holds every word the title lacks goes before one that holds only some. Null for a
// title hit and a match only in a custom field.
export function matchContext(
  raw: string,
  mode: MatchMode,
  internalProjects: number[],
): SQL<string | null> {
  const found = searchWords(raw, mode);
  if (!found.length) return sql<string | null>`null`;
  const at = (text: SQLWrapper, word: string) =>
    sql`case when ${titleMatch(word, mode)} then null else nullif(${wordAt(text, word, mode)}, 0) end`;
  const firstAt = (text: SQLWrapper) =>
    sql`least(${sql.join(
      found.map((word) => at(text, word)),
      sql`, `,
    )})`;
  const hasSome = (text: SQLWrapper) => sql`${firstAt(text)} > 0`;
  const hasEvery = (text: SQLWrapper) =>
    sql`${hasSome(text)} and ${sql.join(
      found.map((word) => sql`(${titleMatch(word, mode)} or ${textHolds(text, [word], mode)})`),
      sql` and `,
    )}`;
  const around = (text: SQLWrapper) =>
    sql`case when ${firstAt(text)} > ${CONTEXT_BEFORE + 1} then '…' else '' end
      || substr(${text}, greatest(1, ${firstAt(text)} - ${CONTEXT_BEFORE}), ${CONTEXT_LENGTH})`;
  const inDescription = (holds: (text: SQLWrapper) => SQL) =>
    sql`case when ${holds(issue.description)} then ${around(issue.description)} end`;
  const inComment = (holds: (text: SQLWrapper) => SQL) =>
    sql`(select ${around(issueActivity.body)} from ${issueActivity}
      where ${issueActivity.issueId} = ${issue.id} and ${issueActivity.kind} = 'comment'
        and ${issueActivity.deletedAt} is null
        and ${holds(issueActivity.body)}
        and ${shownEntriesAcross(internalProjects)}
      order by ${issueActivity.createdAt} desc limit 1)`;
  return sql<string | null>`coalesce(
    ${inDescription(hasEvery)}, ${inComment(hasEvery)},
    ${inDescription(hasSome)}, ${inComment(hasSome)})`;
}

// The match context as one plain line: a markdown link or image reads as its text,
// heading, quote and emphasis marks go, and a word cut at the start is dropped.
export function snippetOf(context: string): string {
  return context
    .replace(/!?\[([^\]]*)\]\([^)]*\)?/g, '$1')
    .replace(/^[ \t]*[#>]+/gm, '')
    .replace(/[*`~]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^…\S*\s+/, '…')
    .trim();
}
