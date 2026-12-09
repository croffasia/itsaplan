import { describe, expect, it } from 'bun:test';
import { messageFor, plain } from '../../post';

describe('Mattermost posts', () => {
  it('takes mentions and Markdown out of user-written text', () => {
    expect(plain('Hi @all, see [x](http://evil) `code`')).toBe(
      'Hi @​all, see \\[x\\]\\(http://evil\\) \\`code\\`',
    );
  });

  it('skips a deleted comment and an event it does not know', () => {
    expect(messageFor('comment.deleted', {}, 'Ann', null)).toBeNull();
    expect(messageFor('project.renamed', {}, 'Ann', null)).toBeNull();
  });

  it('names who did it and cuts a long comment', () => {
    const message = messageFor(
      'comment.created',
      {
        body: 'x'.repeat(500),
        url: 'https://plan/c',
        issue: { identifier: 'A-1', title: 'T', url: null },
      },
      'Ann',
      null,
    )!;
    expect(message).toStartWith(':speech_balloon: Ann commented on [A-1](https://plan/c) T');
    expect(message.length).toBeLessThan(400);
  });
});
