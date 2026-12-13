import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Inbox } from 'lucide-react';
import { HOME_FAVORITES, homeMenuParts, type HomeSection } from './homeSections';

const place = (slug: string, group?: string): HomeSection => ({
  slug,
  label: slug,
  icon: Inbox,
  group,
});
const slugs = (list: { sections: HomeSection[] }[]) =>
  list.map((group) => group.sections.map((one) => one.slug));

describe('homeMenuParts', () => {
  it('lists the places with no group at the top and the groups around the favorites', () => {
    const parts = homeMenuParts({
      sections: [
        place('inbox'),
        place('boards', 'projects'),
        place('pinned', 'mine'),
        place('reports', 'projects'),
        place('workflows', 'ai-team'),
      ],
      groups: [
        { key: 'mine', label: 'Mine' },
        { key: HOME_FAVORITES, label: 'Favorites' },
        { key: 'projects', label: 'Projects' },
        { key: 'ai-team', label: 'AI Team' },
      ],
    });
    assert.deepEqual(
      parts.top.map((one) => one.slug),
      ['inbox'],
    );
    assert.deepEqual(slugs(parts.beforeFavorites), [['pinned']]);
    assert.deepEqual(slugs(parts.afterFavorites), [['boards', 'reports'], ['workflows']]);
    assert.deepEqual(
      parts.afterFavorites.map((group) => group.label),
      ['Projects', 'AI Team'],
    );
  });

  it('leaves out a group with no places and a place whose group is missing', () => {
    const parts = homeMenuParts({
      sections: [place('boards', 'projects'), place('lost', 'nowhere')],
      groups: [
        { key: HOME_FAVORITES, label: 'Favorites' },
        { key: 'projects', label: 'Projects' },
        { key: 'empty', label: 'Empty' },
      ],
    });
    assert.deepEqual(slugs(parts.afterFavorites), [['boards']]);
    assert.deepEqual(parts.beforeFavorites, []);
  });

  it('puts every group after the favorites when the menu does not place them', () => {
    const parts = homeMenuParts({
      sections: [place('boards', 'projects')],
      groups: [{ key: 'projects', label: 'Projects' }],
    });
    assert.deepEqual(slugs(parts.afterFavorites), [['boards']]);
  });
});
