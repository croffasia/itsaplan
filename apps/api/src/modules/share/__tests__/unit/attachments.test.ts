import { describe, expect, it } from 'bun:test';
import {
  embedsIssueAttachment,
  rewriteIssueAttachmentUrls,
  sharedAttachmentPrefix,
} from '../../attachments';

const ID = '123e4567-e89b-42d3-a456-426614174000';
const OTHER = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
const TOKEN = '0f8b8c1e-2d3a-4b5c-9d6e-7f8091a2b3c4';
const PREFIX = sharedAttachmentPrefix('issue', TOKEN);
const ALLOWED = new Set([ID]);

describe('rewriteIssueAttachmentUrls', () => {
  it('rewrites markdown and inline HTML URLs of the issue attachments', () => {
    const input = [
      `![shot](/media/attachments/${ID}/raw)`,
      `[file](/media/attachments/${ID}/raw?download=1)`,
      `![bare](/attachments/${ID}/raw "title")`,
      `![angle](</media/attachments/${ID}/raw>)`,
      `<img src="/media/attachments/${ID}/raw" width="200">`,
      `<video src='/media/attachments/${ID}/raw' controls></video>`,
      `<a href="/attachments/${ID}/raw?download=1">dl</a>`,
      `[ref]: /media/attachments/${ID}/raw`,
    ].join('\n');

    expect(rewriteIssueAttachmentUrls(input, PREFIX, ALLOWED)).toBe(
      [
        `![shot](${PREFIX}/${ID}/raw)`,
        `[file](${PREFIX}/${ID}/raw?download=1)`,
        `![bare](${PREFIX}/${ID}/raw "title")`,
        `![angle](<${PREFIX}/${ID}/raw>)`,
        `<img src="${PREFIX}/${ID}/raw" width="200">`,
        `<video src='${PREFIX}/${ID}/raw' controls></video>`,
        `<a href="${PREFIX}/${ID}/raw?download=1">dl</a>`,
        `[ref]: ${PREFIX}/${ID}/raw`,
      ].join('\n'),
    );
  });

  it('never rewrites URLs of other hosts or attachments outside the issue', () => {
    const input = [
      `![ext](https://other.example/media/attachments/${ID}/raw)`,
      `![ext2](https://other.example/attachments/${ID}/raw)`,
      `<img src="https://other.example/media/attachments/${ID}/raw">`,
      `<a href="https://other.example/?q=](/media/attachments/${ID}/raw)">x</a>`,
      `![spoof](https://other.example/?q=](/media/attachments/${ID}/raw))`,
      `![other](/media/attachments/${OTHER}/raw)`,
      `[ref]: https://other.example/media/attachments/${ID}/raw`,
    ].join('\n');

    expect(rewriteIssueAttachmentUrls(input, PREFIX, ALLOWED)).toBe(input);
  });

  it('stays linear on repeated unclosed tags', () => {
    const input = `<img src="/media/attachments/${ID}/raw" `.repeat(5_000);
    const started = performance.now();
    expect(rewriteIssueAttachmentUrls(input, PREFIX, ALLOWED)).toBe(input);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe('embedsIssueAttachment', () => {
  it('detects local markdown/HTML embeds and ignores bare UUIDs or external URLs', () => {
    expect(embedsIssueAttachment(`![shot](/media/attachments/${ID}/raw)`, ID)).toBe(true);
    expect(embedsIssueAttachment(`<img src="/attachments/${ID}/raw">`, ID.toUpperCase())).toBe(
      true,
    );
    expect(embedsIssueAttachment(`plain text mentioning ${ID}`, ID)).toBe(false);
    expect(
      embedsIssueAttachment(`![ext](https://other.example/media/attachments/${ID}/raw)`, ID),
    ).toBe(false);
    expect(embedsIssueAttachment(`![other](/media/attachments/${OTHER}/raw)`, ID)).toBe(false);
  });
});
