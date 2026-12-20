import { sql, type SQL } from 'drizzle-orm';
import { getAgentSettings } from '#modules/settings/service';
import { ERROR_LIMIT } from '../model';

// The start of an agent's answer, up to the instance's answer limit, as the value to store.
// Postgres left() counts characters, so the cut never splits an emoji in two.
export async function limitAnswer(text: SQL | string): Promise<SQL> {
  return (await answerLimiter())(text);
}

// limitAnswer with the limit read up front, for use inside a transaction: a read there takes
// a second connection of the pool, which can wait on the ones other transactions hold.
export async function answerLimiter(): Promise<(text: SQL | string) => SQL> {
  const { maxAnswerChars } = await getAgentSettings();
  return (text) => (maxAnswerChars > 0 ? sql`left(${text}, ${maxAnswerChars})` : sql`${text}`);
}

// The end of why a run or an answer failed, marked as cut, as the value to store. The end
// says why it stopped, and a runner cuts its command's stderr the same way.
export function limitError(text: string): SQL {
  return sql`CASE WHEN char_length(${text}::text) > ${ERROR_LIMIT}
    THEN '…' || right(${text}::text, ${ERROR_LIMIT - 1}) ELSE ${text}::text END`;
}
