import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  WIDGET_DEFAULTS,
  addBelow,
  addOnTop,
  createWidget,
  normalizeWidget,
  rowsFor,
  stackLayout,
  type WidgetInstance,
} from './dashboardWidgets';

function widget(id: string, x: number, y: number, w: number, h = 3): WidgetInstance {
  return { id, type: 'stat', x, y, w, h };
}

describe('stackLayout', () => {
  it('pairs quarter-width tiles and gives everything wider the full width', () => {
    const stacked = stackLayout([
      widget('a', 0, 0, 3),
      widget('b', 3, 0, 3),
      widget('c', 6, 0, 3),
      widget('d', 0, 3, 6, 6),
    ]);
    assert.deepEqual(
      stacked.map((w) => [w.id, w.x, w.y, w.w, w.h]),
      [
        ['a', 0, 0, 1, 3],
        ['b', 1, 0, 1, 3],
        ['c', 0, 3, 1, 3],
        ['d', 0, 6, 2, 6],
      ],
    );
  });

  it('keeps the saved reading order, top row first', () => {
    const stacked = stackLayout([widget('bottom', 0, 5, 12), widget('top', 6, 0, 12)]);
    assert.deepEqual(
      stacked.map((w) => w.id),
      ['top', 'bottom'],
    );
  });
});

describe('content height', () => {
  it('gives a new widget a height that follows its content', () => {
    assert.equal(createWidget('stat', WIDGET_DEFAULTS.stat).autoHeight, true);
  });

  it('keeps the setting through a load and leaves a saved widget without it fixed', () => {
    assert.equal(normalizeWidget({ ...widget('a', 0, 0, 6), autoHeight: true }).autoHeight, true);
    assert.equal('autoHeight' in normalizeWidget(widget('b', 0, 0, 6)), false);
  });

  it('takes the rows a height in pixels needs, the gaps between them counted', () => {
    // A span of h rows is h * 40 px plus (h - 1) gaps of 16 px.
    assert.equal(rowsFor(152), 3);
    assert.equal(rowsFor(153), 4);
    assert.equal(rowsFor(10), 2);
  });
});

describe('addOnTop', () => {
  it('puts the widget at the top start corner and moves every other one down by its height', () => {
    const added = widget('new', 4, 9, 6, 5);
    const placed = addOnTop([widget('a', 0, 0, 6), widget('b', 6, 2, 6)], added);
    assert.deepEqual(
      placed.map((w) => [w.id, w.x, w.y]),
      [
        ['new', 0, 0],
        ['a', 0, 5],
        ['b', 6, 7],
      ],
    );
  });
});

describe('addBelow', () => {
  it('puts the widget under the one above it, in its columns, and moves the rest down', () => {
    const a = widget('a', 0, 0, 6, 4);
    const placed = addBelow(
      [a, widget('b', 6, 0, 6, 9), widget('c', 0, 4, 6), widget('d', 6, 9, 6)],
      a,
      widget('copy', 0, 0, 6, 4),
    );
    assert.deepEqual(
      placed.map((w) => [w.id, w.x, w.y]),
      [
        ['a', 0, 0],
        ['copy', 0, 4],
        ['b', 6, 0],
        ['c', 0, 8],
        ['d', 6, 13],
      ],
    );
  });

  it('keeps it before a widget whose saved row overlaps the one above it', () => {
    const a = widget('a', 0, 0, 6, 7);
    const placed = addBelow([a, widget('feed', 0, 5, 6)], a, widget('copy', 0, 0, 6, 7));
    assert.deepEqual(
      placed.map((w) => [w.id, w.y]),
      [
        ['a', 0],
        ['copy', 7],
        ['feed', 12],
      ],
    );
  });
});
