import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { readQuickAddProject, writeQuickAddProject } from './quickAddProject';

const globals = globalThis as Record<string, unknown>;

describe('quick add project', () => {
  afterEach(() => {
    delete globals.window;
    delete globals.localStorage;
  });

  it('keeps the pick in this tab when the browser refuses to store it', () => {
    globals.window = {};
    globals.localStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };

    writeQuickAddProject(7, 3);

    assert.equal(readQuickAddProject(7), 3);
    assert.equal(readQuickAddProject(8), null);
  });
});
