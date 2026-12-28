import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseFieldText } from './fieldText';

describe('parseFieldText', () => {
  it('reads an empty field as no value', () => {
    for (const type of ['text', 'number', 'url'] as const)
      assert.equal(parseFieldText(type, '  '), null);
  });

  it('reads a number and refuses what is not a finite one', () => {
    assert.equal(parseFieldText('number', '1.05'), 1.05);
    assert.equal(parseFieldText('number', '0'), 0);
    assert.equal(parseFieldText('number', 'abc'), undefined);
    assert.equal(parseFieldText('number', '1e999'), undefined);
  });

  it('adds https to a bare address and keeps a full one', () => {
    assert.equal(parseFieldText('url', 'example.com/a'), 'https://example.com/a');
    assert.equal(parseFieldText('url', 'http://example.com'), 'http://example.com');
    assert.equal(parseFieldText('url', 'example.com/@user'), 'https://example.com/@user');
    assert.equal(parseFieldText('url', 'localhost:3000'), 'https://localhost:3000');
  });

  it('refuses text that is no web address', () => {
    assert.equal(parseFieldText('url', 'not a link'), undefined);
    assert.equal(parseFieldText('url', 'https://not%20a%20link'), undefined);
    assert.equal(parseFieldText('url', 'mailto:a@example.com'), undefined);
    assert.equal(parseFieldText('url', 'a@example.com'), undefined);
    assert.equal(parseFieldText('url', 'slack://channel?id=1'), undefined);
    assert.equal(parseFieldText('url', 'htps://example.com'), undefined);
    assert.equal(parseFieldText('url', 'javascript:alert(1)'), undefined);
  });
});
