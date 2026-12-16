import { describe, expect, it } from 'bun:test';
import { detectProvider } from '../../providers';

describe('repository provider events', () => {
  it('normalizes a GitLab pipeline event', () => {
    const headers = { 'x-gitlab-event': 'Pipeline Hook' };
    const provider = detectProvider(headers)!;
    expect(provider.key(headers)).toBe('gitlab');
    expect(
      provider.parse(
        {
          object_kind: 'pipeline',
          object_attributes: {
            id: 19,
            status: 'failed',
            ref: 'feature/site',
            url: 'https://gitlab.com/acme/site/-/pipelines/19',
          },
          merge_request: { iid: 7, source_branch: 'feature/site' },
          project: {
            path_with_namespace: 'acme/site',
            web_url: 'https://gitlab.com/acme/site',
          },
        },
        headers,
      ),
    ).toEqual([
      {
        kind: 'pipeline',
        repo: 'acme/site',
        pullRequestNumber: 7,
        headSha: null,
        status: 'failed',
        url: 'https://gitlab.com/acme/site/-/pipelines/19',
      },
    ]);
  });

  it('uses the GitLab merge commit SHA after a merge', () => {
    const headers = { 'x-gitlab-event': 'Merge Request Hook' };
    const provider = detectProvider(headers)!;
    expect(
      provider.parse(
        {
          object_kind: 'merge_request',
          object_attributes: {
            iid: 7,
            action: 'merge',
            title: 'Release',
            source_branch: 'release/production',
            target_branch: 'main',
            last_commit: { id: 'source-head' },
            merge_commit_sha: 'merge-head',
          },
          project: { path_with_namespace: 'acme/site', default_branch: 'main' },
        },
        headers,
      ),
    ).toMatchObject([{ kind: 'pull_request', action: 'merged', headSha: 'merge-head' }]);
  });

  it('falls back to the GitLab squash commit SHA after a merge', () => {
    const headers = { 'x-gitlab-event': 'Merge Request Hook' };
    const provider = detectProvider(headers)!;
    expect(
      provider.parse(
        {
          object_kind: 'merge_request',
          object_attributes: {
            iid: 8,
            action: 'merge',
            title: 'Squashed release',
            source_branch: 'release/squashed',
            target_branch: 'main',
            last_commit: { id: 'source-head' },
            merge_commit_sha: null,
            squash_commit_sha: 'squash-head',
          },
          project: { path_with_namespace: 'acme/site', default_branch: 'main' },
        },
        headers,
      ),
    ).toMatchObject([{ kind: 'pull_request', action: 'merged', headSha: 'squash-head' }]);
  });

  it('normalizes a completed GitHub check run', () => {
    const headers = { 'x-github-event': 'check_run' };
    const provider = detectProvider(headers)!;
    expect(
      provider.parse(
        {
          check_run: {
            id: 123,
            name: 'Test suite',
            status: 'completed',
            conclusion: 'failure',
            head_sha: 'abc123',
            details_url: 'https://github.com/acme/site/actions/runs/1',
            pull_requests: [{ number: 42 }],
            app: { id: 7 },
          },
          repository: { full_name: 'acme/site' },
        },
        headers,
      ),
    ).toEqual([
      {
        kind: 'check',
        repo: 'acme/site',
        pullRequestNumbers: [42],
        headSha: 'abc123',
        externalId: '123',
        appId: '7',
        name: 'Test suite',
        status: 'failed',
        url: 'https://github.com/acme/site/actions/runs/1',
      },
    ]);
  });

  it('keeps a queued GitHub check pending without a linked pull request', () => {
    const headers = { 'x-github-event': 'check_run' };
    const provider = detectProvider(headers)!;
    expect(
      provider.parse(
        {
          check_run: {
            id: 124,
            name: 'Build',
            status: 'queued',
            head_sha: 'def456',
            pull_requests: [],
          },
          repository: { full_name: 'acme/site' },
        },
        headers,
      ),
    ).toMatchObject([{ kind: 'check', pullRequestNumbers: [], status: 'pending' }]);
  });

  it('normalizes a GitHub branch creation', () => {
    const headers = { 'x-github-event': 'create' };
    const provider = detectProvider(headers)!;
    expect(
      provider.parse(
        {
          ref: 'feature/MKT-42-summary',
          ref_type: 'branch',
          sha: 'abc123',
          repository: {
            full_name: 'acme/site',
            default_branch: 'main',
            html_url: 'https://github.com/acme/site',
          },
        },
        headers,
      ),
    ).toEqual([
      {
        kind: 'branch',
        action: 'created',
        repo: 'acme/site',
        branch: 'feature/MKT-42-summary',
        url: 'https://github.com/acme/site/tree/feature/MKT-42-summary',
        headSha: 'abc123',
        defaultBranch: 'main',
      },
    ]);
  });

  it('reads a Gitea or Forgejo push to a pull request as an update', () => {
    const headers = { 'x-gitea-event': 'pull_request', 'x-github-event': 'pull_request' };
    const provider = detectProvider(headers)!;
    expect(
      provider.parse(
        {
          action: 'synchronized',
          pull_request: {
            number: 7,
            title: 'Some change',
            html_url: 'https://git.example/acme/site/pulls/7',
            base: { ref: 'main' },
            head: { ref: 'feature/MKT-42', sha: 'def456' },
          },
          repository: { full_name: 'acme/site', default_branch: 'main' },
        },
        headers,
      ),
    ).toMatchObject([{ kind: 'pull_request', action: 'updated', number: 7, headSha: 'def456' }]);
  });

  it('links a Forgejo branch under /src/branch/', () => {
    const headers = { 'x-forgejo-event': 'create', 'x-gitea-event': 'create' };
    const provider = detectProvider(headers)!;
    expect(
      provider.parse(
        {
          ref: 'feature/MKT-42-summary',
          ref_type: 'branch',
          sha: 'abc123',
          repository: { full_name: 'acme/site', html_url: 'https://git.example/acme/site' },
        },
        headers,
      ),
    ).toMatchObject([
      {
        kind: 'branch',
        url: 'https://git.example/acme/site/src/branch/feature/MKT-42-summary',
      },
    ]);
  });

  it('normalizes a new GitLab branch push', () => {
    const headers = { 'x-gitlab-event': 'Push Hook' };
    const provider = detectProvider(headers)!;
    expect(
      provider.parse(
        {
          object_kind: 'push',
          before: '0'.repeat(40),
          after: 'abc123',
          checkout_sha: 'abc123',
          ref: 'refs/heads/MKT-9-branch',
          project: {
            path_with_namespace: 'acme/site',
            default_branch: 'main',
            web_url: 'https://gitlab.com/acme/site',
          },
        },
        headers,
      ),
    ).toMatchObject([
      {
        kind: 'branch',
        action: 'created',
        branch: 'MKT-9-branch',
        headSha: 'abc123',
      },
    ]);
  });

  it('reads every branch a Bitbucket push created or deleted', () => {
    const headers = { 'x-event-key': 'repo:push' };
    const provider = detectProvider(headers)!;
    const ref = (type: string, name: string, hash: string) => ({
      type,
      name,
      target: { type: 'commit', hash },
      links: { html: { href: `https://bitbucket.org/acme/site/branch/${name}` } },
    });
    expect(
      provider.parse(
        {
          push: {
            changes: [
              { new: ref('branch', 'MKT-11-summary', 'def456'), old: null, created: true },
              { new: null, old: ref('branch', 'MKT-12-cleanup', 'abc123'), closed: true },
              // A commit pushed to a branch that already exists.
              { new: ref('branch', 'main', 'fff111'), old: ref('branch', 'main', 'eee000') },
              { new: ref('tag', 'v1.2.0', 'def456'), old: null, created: true },
            ],
          },
          repository: { full_name: 'acme/site' },
        },
        headers,
      ),
    ).toEqual([
      {
        kind: 'branch',
        action: 'created',
        repo: 'acme/site',
        branch: 'MKT-11-summary',
        url: 'https://bitbucket.org/acme/site/branch/MKT-11-summary',
        headSha: 'def456',
        defaultBranch: null,
      },
      {
        kind: 'branch',
        action: 'deleted',
        repo: 'acme/site',
        branch: 'MKT-12-cleanup',
        url: 'https://bitbucket.org/acme/site/branch/MKT-12-cleanup',
        headSha: null,
        defaultBranch: null,
      },
    ]);
  });

  it('reads nothing from a Bitbucket push that only adds commits', () => {
    const headers = { 'x-event-key': 'repo:push' };
    expect(
      detectProvider(headers)!.parse(
        {
          push: {
            changes: [
              { new: { type: 'branch', name: 'main' }, old: { type: 'branch', name: 'main' } },
            ],
          },
          repository: { full_name: 'acme/site' },
        },
        headers,
      ),
    ).toEqual([]);
  });

  it('reads a GitLab issue update as the fields its changes name', () => {
    const headers = { 'x-gitlab-event': 'Issue Hook' };
    expect(
      detectProvider(headers)!.parse(
        {
          object_kind: 'issue',
          object_attributes: {
            iid: 4,
            title: 'Crash',
            description: 'Steps',
            url: 'https://gitlab.example/acme/site/-/issues/4',
            state: 'opened',
            action: 'update',
          },
          labels: [{ title: 'bug' }],
          changes: { labels: { previous: [], current: [{ title: 'bug' }] } },
          project: { path_with_namespace: 'acme/site' },
          user: { username: 'dev' },
        },
        headers,
      ),
    ).toMatchObject([
      {
        kind: 'issue',
        action: 'updated',
        number: 4,
        state: 'open',
        labels: ['bug'],
        changed: ['labels'],
      },
    ]);
  });

  it('skips a confidential GitLab issue and a note on a merge request', () => {
    const headers = { 'x-gitlab-event': 'Issue Hook' };
    const provider = detectProvider(headers)!;
    const project = { path_with_namespace: 'acme/site' };
    expect(
      provider.parse(
        {
          object_kind: 'issue',
          object_attributes: { iid: 4, action: 'open', confidential: true },
          project,
        },
        headers,
      ),
    ).toEqual([]);
    expect(
      provider.parse(
        {
          object_kind: 'note',
          object_attributes: { noteable_type: 'MergeRequest', note: 'LGTM' },
          merge_request: { iid: 2 },
          project,
        },
        headers,
      ),
    ).toEqual([]);
    expect(
      provider.parse(
        {
          object_kind: 'note',
          object_attributes: { id: 31, noteable_type: 'Issue', note: 'Same here' },
          issue: { iid: 4 },
          user: { id: 12, username: 'dev' },
          project,
        },
        headers,
      ),
    ).toMatchObject([
      {
        kind: 'issue_comment',
        action: 'created',
        id: '31',
        number: 4,
        body: 'Same here',
        author: 'dev',
        authorId: '12',
      },
    ]);
    expect(
      provider.parse(
        {
          object_kind: 'note',
          object_attributes: { id: 31, noteable_type: 'Issue', note: 'Fixed', action: 'update' },
          issue: { iid: 4 },
          project,
        },
        headers,
      ),
    ).toMatchObject([{ action: 'edited', id: '31', body: 'Fixed' }]);
  });

  it('reads a GitHub comment edit and delete, and skips a comment without an id', () => {
    const headers = { 'x-github-event': 'issue_comment' };
    const provider = detectProvider(headers)!;
    const base = { issue: { number: 7 }, repository: { full_name: 'acme/site' } };
    const comment = { id: 9, body: 'Edited', user: { id: 5, login: 'octo' } };
    expect(provider.parse({ ...base, action: 'edited', comment }, headers)).toMatchObject([
      {
        action: 'edited',
        id: '9',
        body: 'Edited',
        author: 'octo',
        authorId: '5',
      },
    ]);
    expect(
      provider.parse({ ...base, action: 'deleted', comment: { ...comment, body: null } }, headers),
    ).toMatchObject([{ action: 'deleted', id: '9', body: '' }]);
    expect(
      provider.parse({ ...base, action: 'created', comment: { body: 'No id' } }, headers),
    ).toEqual([]);
    expect(provider.parse({ ...base, action: 'pinned', comment }, headers)).toEqual([]);
  });

  it('reads a Gitea label change and skips its comments on pull requests', () => {
    const issueHeaders = { 'x-gitea-event': 'issues', 'x-github-event': 'issues' };
    const repository = { full_name: 'acme/site' };
    const issue = { number: 9, title: 'Crash', state: 'open', labels: [{ name: 'bug' }] };
    expect(
      detectProvider(issueHeaders)!.parse(
        { action: 'label_updated', issue, repository },
        issueHeaders,
      ),
    ).toMatchObject([{ kind: 'issue', action: 'updated', changed: ['labels'], labels: ['bug'] }]);
    expect(
      detectProvider(issueHeaders)!.parse(
        { action: 'label_cleared', issue, repository },
        issueHeaders,
      ),
    ).toMatchObject([{ changed: ['labels'], labels: [] }]);

    const commentHeaders = { 'x-gitea-event': 'issue_comment', 'x-github-event': 'issue_comment' };
    expect(
      detectProvider(commentHeaders)!.parse(
        { action: 'created', is_pull: true, issue, comment: { body: 'LGTM' }, repository },
        commentHeaders,
      ),
    ).toEqual([]);
  });
  it('normalizes a GitHub pull request review', () => {
    const headers = { 'x-github-event': 'pull_request_review' };
    const provider = detectProvider(headers)!;
    expect(
      provider.parse(
        {
          action: 'submitted',
          review: {
            state: 'changes_requested',
            body: 'The retry swallows the error.',
            html_url: 'https://github.com/acme/site/pull/42#pullrequestreview-7',
            user: { login: 'ann' },
          },
          pull_request: {
            number: 42,
            html_url: 'https://github.com/acme/site/pull/42',
            user: { login: 'bot' },
          },
          repository: { full_name: 'acme/site', default_branch: 'main' },
        },
        headers,
      ),
    ).toEqual([
      {
        kind: 'pull_request_review',
        repo: 'acme/site',
        number: 42,
        url: 'https://github.com/acme/site/pull/42#pullrequestreview-7',
        state: 'changes_requested',
        body: 'The retry swallows the error.',
        reviewer: 'ann',
        author: 'bot',
      },
    ]);
  });

  it('ignores a GitHub review that is edited or dismissed, and a comment-only review with no text', () => {
    const headers = { 'x-github-event': 'pull_request_review' };
    const provider = detectProvider(headers)!;
    const base = {
      review: { state: 'commented', body: '', user: { login: 'ann' } },
      pull_request: { number: 42, user: { login: 'bot' } },
      repository: { full_name: 'acme/site' },
    };
    expect(provider.parse({ ...base, action: 'submitted' }, headers)).toEqual([]);
    expect(
      provider.parse(
        { ...base, action: 'dismissed', review: { ...base.review, state: 'approved' } },
        headers,
      ),
    ).toEqual([]);
  });

  it('normalizes a Forgejo review from its per-decision event', () => {
    const headers = {
      'x-forgejo-event': 'pull_request_approved',
      'x-gitea-event': 'pull_request_approved',
    };
    const provider = detectProvider(headers)!;
    expect(provider.key(headers)).toBe('forgejo');
    expect(
      provider.parse(
        {
          action: 'reviewed',
          number: 42,
          pull_request: {
            number: 42,
            html_url: 'https://forgejo.example/acme/site/pulls/42',
            user: { login: 'bot' },
          },
          review: { type: 'pull_request_review_approved', content: 'Looks good.' },
          sender: { login: 'ann' },
          repository: { full_name: 'acme/site', default_branch: 'main' },
        },
        headers,
      ),
    ).toEqual([
      {
        kind: 'pull_request_review',
        repo: 'acme/site',
        number: 42,
        url: 'https://forgejo.example/acme/site/pulls/42',
        state: 'approved',
        body: 'Looks good.',
        reviewer: 'ann',
        author: 'bot',
      },
    ]);
    expect(
      provider.parse(
        {
          action: 'reviewed',
          pull_request: { number: 42 },
          review: { type: 'pull_request_review_rejected', content: 'No.' },
          sender: { login: 'ann' },
          repository: { full_name: 'acme/site' },
        },
        { 'x-gitea-event': 'pull_request_rejected' },
      ),
    ).toMatchObject([{ kind: 'pull_request_review', state: 'changes_requested', url: null }]);
  });
});
