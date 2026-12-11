import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { homePath, homeSectionPath, issuePath, workspaceRootPath } from './paths';

describe('paths', () => {
  it('starts with the workspace slug', () => {
    assert.equal(issuePath('acme', 'ops.MKT', 42), '/acme/ops/issue/MKT-42');
    assert.equal(homeSectionPath('acme', 'inbox'), '/acme/-/inbox');
  });

  it('stays on this origin where no workspace is known', () => {
    assert.equal(workspaceRootPath(''), '');
    assert.equal(issuePath('', 'ops.MKT', 42), '/ops/issue/MKT-42');
    assert.equal(homePath(''), '/');
    assert.equal(homeSectionPath('', 'inbox'), '/-/inbox');
  });
});
