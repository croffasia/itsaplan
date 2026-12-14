import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DOCUMENT_COVER_GRADIENTS, isDocumentCover } from '@repo/editor';
import { coverGradient, randomCoverGradient } from './documentCover';

describe('document covers', () => {
  it('draws every gallery cover the API accepts from the palette, and no image', () => {
    for (const name of DOCUMENT_COVER_GRADIENTS) {
      assert.equal(isDocumentCover(name), true);
      assert.match(coverGradient(name) ?? '', /var\(--chart-/);
    }
    assert.equal(coverGradient('https://example.com/cover.png'), undefined);
    assert.ok(DOCUMENT_COVER_GRADIENTS.includes(randomCoverGradient()));
  });
});
