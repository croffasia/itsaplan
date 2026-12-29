import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { Permissions } from '@/lib/api/endpoints/roles';
import { commentAccess } from './commentAccess';

it('keeps commenting independent from issue edits and internal access', () => {
  const permissions = {
    work_items: { read: true, edit: false },
    issue_comments: { create: true },
    internal_comments: { read: false, create: false },
  } as Permissions;
  assert.deepEqual(commentAccess(permissions), {
    comment: true,
    attach: false,
    readInternal: false,
    writeInternal: false,
  });
  permissions.work_items.edit = true;
  permissions.issue_comments.create = false;
  permissions.internal_comments.read = true;
  assert.deepEqual(commentAccess(permissions), {
    comment: false,
    attach: true,
    readInternal: true,
    writeInternal: false,
  });
  permissions.internal_comments.create = true;
  assert.equal(commentAccess(permissions).writeInternal, true);
  permissions.work_items.read = false;
  permissions.issue_comments.create = true;
  const access = commentAccess(permissions);
  assert.equal(access.comment || access.readInternal || access.writeInternal, false);
});

it('keeps legacy issue editors able to comment without exposing internal comments', () => {
  const permissions = { work_items: { read: true, edit: true } } as Permissions;
  assert.deepEqual(commentAccess(permissions), {
    comment: true,
    attach: true,
    readInternal: false,
    writeInternal: false,
  });
});
