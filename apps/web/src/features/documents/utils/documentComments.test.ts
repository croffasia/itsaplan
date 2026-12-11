import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DocumentComment } from '@/lib/api/endpoints/documents';
import { byPlaceInPage } from './documentComments';

const thread = (id: string, from: number | null, createdAt: string, orphaned = false) =>
  ({ id, from, createdAt, orphaned }) as DocumentComment;

describe('byPlaceInPage', () => {
  it('orders threads by their text in the page, then the rest oldest first', () => {
    const threads = [
      thread('page', null, '2026-12-03'),
      thread('gone', 2, '2026-12-02', true),
      thread('c', 40, '2026-12-01'),
      thread('a', 5, '2026-12-04'),
    ];
    assert.deepEqual(
      threads.sort(byPlaceInPage).map((item) => item.id),
      ['a', 'c', 'gone', 'page'],
    );
  });
});
