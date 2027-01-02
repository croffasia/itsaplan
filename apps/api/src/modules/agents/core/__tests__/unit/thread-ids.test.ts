import { describe, it, expect } from 'bun:test';
import {
  newChatThreadId,
  isChatThreadId,
  isOwnChatThread,
  runThreadId,
} from '../../runtime/thread-ids';

describe('runThreadId', () => {
  const base = { agentId: 3, projectId: 7, issueId: null, documentId: null, scheduleId: null };

  it('scopes an issue run to the (issue, project, agent) triple', () => {
    expect(runThreadId({ ...base, issueId: 42 })).toBe('issue:42:7:3');
  });

  it('keeps the runs of an issue in two projects apart', () => {
    expect(runThreadId({ ...base, issueId: 42, projectId: 8 })).not.toBe(
      runThreadId({ ...base, issueId: 42 }),
    );
  });

  it('keeps a run for who reads no internal comments apart', () => {
    expect(runThreadId({ ...base, issueId: 42, openOnly: true })).toBe('issue:42:7:3:open');
    expect(runThreadId({ ...base, documentId: 12, openOnly: true })).toBe('document:12:7:3:open');
    expect(runThreadId({ ...base, initiativeId: 5, openOnly: true })).toBe('initiative:5:7:3:open');
    expect(runThreadId({ ...base, scheduleId: 9, openOnly: true })).toBe('schedule:9:3:open');
  });

  it('scopes a document run to the (document, project, agent) triple', () => {
    expect(runThreadId({ ...base, documentId: 12 })).toBe('document:12:7:3');
  });

  it('scopes an initiative run to the (initiative, project, agent) triple', () => {
    expect(runThreadId({ ...base, initiativeId: 5, projectId: 7 })).toBe('initiative:5:7:3');
    expect(runThreadId({ ...base, initiativeId: 5, projectId: 8 })).not.toBe(
      runThreadId({ ...base, initiativeId: 5, projectId: 7 }),
    );
  });

  it('keeps two agents on the same issue apart', () => {
    expect(runThreadId({ ...base, issueId: 42, agentId: 4 })).not.toBe(
      runThreadId({ ...base, issueId: 42 }),
    );
  });

  it('scopes a scheduled run to the (schedule, agent) pair, whatever triggered it', () => {
    expect(runThreadId({ ...base, scheduleId: 9 })).toBe('schedule:9:3');
  });

  it('keeps two agents on the same schedule apart', () => {
    expect(runThreadId({ ...base, scheduleId: 9, agentId: 4 })).not.toBe(
      runThreadId({ ...base, scheduleId: 9 }),
    );
  });

  it('prefers the issue over the schedule', () => {
    expect(runThreadId({ ...base, issueId: 42, scheduleId: 9 })).toBe('issue:42:7:3');
  });

  it('gives a run with neither a thread of its own', () => {
    expect(runThreadId(base)).toMatch(/^run:[0-9a-f-]{36}$/);
    expect(runThreadId(base)).not.toBe(runThreadId(base));
  });
});

describe('chat thread ids', () => {
  it('carries the agent and the user, and a unique id per conversation', () => {
    const first = newChatThreadId(3, 'user-1');
    expect(first.startsWith('chat:3:user-1:')).toBe(true);
    expect(newChatThreadId(3, 'user-1')).not.toBe(first);
  });

  it('recognises its own chat threads and rejects everything else', () => {
    const mine = newChatThreadId(3, 'user-1');
    expect(isOwnChatThread(mine, 3, 'user-1')).toBe(true);
    expect(isOwnChatThread(mine, 4, 'user-1')).toBe(false);
    expect(isOwnChatThread(mine, 3, 'user-2')).toBe(false);
    expect(isOwnChatThread('issue:42:7:3', 3, 'user-1')).toBe(false);
    expect(isOwnChatThread('schedule:9:3', 3, 'user-1')).toBe(false);
  });

  it('separates a chat thread from a run thread', () => {
    expect(isChatThreadId(newChatThreadId(3, 'user-1'))).toBe(true);
    expect(isChatThreadId('issue:42:7:3')).toBe(false);
    expect(isChatThreadId('schedule:9:3')).toBe(false);
    expect(isChatThreadId('run:7')).toBe(false);
  });
});
