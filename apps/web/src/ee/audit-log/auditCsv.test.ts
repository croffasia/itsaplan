import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { auditActionLabel, auditDetails } from './auditActionLabel';
import { auditCsv } from './auditCsv';
import type { AuditEvent } from './useAuditLog';

const event = {
  id: 1,
  createdAt: '2026-12-01T10:00:00.000Z',
  action: 'project.deleted',
  actorName: 'Ann "A" Lee',
  actorEmail: 'ann@example.com',
  target: '=HYPERLINK("x")',
  place: 'HUB',
  ip: '203.0.113.7',
  userAgent: null,
  details: { projectId: 4, name: 'Hub' },
} as unknown as AuditEvent;

describe('auditCsv', () => {
  it('quotes cells, escapes quotes and defuses formulas', () => {
    const [header, row] = auditCsv([event]).split('\r\n');
    assert.equal(header, 'createdAt,action,actorName,actorEmail,target,place,ip,userAgent,details');
    assert.ok(row!.includes('"Ann ""A"" Lee"'));
    assert.ok(row!.includes(`"'=HYPERLINK(""x"")"`));
    assert.ok(row!.includes('"{""projectId"":4,""name"":""Hub""}"'));
    assert.ok(row!.includes(',"",'));
  });
});

describe('auditActionLabel', () => {
  it('turns an action name into a sentence', () => {
    assert.equal(auditActionLabel('project.member.role_changed'), 'Project member role changed');
    assert.equal(auditActionLabel('team.ai.mcp_enabled'), 'Team AI MCP enabled');
  });

  it('lists details without ids', () => {
    assert.equal(
      auditDetails({ projectId: 4, name: 'Hub', changed: ['name', 'key'] }),
      'name: Hub · changed: name, key',
    );
  });
});
