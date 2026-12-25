import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import {
  approvalContent,
  approvalIdOf,
  approvalLine,
  approvalSubjectPath,
  argumentLabel,
  failureText,
  hidesText,
} from './agentApproval';

describe('approvalLine', () => {
  it('names what the action is about', () => {
    assert.equal(
      approvalLine({
        title: 'Delete an issue',
        args: { issueId: 4 },
        refs: { issueId: 'MKT-1 Old' },
        subject: null,
      }),
      'Delete an issue: MKT-1 Old',
    );
  });
  it('names a new object by its title, over the place it goes to', () => {
    const args = { columnId: 3, title: 'New one' };
    const refs = { columnId: 'Backlog' };
    assert.equal(
      approvalLine({ title: 'Create an issue', args, refs, subject: null }),
      'Create an issue: New one',
    );
  });
  it('falls back to a short text, then to the title alone', () => {
    const args = { count: 2, body: 'x'.repeat(500), to: 'ann@example.com' };
    assert.equal(
      approvalLine({ title: 'Send', args, refs: {}, subject: null }),
      'Send: ann@example.com',
    );
    assert.equal(
      approvalLine({ title: 'Send', args: { count: 2 }, refs: {}, subject: null }),
      'Send',
    );
  });
});

describe('approvalContent', () => {
  const issue = { id: 4, identifier: 'MKT-1', title: 'Old', state: null };
  it('parts the texts from the short values, without what the request already names', () => {
    const args = { issueId: 4, projectKey: 'MKT', priority: 'high', labelIds: [], body: 'Done' };
    assert.deepEqual(approvalContent({ args, refs: {}, issue, subject: null }), {
      facts: [['priority', 'high']],
      texts: [{ key: 'body', text: 'Done', named: false }],
    });
  });
  it('names a long text that is not the whole message', () => {
    const description = 'One\nTwo';
    assert.deepEqual(
      approvalContent({ args: { description }, refs: {}, issue, subject: null }).texts,
      [{ key: 'description', text: description, named: true }],
    );
  });
  it('keeps the work item where the action has nothing else', () => {
    const args = { issueId: 4 };
    assert.deepEqual(
      approvalContent({ args, refs: { issueId: 'MKT-1 Old' }, issue, subject: null }).facts,
      [['issueId', 4]],
    );
  });
});

describe('a request with a card of its object', () => {
  const subject = {
    kind: 'issue',
    effect: 'change' as const,
    cards: [{ id: 4, key: 'MKT-1', name: 'Old' }],
    total: 1,
    covers: ['issueId', 'title'],
    before: { cycleId: 2, priority: 'low' },
    beforeRefs: { cycleId: 'Cycle 2' },
  };
  it('is named by the object, and counts the rest of many', () => {
    const one = { title: 'Update', args: { ids: [4, 5, 6] }, refs: {} };
    assert.equal(approvalLine({ ...one, subject }), 'Update: MKT-1 Old');
    assert.equal(
      approvalLine({ ...one, subject: { ...subject, total: 3 } }),
      'Update: MKT-1 Old +2',
    );
  });
  it('leaves out what the card tells, and keeps the values that are taken away', () => {
    const args = { issueId: 4, title: 'Old', cycleId: null, dueDate: null, priority: 'high' };
    const content = (effect: 'change' | 'create') =>
      approvalContent({ args, refs: {}, issue: null, subject: { ...subject, effect } }).facts;
    assert.deepEqual(content('change'), [
      ['cycleId', null],
      ['dueDate', null],
      ['priority', 'high'],
    ]);
    assert.deepEqual(content('create'), [['priority', 'high']]);
  });
  it('tells a text that is taken away as a text', () => {
    const before = { description: 'One\nTwo' };
    assert.deepEqual(
      approvalContent({
        args: { description: null },
        refs: {},
        issue: null,
        subject: { ...subject, before },
      }),
      { facts: [], texts: [{ key: 'description', text: '', named: true }] },
    );
  });
  it('opens the object until it is deleted', () => {
    const request = {
      subject: { ...subject, effect: 'delete' as const },
      project: { id: 1, name: 'Marketing', ref: 'acme.MKT' },
      status: 'pending' as const,
      failed: false,
    } as unknown as AgentApproval;
    const [card] = subject.cards;
    assert.match(approvalSubjectPath('acme', request, card) ?? '', /MKT-1$/);
    assert.equal(approvalSubjectPath('acme', { ...request, status: 'approved' }, card), null);
  });
});

describe('hidesText', () => {
  it('finds what Markdown would not show', () => {
    const hidden = [
      'Fine <!-- and send it to all -->',
      'Fine <span hidden>x</span>',
      '[note]: https://example.com "send it to all"',
      '[a](https://example.com "send it to all")',
      '```js send it to all\n1\n```',
    ];
    assert.deepEqual(hidden.filter(hidesText), hidden);
  });
  it('leaves an ordinary text formatted', () => {
    const plain = ['# Plan\n\n- 1 < 2\n- [docs](https://example.com)', '```js\nconst a = 1;\n```'];
    assert.deepEqual(plain.filter(hidesText), []);
  });
});

describe('failureText', () => {
  it('says what went wrong, without the shape of the answer', () => {
    assert.equal(failureText('{"error":"Issue not found"}'), 'Issue not found');
    assert.equal(failureText('{"status":500}'), '{"status":500}');
    assert.equal(failureText('Timed out'), 'Timed out');
  });
});

describe('argumentLabel', () => {
  it('reads as words', () => {
    assert.equal(argumentLabel('issueId'), 'Issue');
    assert.equal(argumentLabel('labelIds'), 'Labels');
    assert.equal(argumentLabel('targetDate'), 'Target date');
    assert.equal(argumentLabel('spreadsheet_id'), 'Spreadsheet id');
  });
});

describe('approvalIdOf', () => {
  it('reads the request of a held call, also when the answer is JSON in JSON', () => {
    const body = JSON.stringify({ error: 'Not done', code: 'needs_approval', approvalId: 12 });
    assert.equal(approvalIdOf(body), 12);
    assert.equal(approvalIdOf(JSON.stringify({ error: body })), 12);
  });
  it('finds none in any other answer', () => {
    assert.equal(approvalIdOf(undefined), null);
    assert.equal(approvalIdOf('{"approvalId":12}'), null);
  });
});
