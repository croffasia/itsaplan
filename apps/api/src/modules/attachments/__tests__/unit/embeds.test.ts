import { describe, it, expect } from 'bun:test';
import { stripAttachmentEmbeds } from '../../storage';

const id = '3f2a9c1e-0b4d-4e5f-8a6b-7c8d9e0f1a2b';
const url = `/media/attachments/${id}/raw`;
const otherUrl = '/media/attachments/9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a/raw';

describe('stripAttachmentEmbeds', () => {
  it("removes every embed of the attachment and keeps another file's", () => {
    const text = [
      'Intro',
      `![shot.png](${url})`,
      `See [shot.png](${url}) here.`,
      `<img src="${url}" alt="shot.png" width="200">`,
      `<video src="${url}" controls></video>`,
      `[other.txt](${otherUrl})`,
      'Outro',
    ].join('\n\n');

    expect(stripAttachmentEmbeds(text, id)).toBe(
      `Intro\n\nSee  here.\n\n[other.txt](${otherUrl})\n\nOutro`,
    );
  });

  it('removes an image whose name holds an escaped bracket and keeps unrelated brackets', () => {
    const text = `See [the spec] and ![a\\[1.png](${url}) or [x](y)!`;

    expect(stripAttachmentEmbeds(text, id)).toBe('See [the spec] and  or [x](y)!');
  });

  it('keeps an unclosed tag and removes a video with the closing tag after it', () => {
    const text = `<img alt="none"><img src="${otherUrl}"> <video src="${url}">\n  </video> <img src="${url}"`;

    expect(stripAttachmentEmbeds(text, id)).toBe(
      `<img alt="none"><img src="${otherUrl}">  <img src="${url}"`,
    );
  });

  // Each text is as long as an issue description may be. A scan that starts over from each
  // opener takes 0.4 to 13 seconds on them.
  it('takes linear time on a description of openers that never close', () => {
    const texts = [
      '['.repeat(50_000),
      '[]('.repeat(16_666),
      '<img '.repeat(10_000),
      `<img ${id}`.repeat(1_200),
      `<video ${id}`.repeat(1_100),
    ];
    for (const text of texts) {
      const started = performance.now();
      expect(stripAttachmentEmbeds(text, id)).toBe(text.trim());
      expect(performance.now() - started).toBeLessThan(50);
    }
  });
});
