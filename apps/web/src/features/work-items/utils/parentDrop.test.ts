import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import { dropMoveTarget, localDrop, mergeProjects } from '@/utils/mergedProjects';
import { groupIssues, type GroupLabels } from '@/utils/project';
import { defaultViewSettings } from '@/utils/viewSettings';
import { swimlaneGrid } from './swimlaneGrid';
import { buildColumnGroups } from './kanban';
import { parentDrop } from './parentDrop';
import { parentLanes } from './parentLanes';

function project(id: number, edit: boolean): ProjectDetail {
  return {
    project: { id, teamId: 1, availableFeatures: [] },
    viewer: { role: 'member' },
    permissions: { work_items: { edit, create: true, delete: edit } },
    columns: [
      { id: id * 10, name: 'Todo', stateType: 'unstarted' },
      { id: id * 10 + 1, name: 'Done', stateType: 'completed' },
    ],
    issueTypes: [],
    labels: [],
    labelGroups: [],
    assignees: [],
    issues: [],
    plannedCycles: [],
  } as unknown as ProjectDetail;
}

function card(id: number, projectId: number, columnId: number, parentId: number | null = null) {
  return { id, projectId, columnId, parentId } as BoardIssue;
}

const columns = (detail: ProjectDetail) =>
  buildColumnGroups(detail, 'status', {} as GroupLabels, EMPTY_FILTER_SET);

describe('drops on parent swimlanes', () => {
  const web = project(1, true);
  const api = project(2, true);
  api.columns.push({ ...api.columns[0], id: 22, name: 'Review', stateType: 'started' });
  const board = mergeProjects([web, api, project(3, false)], { id: 1, name: 'Sprint' })!;
  const groups = columns(board);
  const done = groups.find((g) => g.name === 'Done')!;

  it('moves only the selected descendants of a parent outside the sprint', () => {
    const story = card(1, 1, 10);
    const task = card(2, 1, 10, 1);
    const child = card(3, 1, 11, 2);
    const sibling = card(4, 1, 10, 1);
    const other = card(5, 1, 10, 6);
    const visible = [task, child, sibling, other];
    const [lane, another] = parentLanes(visible, [story, ...visible, card(6, 1, 10)]);
    const statuses = columns(web);
    const target = statuses.find((g) => g.name === 'Done')!;
    assert.deepEqual(groupIssues(statuses, lane.issues, 'status').get(target.key), [child]);
    assert.deepEqual(target.assign, { patch: { columnId: 11 }, fields: [] });
    assert.equal(parentDrop(web, lane, target.assign, [task.id, sibling.id]), true);
    assert.equal(parentDrop(web, lane, target.assign, [story.id]), false);
    assert.equal(parentDrop(web, another, target.assign, [task.id]), false);
    assert.equal(parentDrop(web, lane, target.assign, [task.id, other.id]), false);
    assert.equal(parentDrop(web, lane, target.assign, []), false);
    assert.equal(parentDrop(web, lane, null, [task.id]), false);
    assert.equal(
      parentDrop(web, lane, { patch: {}, fields: [], stateType: 'started' }, [task.id]),
      false,
    );
  });

  it('only assigns status within one lane and keeps empty parents when empty columns are hidden', () => {
    const story = card(1, 1, 10);
    const child = card(2, 1, 11, 1);
    const other = card(3, 1, 10);
    const visible = [story, child, other];
    const parents = parentLanes(visible, [...visible, card(4, 1, 10, 3)]);
    const grid = swimlaneGrid(
      { ...web, issues: visible },
      { ...defaultViewSettings('kanban'), parentSwimlanes: true, showEmptyGroups: false },
      EMPTY_FILTER_SET,
      {} as GroupLabels,
      parents,
    );
    assert.deepEqual(
      grid.columns.map((c) => c.name),
      ['Done'],
    );
    assert.deepEqual(
      grid.lanes.map((l) => l.count),
      [1, 0],
    );
    assert.deepEqual(grid.assignment(parents[0], grid.columns[0], [child.id]), {
      patch: { columnId: 11 },
      fields: [],
    });
    assert.equal(grid.assignment(parents[1], grid.columns[0], [child.id]), undefined);
  });

  it('maps shared status columns locally and checks edit rights on every selected card', () => {
    const cards = [card(1, 1, 10), card(2, 2, 21), card(3, 3, 30), card(4, 4, 40)];
    const [lane] = parentLanes(cards, cards);
    assert.deepEqual(groupIssues(groups, lane.issues, 'status').get(done.key), [cards[1]]);
    assert.equal(parentDrop(board, lane, done.assign, [1, 2]), true);
    assert.deepEqual(localDrop(board, api, done.assign!), { patch: { columnId: 21 } });
    assert.equal(parentDrop(board, lane, done.assign, [1, 3]), false);
    assert.equal(parentDrop(board, lane, done.assign, [4]), false);
  });

  it('refuses implicit and explicit project moves even if the member can move issues', () => {
    const cards = [card(1, 1, 10), card(2, 2, 20)];
    const [lane] = parentLanes(cards, cards);
    const review = groups.find((g) => g.name === 'Review')!.assign!;
    assert.equal(dropMoveTarget(board, web, review)?.target, api);
    assert.equal(parentDrop(board, lane, review, [2]), true);
    assert.equal(parentDrop(board, lane, review, [1, 2]), false);
    assert.equal(parentDrop(board, lane, { ...done.assign!, projectId: 2 }, [1]), false);
  });
});
