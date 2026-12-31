import { db, issueAttachment } from '@repo/db';
import { and, eq, inArray } from 'drizzle-orm';

export type SharedAttachmentKind = 'issue' | 'view' | 'document';

export function sharedAttachmentPrefix(kind: SharedAttachmentKind, token: string): string {
  return `/media/share/${kind}/${token}/attachments`;
}

// Anchored on the whole URL so a path inside another host's URL is never rewritten and
// never carries the share token to an external origin.
const LOCAL_ISSUE_ATTACHMENT =
  /^(?:\/media)?\/attachments\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/raw(\?[^)\s"'<>]*)?$/i;

// Single-pass scan over HTML tags (<img/video/a>), markdown inline links/images, and
// link reference definitions. Excluding `<` from unquoted tag bytes keeps unclosed tags
// linear-time.
const URL_CONSTRUCT =
  /<(?:img|video|a)\b(?:"[^"]*"|'[^']*'|[^<>"'])*>|\]\((?:<([^>\n]+)>|([^\s)]+))|(?<=^|\n)([ \t]{0,3}\[[^\]\n]+\]:[ \t]*)(?:<([^>\n]+)>|(\S+))/gi;

const HTML_URL_ATTR = /\b(src|href)=("([^"]*)"|'([^']*)')/gi;

function rewriteUrl(url: string, prefix: string, allowedIds: ReadonlySet<string>): string {
  const match = LOCAL_ISSUE_ATTACHMENT.exec(url);
  if (!match) return url;
  const [, id, query] = match;
  if (!allowedIds.has(id.toLowerCase())) return url;
  return `${prefix}/${id}/raw${query ?? ''}`;
}

// Rewrites local issue attachment URLs in markdown or inline HTML to token-scoped share
// URLs without altering stored text or injecting the token into external URLs.
export function rewriteIssueAttachmentUrls(
  text: string,
  prefix: string,
  allowedIds: ReadonlySet<string>,
): string {
  if (allowedIds.size === 0 || !text.includes('/attachments/')) return text;
  return text.replace(
    URL_CONSTRUCT,
    (
      match,
      angleInline?: string,
      plainInline?: string,
      refLead?: string,
      angleRef?: string,
      plainRef?: string,
    ) => {
      if (match.startsWith('<')) {
        return match.replace(
          HTML_URL_ATTR,
          (attr, name: string, _quoted: string, dbl?: string, sgl?: string) => {
            const quote = dbl !== undefined ? '"' : "'";
            const value = dbl ?? sgl ?? '';
            const next = rewriteUrl(value, prefix, allowedIds);
            return next === value ? attr : `${name}=${quote}${next}${quote}`;
          },
        );
      }
      if (angleInline !== undefined) {
        const next = rewriteUrl(angleInline, prefix, allowedIds);
        return next === angleInline ? match : `](<${next}>`;
      }
      if (plainInline !== undefined) {
        const next = rewriteUrl(plainInline, prefix, allowedIds);
        return next === plainInline ? match : `](${next}`;
      }
      if (refLead !== undefined) {
        if (angleRef !== undefined) {
          const next = rewriteUrl(angleRef, prefix, allowedIds);
          return next === angleRef ? match : `${refLead}<${next}>`;
        }
        if (plainRef !== undefined) {
          const next = rewriteUrl(plainRef, prefix, allowedIds);
          return next === plainRef ? match : `${refLead}${next}`;
        }
      }
      return match;
    },
  );
}

// Attachment publicIds grouped by issueId, lowercased for lookup.
export async function issueAttachmentIdsByIssue(
  issueIds: number[],
): Promise<Map<number, Set<string>>> {
  if (issueIds.length === 0) return new Map();
  const rows = await db
    .select({ issueId: issueAttachment.issueId, publicId: issueAttachment.publicId })
    .from(issueAttachment)
    .where(and(inArray(issueAttachment.issueId, issueIds), eq(issueAttachment.internal, false)));
  const map = new Map<number, Set<string>>();
  for (const row of rows) {
    let set = map.get(row.issueId);
    if (!set) {
      set = new Set();
      map.set(row.issueId, set);
    }
    set.add(row.publicId.toLowerCase());
  }
  return map;
}

export function embedsIssueAttachment(text: string, publicId: string): boolean {
  return rewriteIssueAttachmentUrls(text, '/share', new Set([publicId.toLowerCase()])) !== text;
}
