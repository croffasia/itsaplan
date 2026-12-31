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
});
