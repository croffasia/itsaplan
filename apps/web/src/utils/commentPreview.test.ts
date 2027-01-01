import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { commentPreview } from './commentPreview';

describe('commentPreview', () => {
  it('keeps handles and words as written', () => {
    assert.equal(
      commentPreview('@john_doe and @qa__bot_ set snake_case to 2*3~4'),
      '@john_doe and @qa__bot_ set snake_case to 2*3~4',
    );
  });

  it('drops the emphasis marks', () => {
    assert.equal(
      commentPreview('**bold** _it_ *it* ~~gone~~ foo**bar** **@bob**, __@ana__'),
      'bold it it gone foobar @bob, @ana',
    );
  });
});
