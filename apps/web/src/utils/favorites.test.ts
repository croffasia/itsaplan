import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FavoriteEntry, FavoriteTarget } from '@/lib/api/endpoints/favorites';
import {
  favoriteHref,
  favoriteLayout,
  favoriteRows,
  hasFavorite,
  hasNewFavorite,
  moveFavoriteTo,
  moveWithin,
  placeFavorite,
  withoutFavorite,
} from './favorites';

const board = (id: number): FavoriteTarget => ({
  kind: 'board',
  id,
  title: `Board ${id}`,
  icon: null,
});
const fav = (id: number): FavoriteEntry => ({ type: 'favorite', id, target: board(id * 10) });
const folder = (id: number, ...ids: number[]): FavoriteEntry => ({
  type: 'folder',
  id,
  name: `Folder ${id}`,
  favorites: ids.map((one) => ({ id: one, target: board(one * 10) })),
});

// The list as "f<id>" for a favorite and "d<id>[...]" for a folder.
const shape = (entries: FavoriteEntry[]) =>
  entries.map((entry) =>
    entry.type === 'favorite'
      ? `f${entry.id}`
      : `d${entry.id}[${entry.favorites.map((one) => one.id).join(',')}]`,
  );

describe('favorites', () => {
  const list = [fav(1), folder(7, 2, 3), fav(4)];

  it('links each kind to its page, a Docs page to its own space', () => {
    const issue: FavoriteTarget = {
      kind: 'issue',
      id: 1,
      title: 'Fix login',
      identifier: 'MKT-3',
      sequenceNumber: 3,
      projectRef: 'eng.MKT',
      stateType: 'started',
      color: '#000',
      archived: false,
    };
    const page = (projectRef: string | null, teamRef: string | null): FavoriteTarget => ({
      kind: 'document',
      id: 8,
      title: 'Brief',
      icon: null,
      projectRef,
      teamRef,
    });
    assert.equal(favoriteHref('acme', issue), '/acme/eng/issue/MKT-3');
    assert.equal(favoriteHref('acme', board(5)), '/acme/-/boards/5');
    assert.equal(favoriteHref('acme', page('eng.MKT', null)), '/acme/eng/MKT/docs/8');
    assert.equal(favoriteHref('acme', page(null, 'eng')), '/acme/-/docs/team/eng/8');
    assert.equal(favoriteHref('acme', page(null, null)), '/acme/-/docs/workspace/8');
  });

  it("links and finds a favorite of an extension's kind as the kind says", () => {
    const flow: FavoriteTarget = {
      kind: 'extension',
      extensionKind: 'flow',
      id: 4,
      title: 'Deploy',
      projectRef: 'eng.MKT',
    };
    const kinds = {
      flow: {
        Icon: () => null,
        href: (ws: string, target: { id: number }) => `/${ws}/flows/${target.id}`,
        remove: async () => undefined,
      },
    };
    assert.equal(favoriteHref('acme', flow, kinds), '/acme/flows/4');
    assert.equal(favoriteHref('acme', flow), '/acme');
    const entries: FavoriteEntry[] = [{ type: 'favorite', id: 1, target: flow }];
    assert.equal(hasFavorite(entries, 'flow', 4), true);
    assert.equal(hasFavorite(entries, 'board', 4), false);
  });

  it('finds a favorite inside a folder and sends the layout of the list', () => {
    assert.equal(hasFavorite(list, 'board', 30), true);
    assert.equal(hasFavorite(list, 'issue', 30), false);
    assert.deepEqual(favoriteLayout(list), [
      { type: 'favorite', id: 1 },
      { type: 'folder', id: 7, favoriteIds: [2, 3] },
      { type: 'favorite', id: 4 },
    ]);
  });

  it('tells an added favorite from a move, a removal or one put back', () => {
    const known = new Set([1, 2, 3, 4]);
    assert.equal(hasNewFavorite(known, [...list, folder(8, 5)]), true);
    assert.equal(hasNewFavorite(known, list), false);
    assert.equal(hasNewFavorite(known, moveFavoriteTo(list, 4, 7)), false);
    assert.equal(hasNewFavorite(known, withoutFavorite(list, 2)), false);
    assert.equal(hasNewFavorite(known, [...list, folder(8)]), false);
  });

  it('moves an entry within its own level', () => {
    assert.deepEqual(shape(moveWithin(list, null, 0, 2)), ['d7[2,3]', 'f4', 'f1']);
    assert.deepEqual(shape(moveWithin(list, 7, 1, 0)), ['f1', 'd7[3,2]', 'f4']);
  });

  it('moves a favorite into a folder, last, and out of one, right after it', () => {
    assert.deepEqual(shape(moveFavoriteTo(list, 4, 7)), ['f1', 'd7[2,3,4]']);
    assert.deepEqual(shape(moveFavoriteTo(list, 2, null)), ['f1', 'd7[3]', 'f2', 'f4']);
  });

  it('drops a favorite beside another one, into its folder or out to the top', () => {
    assert.deepEqual(shape(placeFavorite(list, 4, 2, false)), ['f1', 'd7[4,2,3]']);
    assert.deepEqual(shape(placeFavorite(list, 1, 3, true)), ['d7[2,3,1]', 'f4']);
    assert.deepEqual(shape(placeFavorite(list, 3, 4, true)), ['f1', 'd7[2]', 'f4', 'f3']);
  });

  it('lays the list out as rows, a folded folder without what it holds', () => {
    const rows = (folded: boolean) =>
      favoriteRows(list, () => folded).map((row) => [row.sortId, row.index, row.siblings]);
    assert.deepEqual(rows(false), [
      ['favorite:1', 0, 3],
      ['folder:7', 1, 3],
      ['favorite:2', 0, 2],
      ['favorite:3', 1, 2],
      ['favorite:4', 2, 3],
    ]);
    assert.deepEqual(rows(true), [
      ['favorite:1', 0, 3],
      ['folder:7', 1, 3],
      ['favorite:4', 2, 3],
    ]);
  });

  it('takes a favorite out wherever it is', () => {
    assert.deepEqual(shape(withoutFavorite(list, 3)), ['f1', 'd7[2]', 'f4']);
    assert.deepEqual(shape(withoutFavorite(list, 1)), ['d7[2,3]', 'f4']);
  });
});
