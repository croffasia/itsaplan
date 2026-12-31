import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ApprovalAction } from '@/lib/api/endpoints/agentApprovals';
import { APP_GROUP, approvalActionNote, approvalEntries, approvalGroups } from './approvalActions';

const action = (name: string, over: Partial<ApprovalAction> = {}): ApprovalAction => ({
  action: name,
  title: name,
  description: '',
  group: APP_GROUP,
  groupLabel: null,
  effect: 'write',
  ask: false,
  ...over,
});

describe('approvalActionNote', () => {
  it('keeps the first sentence, unless it repeats the title', () => {
    const note = (title: string, description: string) => approvalActionNote({ title, description });
    assert.equal(
      note('Delete a checklist', 'Delete a checklist and all its items. Pass its id.'),
      'Delete a checklist and all its items.',
    );
    assert.equal(note('Delete a column', "Delete a column. mode 'move' moves its issues."), '');
    assert.equal(
      note('Send a message', 'Send a message to a channel'),
      'Send a message to a channel',
    );
  });
});

describe('approvalGroups', () => {
  it('lists custom MCP servers, whose tools are not in the catalog, and no other integration without tools', () => {
    const integration = (key: string) => ({
      key,
      label: key,
      description: '',
      kind: 'tool' as const,
      credentialSchema: [],
      tools: [],
    });
    const groups = approvalGroups([integration('mcp_server'), integration('storage')], [], {
      app: 'Built-in',
      own: 'Custom tools',
    });
    assert.deepEqual(
      groups.map((group) => group.key),
      [APP_GROUP, 'mcp_server'],
    );
    const [entry] = approvalEntries(
      groups,
      [action('mcp_server:wipe', { group: 'mcp_server' })],
      [],
      '',
      (effect) => effect,
    );
    assert.deepEqual(
      entry!.tools.map((tool) => tool.toolKey),
      ['mcp_server:wipe'],
    );
  });
});

describe('approvalEntries', () => {
  const groups = approvalGroups([], ['http'], { app: 'Built-in', own: 'Custom tools' });
  const entries = (query: string, actions: ApprovalAction[]) =>
    approvalEntries(groups, actions, ['update_issue'], query, (effect) => effect);

  it('lists what cannot be taken back first, and leaves out a group with no actions', () => {
    const [app, ...rest] = entries('', [
      action('update_issue'),
      action('delete_issue', { effect: 'delete', ask: true }),
    ]);
    assert.deepEqual(rest, []);
    assert.deepEqual(
      app!.tools.map((tool) => [tool.toolKey, tool.group]),
      [
        ['delete_issue', 'delete'],
        ['update_issue', 'write'],
      ],
    );
    assert.deepEqual(app!.added, ['delete_issue']);
    assert.deepEqual(
      app!.pending.map((tool) => tool.toolKey),
      ['update_issue'],
    );
  });

  it('finds an action by its words in any order', () => {
    const [app] = entries('issue delete', [
      action('a', { title: 'Delete an issue' }),
      action('b', { title: 'Delete a label' }),
    ]);
    assert.deepEqual(
      app!.tools.map((tool) => tool.toolKey),
      ['a'],
    );
  });
});
