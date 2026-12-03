import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';

// The words of a text query, each matched on its own: "transport current" finds
// "Transport - current". Words past MAX_QUERY_WORDS are left out: each one is looked
// up in every text searched.
const MAX_QUERY_WORDS = 10;

export function queryWords(raw: string): string[] {
  return raw.split(/\s+/).slice(0, MAX_QUERY_WORDS);
}

// A word this long also matches a text that holds it with a typo: "deplyo" finds
// "Deploy". A shorter one would match too much: "api" would find "app". Below this
// similarity "runer" would also find "runs" and "run".
const TYPO_MIN_LENGTH = 4;
export const TYPO_SIMILARITY = 0.55;

// text has a word that is word with a typo, through pg_trgm. That word starts with the
// first two letters of word, where a typo is rare, so "ment" does not find "Deployment".
// Undefined when word is too short.
export function typoMatch(word: string, text: SQLWrapper): SQL | undefined {
  const letters = word.replace(/[^\p{L}\p{N}]/gu, '');
  if (word.length < TYPO_MIN_LENGTH || letters.length < 2) return undefined;
  return sql`exists (select 1
    from regexp_split_to_table(lower(${text}), '[[:space:][:punct:]]+') as part(word)
    where starts_with(part.word, lower(${letters.slice(0, 2)}))
      and word_similarity(${word}, part.word) >= ${TYPO_SIMILARITY})`;
}
