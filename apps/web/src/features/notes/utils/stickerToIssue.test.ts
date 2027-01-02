import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NoteSticker } from '@/lib/api/endpoints/noteBoards';
import { stickerToIssue } from './stickerToIssue';

const sticker = (title: string, body: string) => ({ title, body }) as NoteSticker;

describe('stickerToIssue', () => {
  it('keeps the checklist marks in the description', () => {
    const note = sticker('Launch', '- [ ] Write the post\n- [x] Pick a date');
    assert.deepEqual(stickerToIssue(note), {
      title: 'Launch',
      description: '- [ ] Write the post\n- [x] Pick a date',
    });
  });

  it('takes the title from a first checklist line without its mark', () => {
    const note = sticker('', '- [x] Pick a date\n- [ ] Write the post');
    assert.deepEqual(stickerToIssue(note), {
      title: 'Pick a date',
      description: '- [ ] Write the post',
    });
  });

  it('shortens a first line too long for a title and keeps all of it in the description', () => {
    const line = '📎'.repeat(251);
    assert.deepEqual(stickerToIssue(sticker('', `- ${line}\nNext`)), {
      title: '📎'.repeat(120),
      description: `- ${line}\nNext`,
    });
  });

  it('shortens a note title too long for an issue and keeps all of it in the description', () => {
    const title = 'a'.repeat(501);
    assert.deepEqual(stickerToIssue(sticker(title, 'Body')), {
      title: 'a'.repeat(120),
      description: `${title}\n\nBody`,
    });
  });

  it('keeps a title of exactly the longest length', () => {
    const line = 'a'.repeat(500);
    assert.deepEqual(stickerToIssue(sticker('', `${line}\nNext`)), {
      title: line,
      description: 'Next',
    });
  });
});
