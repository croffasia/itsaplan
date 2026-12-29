import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { NewIssueDefaults } from '@/utils/project';
import issue from '../../../../../messages/en/issue.json';
import ParentLaneAdd from './ParentLaneAdd';

it('creates under the parent in its own project and the displayed cycle', () => {
  const dom = new JSDOM('<div id="root"></div>');
  const globals = {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  for (const [name, value] of Object.entries(globals))
    Object.defineProperty(globalThis, name, { configurable: true, value });
  const root = createRoot(document.querySelector('#root')!);
  const parent = { id: 41, identifier: 'WEB-9', projectId: 2, cycle: { id: 3 } } as BoardIssue;
  const calls: NewIssueDefaults[] = [];
  const project = (id: number, create: boolean) =>
    ({
      project: { id, subtasksEnabled: true },
      viewer: { role: 'member' },
      permissions: { work_items: { create } },
      plannedCycles: [{ id: 3 }, { id: 4 }],
    }) as unknown as ProjectDetail;
  const other = project(1, true);
  function render(defaults: NewIssueDefaults, own = project(2, true), readOnly = false) {
    const board = { ...other, merged: { projects: [other, own] } };
    act(() =>
      root.render(
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ issue }}>
          <ParentLaneAdd
            project={board}
            parent={parent}
            newIssueDefaults={defaults}
            onAddIssue={(values) => calls.push(values)}
            readOnly={readOnly}
          />
        </NextIntlClientProvider>,
      ),
    );
    return document.querySelector('button');
  }

  try {
    const add = render({ cycleId: 4 });
    assert.equal(add?.getAttribute('aria-label'), 'New subtask of WEB-9');
    act(() => add!.click());
    const projectAdd = render({});
    act(() => projectAdd!.click());
    const unplanned = render({ cycleId: null });
    act(() => unplanned!.click());
    assert.deepEqual(calls, [
      { projectId: 2, parentId: 41, cycleId: 4 },
      { projectId: 2, parentId: 41, cycleId: 3 },
      { projectId: 2, parentId: 41, cycleId: null },
    ]);
    assert.equal(render({}, project(2, false)), null);
    assert.equal(render({}, project(2, true), true), null);
    assert.equal(render({ cycleId: 7 }), null);
    const disabled = project(2, true);
    disabled.project.subtasksEnabled = false;
    assert.equal(render({}, disabled), null);
  } finally {
    act(() => root.unmount());
    dom.window.close();
    for (const name of Object.keys(globals)) {
      if (saved[name]) Object.defineProperty(globalThis, name, saved[name]);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
