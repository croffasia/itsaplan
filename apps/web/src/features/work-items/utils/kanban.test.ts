import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import { buildGroups, type GroupLabels } from '@/utils/project';
import type { GroupField } from '@/utils/viewSettings';
import { columnDragId, draggedIds } from './dnd';
import { boardCollision, buildColumnGroups, swimlaneCollision } from './kanban';

const project = {
  columns: [
    { id: 1, name: 'Backlog', stateType: 'backlog', color: '#111' },
    { id: 2, name: 'Todo', stateType: 'unstarted', color: '#222' },
    { id: 3, name: 'In Progress', stateType: 'started', color: '#333' },
  ],
  issueTypes: [],
  assignees: [{ kind: 'member', userId: 'me', name: 'Me', canAssign: true }],
  plannedCycles: [
    { id: 1, name: 'Running', status: 'active' },
    { id: 2, name: 'Next', status: 'upcoming' },
  ],
  issues: [
    { id: 1, initiative: { id: 7, title: 'Done', status: 'completed' } },
    { id: 2, initiative: { id: 8, title: 'Planned', status: 'planned' } },
    { id: 3, initiative: null, cycle: { id: 3, name: 'Finished' } },
  ],
} as unknown as ProjectDetail;

const labels = {} as GroupLabels;

const keys = (build: typeof buildGroups, group: GroupField, statusOrder?: number[]) =>
  build(project, group, labels, EMPTY_FILTER_SET, statusOrder).map((g) => g.key);

describe('the group of issues with no value', () => {
  it('is the last one', () => {
    assert.deepEqual(keys(buildGroups, 'initiative'), ['i8', 'i7', 'i-none']);
    assert.deepEqual(keys(buildGroups, 'cycle'), ['y2', 'y1', 'y3', 'y-none']);
  });

  it('leads the columns of a board by initiative or by cycle, and no others', () => {
    assert.deepEqual(keys(buildColumnGroups, 'initiative'), ['i-none', 'i8', 'i7']);
    assert.deepEqual(keys(buildColumnGroups, 'cycle'), ['y-none', 'y2', 'y1', 'y3']);
    assert.deepEqual(keys(buildColumnGroups, 'assignee'), ['ame', 'a-none']);
  });

  it('orders status columns by statusOrder', () => {
    assert.deepEqual(keys(buildColumnGroups, 'status', [3, 1]), ['c3', 'c1', 'c2']);
  });
});

describe('boardCollision', () => {
  // All measured rectangles overlap. The browser reports the actual stacking order.
  function drop(stack: string[], enabled: string[]) {
    const { window } = new JSDOM();
    const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
    try {
      const elements = stack.map((id) => {
        const el = window.document.createElement('div');
        if (id === 'layer') el.setAttribute('data-board-drop-layer', '');
        return el;
      });
      window.document.elementsFromPoint = () => elements;
      Object.defineProperty(globalThis, 'document', { configurable: true, value: window.document });
      const rect = { x: 0, y: 0, top: 0, left: 0, bottom: 60, right: 60, width: 60, height: 60 };
      return boardCollision({
        active: {
          id: 1,
          data: { current: {} },
          rect: { current: { initial: rect, translated: rect } },
        },
        collisionRect: rect,
        pointerCoordinates: { x: 30, y: 30 },
        droppableRects: new Map(enabled.map((id) => [id, rect])),
        droppableContainers: enabled.map((id) => ({
          id,
          key: id,
          disabled: false,
          data: { current: {} },
          rect: { current: rect },
          node: { current: elements[stack.indexOf(id)] },
        })),
      }).map((hit) => hit.id);
    } finally {
      if (original) Object.defineProperty(globalThis, 'document', original);
      else Reflect.deleteProperty(globalThis, 'document');
      window.close();
    }
  }

  it('appends to a pinned column over a card scrolled behind it', () => {
    assert.deepEqual(
      drop(['col:pinned', 'layer', 'card:2', 'col:other'], ['card:2', 'col:other', 'col:pinned']),
      ['col:pinned'],
    );
  });

  it('ignores a drop on a collapsed pinned column', () => {
    assert.deepEqual(drop(['layer', 'card:2', 'col:other'], ['card:2', 'col:other']), []);
  });

  it('does not move a card in its own project through a closed project zone', () => {
    assert.deepEqual(
      drop(['zone:closed', 'layer', 'card:2', 'col:own'], ['card:2', 'col:own']),
      [],
    );
  });

  it('keeps the visible project zone and insert slot ahead of the column', () => {
    assert.deepEqual(
      drop(['zone:ops', 'layer', 'card:2', 'col:own'], ['col:own', 'card:2', 'zone:ops']),
      ['zone:ops'],
    );
    assert.deepEqual(drop(['card:2', 'col:own', 'layer'], ['col:own', 'card:2']), ['card:2']);
  });

  it('ignores column-reorder targets during card drags and matches only column targets during column drags', () => {
    const colA = columnDragId(1);
    const colB = columnDragId(2);
    assert.deepEqual(drop([colA, 'card:2', 'col:own'], [colA, 'card:2', 'col:own']), ['card:2']);

    const rectA = { x: 0, y: 0, top: 0, left: 0, bottom: 60, right: 100, width: 100, height: 60 };
    const rectB = {
      x: 120,
      y: 0,
      top: 0,
      left: 120,
      bottom: 60,
      right: 220,
      width: 100,
      height: 60,
    };
    const active = {
      id: colA,
      data: { current: { kind: 'column' } },
      rect: { current: { initial: rectA, translated: rectB } },
    };
    assert.deepEqual(draggedIds(active), []);

    const args = {
      active,
      collisionRect: rectB,
      pointerCoordinates: { x: 170, y: 30 },
      droppableRects: new Map([
        ['card:2', rectB],
        [colA, rectA],
        [colB, rectB],
      ]),
      droppableContainers: [
        {
          id: 'card:2',
          key: 'card:2',
          disabled: false,
          data: { current: {} },
          rect: { current: rectB },
          node: { current: null },
        },
        {
          id: colA,
          key: colA,
          disabled: false,
          data: { current: {} },
          rect: { current: rectA },
          node: { current: null },
        },
        {
          id: colB,
          key: colB,
          disabled: false,
          data: { current: {} },
          rect: { current: rectB },
          node: { current: null },
        },
      ],
    };
    assert.equal(boardCollision(args)[0]?.id, colB);
    assert.equal(swimlaneCollision(args)[0]?.id, colB);
  });
});
