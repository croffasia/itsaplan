import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Inbox } from 'lucide-react';
import { stillMenuIcon } from '@/lib/menuIcon';
import {
  homeRail,
  sectionSpace,
  spaceGroups,
  type HomeMenu,
  type HomeSection,
} from './homeSections';

const icon = stillMenuIcon(Inbox);
const place = (slug: string, group?: string): HomeSection => ({ slug, label: slug, icon, group });
const space = (key: string) => ({ key, label: key, icon });
const Draw = () => null;

const menu: HomeMenu = {
  spaces: [space('home'), space('projects'), space('ai-team')],
  groups: [
    { key: 'favorites', space: 'home', Component: Draw },
    { key: 'across', space: 'home', label: 'Across projects' },
    { key: 'empty', space: 'home', label: 'Empty' },
    { key: 'tree', space: 'projects', Component: Draw },
    { key: 'ai-team', space: 'ai-team' },
  ],
  sections: [
    place('inbox'),
    place('boards', 'across'),
    place('requests'),
    place('schedules', 'ai-team'),
    place('reports', 'across'),
    place('lost', 'nowhere'),
  ],
};

describe('homeRail', () => {
  it('puts the places with no group after the first space', () => {
    assert.deepEqual(
      homeRail(menu).map((item) => ('space' in item ? item.space.key : item.section.slug)),
      ['home', 'inbox', 'requests', 'projects', 'ai-team'],
    );
  });
});

describe('spaceGroups', () => {
  it('lists the groups of a space with their places, and drops an empty list', () => {
    const groups = spaceGroups(menu, 'home');
    assert.deepEqual(
      groups.map((group) => [group.key, group.sections.map((one) => one.slug)]),
      [
        ['favorites', []],
        ['across', ['boards', 'reports']],
      ],
    );
  });
});

describe('sectionSpace', () => {
  it('is the space of the place’s group, none for a place on the rail, else Home', () => {
    assert.equal(sectionSpace(menu, 'schedules'), 'ai-team');
    assert.equal(sectionSpace(menu, 'boards'), 'home');
    assert.equal(sectionSpace(menu, 'inbox'), null);
    assert.equal(sectionSpace(menu, 'api'), 'home');
    assert.equal(sectionSpace(menu, 'lost'), 'home');
    assert.equal(sectionSpace(menu, null), 'home');
  });
});
