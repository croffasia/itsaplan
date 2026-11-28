import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { webhookEventColumns, webhookEventGroups } from './webhookEventGroups';

const offered = [
  { event: 'issue.created', group: 'issue', example: { id: 1 } },
  { event: 'issue.updated', group: 'issue', example: { id: 2 } },
  { event: 'comment.created', group: 'comment', example: { id: 3 } },
  { event: 'intake_request.created', group: 'intake_request', example: { id: 4 } },
  // An extension's event in a group of the core's.
  { event: 'issue.escalated', group: 'issue', example: { id: 5 } },
];

describe('webhookEventGroups', () => {
  it('groups the events in the order the api lists the groups', () => {
    const groups = webhookEventGroups(offered, []);
    assert.deepEqual(
      groups.map((g) => [g.key, g.events.map((e) => e.event)]),
      [
        ['issue', ['issue.created', 'issue.updated', 'issue.escalated']],
        ['comment', ['comment.created']],
        ['intake_request', ['intake_request.created']],
      ],
    );
  });

  it('keeps an event no longer offered, in the group its name starts with', () => {
    const groups = webhookEventGroups(offered, ['issue.created', 'thing.done', 'comment.gone']);
    assert.deepEqual(groups.at(-1), {
      key: 'thing',
      events: [{ event: 'thing.done', example: null }],
    });
    assert.deepEqual(groups[1].events.at(-1), { event: 'comment.gone', example: null });
    assert.equal(groups[0].events.length, 3);
  });
});

describe('webhookEventColumns', () => {
  it('puts each card in the shorter column', () => {
    const card = (key: string, size: number) => ({
      key,
      events: Array.from({ length: size }, (_, i) => ({ event: `${key}.${i}`, example: null })),
    });
    const columns = webhookEventColumns([
      card('issue', 7),
      card('comment', 3),
      card('agent_run', 1),
      card('agent_workflow_run', 1),
      card('intake_request', 2),
    ]);
    assert.deepEqual(
      columns.map((column) => column.map((g) => g.key)),
      [
        ['issue', 'intake_request'],
        ['comment', 'agent_run', 'agent_workflow_run'],
      ],
    );
  });
});
