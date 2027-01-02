import { z } from 'zod';

export const postText = z
  .string()
  .trim()
  .min(1)
  .max(3000)
  .describe(
    'Plain text of the post, up to 3000 characters. LinkedIn does not render Markdown. Hashtags work.',
  );

// The text of a post is in LinkedIn's "little" format: an unescaped reserved character cuts
// the text off or turns it into a mention. Only the # of a hashtag is left as it is: one in the
// middle of a word or a link does not start a hashtag.
export function littleText(value: unknown): string {
  return String(value).replace(
    /[\\|{}@[\]()<>*_~]|(?<=[\p{L}\p{N}/=&_-])#|#(?![\p{L}\p{N}])/gu,
    '\\$&',
  );
}

// The same text as people see it: a mention becomes the name it shows.
export function plainText(little: string): string {
  return little
    .replace(/\{hashtag\|\\?([#＃])\|([^}]*)\}/g, '$1$2')
    .replace(/@\[([^\]]*)\] ?\(urn:[^)]*\)/g, '$1')
    .replace(/\\([\\|{}@[\]()<>#*_~])/g, '$1');
}
