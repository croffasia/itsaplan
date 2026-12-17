import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildIssueBranchName } from './issuePrompt';

describe('buildIssueBranchName', () => {
  it('uses the account email and a branch-safe issue slug', async () => {
    assert.equal(
      await buildIssueBranchName(
        { identifier: 'ENG-64', title: 'Development: CI & review status' },
        { name: 'Alex', email: 'alex@example.com' },
      ),
      'alex/eng-64-development-ci-review-status',
    );
  });

  it('prefers the account username over the email and the name', async () => {
    assert.equal(
      await buildIssueBranchName(
        { identifier: 'AB-1', title: 'Add InboxPage' },
        { name: 'Ian', email: 'projects@example.com', username: 'ian' },
      ),
      'ian/ab-1-add-inboxpage',
    );
    assert.equal(
      await buildIssueBranchName(
        { identifier: 'AB-2', title: 'Fix' },
        { email: 'projects@example.com', username: null },
      ),
      'projects/ab-2-fix',
    );
  });

  it('keeps the username punctuation git allows in a branch name', async () => {
    const issue = { identifier: 'AB-1', title: 'Add InboxPage' };
    for (const username of ['ian_paschal', 'ian.paschal', 'ian.', '___']) {
      assert.equal(
        await buildIssueBranchName(issue, { email: 'projects@example.com', username }),
        `${username}/ab-1-add-inboxpage`,
      );
    }
  });

  it('strips a username git would reject as a branch prefix', async () => {
    const issue = { identifier: 'AB-1', title: 'Add InboxPage' };
    for (const username of ['.ian', 'ian..p', 'ian.lock']) {
      assert.equal(
        await buildIssueBranchName(issue, { email: 'projects@example.com', username }),
        `${username.replace(/[^a-z0-9]+/g, '')}/ab-1-add-inboxpage`,
      );
    }
    assert.equal(
      await buildIssueBranchName(issue, { email: 'projects@example.com', username: '...' }),
      'projects/ab-1-add-inboxpage',
    );
  });

  it('transliterates a title in another script', async () => {
    assert.equal(
      await buildIssueBranchName(
        { identifier: 'ENG-7', title: 'Проверить пилот' },
        { email: 'alex.smith@example.com' },
      ),
      'alexsmith/eng-7-proverit-pilot',
    );
    assert.equal(
      await buildIssueBranchName({ identifier: 'ENG-8', title: '修复登录' }, { name: 'Анна' }),
      'anna/eng-8-xiu-fu-deng-lu',
    );
  });

  it('falls back to an identifier-only branch for a title with no letters', async () => {
    assert.equal(
      await buildIssueBranchName(
        { identifier: 'ENG-9', title: '🚀 !!!' },
        { email: 'a@example.com' },
      ),
      'a/eng-9',
    );
  });
});
