import { describe, expect, it } from 'bun:test';
import {
  bitbucketRepository,
  giteaRepository,
  githubPullRequest,
  githubRepository,
  gitlabPullRequest,
  gitlabRepository,
  providerErrorMessage,
  providerFileRequests,
  readableRepository,
} from '../../connections-provider';

describe('Git provider repository responses', () => {
  it('accepts a GitHub repository only when webhooks can be managed', () => {
    expect(
      githubRepository({
        id: 42,
        full_name: 'acme/app',
        html_url: 'https://github.com/acme/app',
        private: true,
        permissions: { admin: true },
      }),
    ).toEqual({
      externalId: '42',
      fullName: 'acme/app',
      webUrl: 'https://github.com/acme/app',
      private: true,
    });
    expect(
      githubRepository({
        id: 42,
        full_name: 'acme/app',
        html_url: 'https://github.com/acme/app',
        permissions: { admin: false },
      }),
    ).toBeNull();
  });

  it('accepts a GitHub repository without admin permission when admin is not required', () => {
    const row = {
      id: 7,
      full_name: 'acme/app',
      html_url: 'https://github.com/acme/app',
      default_branch: 'main',
    };
    expect(readableRepository(row)).toEqual({
      externalId: '7',
      fullName: 'acme/app',
      webUrl: 'https://github.com/acme/app',
      private: false,
      defaultBranch: 'main',
    });
    expect(githubRepository(row)).toBeNull();
  });

  it('normalizes a GitLab project', () => {
    expect(
      gitlabRepository({
        id: 81,
        path_with_namespace: 'acme/api',
        web_url: 'https://gitlab.com/acme/api',
        visibility: 'private',
      }),
    ).toEqual({
      externalId: '81',
      fullName: 'acme/api',
      webUrl: 'https://gitlab.com/acme/api',
      private: true,
    });
    expect(
      gitlabRepository({
        id: 82,
        path_with_namespace: 'acme/internal',
        web_url: 'https://gitlab.com/acme/internal',
        visibility: 'internal',
      }),
    ).toMatchObject({ private: true });
  });

  it('normalizes Gitea and Forgejo repositories with admin access', () => {
    expect(
      giteaRepository({
        id: 12,
        full_name: 'acme/infra',
        html_url: 'https://git.example.com/acme/infra',
        private: false,
        permissions: { admin: true },
      }),
    ).toEqual({
      externalId: '12',
      fullName: 'acme/infra',
      webUrl: 'https://git.example.com/acme/infra',
      private: false,
    });
  });

  it('normalizes a Bitbucket Cloud repository', () => {
    expect(
      bitbucketRepository({
        uuid: '{repo-uuid}',
        full_name: 'acme/mobile',
        links: { html: { href: 'https://bitbucket.org/acme/mobile' } },
        is_private: true,
      }),
    ).toEqual({
      externalId: 'acme/mobile',
      fullName: 'acme/mobile',
      webUrl: 'https://bitbucket.org/acme/mobile',
      private: true,
    });
    expect(bitbucketRepository({ full_name: 'acme/fallback' })).toMatchObject({
      webUrl: 'https://bitbucket.org/acme/fallback',
      private: true,
    });
  });

  it('rejects malformed provider responses', () => {
    expect(githubRepository({ id: 1, permissions: { admin: true } })).toBeNull();
    expect(gitlabRepository({ id: 1, path_with_namespace: 'acme/api' })).toBeNull();
    expect(bitbucketRepository({})).toBeNull();
    expect(
      gitlabRepository({
        id: 1,
        path_with_namespace: 'acme/api',
        web_url: 'javascript:alert(1)',
      }),
    ).toBeNull();
  });

  it('normalizes GitHub pull requests for manual linking', () => {
    expect(
      githubPullRequest({
        number: 42,
        title: 'Ship the feature',
        html_url: 'https://github.com/acme/app/pull/42',
        state: 'closed',
        merged_at: '2026-08-30T12:00:00Z',
        draft: false,
        head: { ref: 'feature/ship', sha: 'abc123' },
        base: { ref: 'main' },
        updated_at: '2026-08-30T12:00:00Z',
      }),
    ).toMatchObject({
      number: 42,
      state: 'merged',
      sourceBranch: 'feature/ship',
      targetBranch: 'main',
      headSha: 'abc123',
    });
  });

  it('normalizes GitLab merge requests for manual linking', () => {
    expect(
      gitlabPullRequest({
        iid: 17,
        title: 'Draft: Ship the feature',
        web_url: 'https://gitlab.com/acme/app/-/merge_requests/17',
        state: 'opened',
        draft: true,
        source_branch: 'feature/ship',
        target_branch: 'develop',
        sha: 'def456',
        updated_at: '2026-08-30T12:00:00Z',
      }),
    ).toMatchObject({
      number: 17,
      state: 'open',
      draft: true,
      sourceBranch: 'feature/ship',
      targetBranch: 'develop',
      headSha: 'def456',
    });
  });
});

describe('Git provider errors', () => {
  it('explains GitHub permission and SSO failures', () => {
    expect(
      providerErrorMessage('github', 403, 'Resource not accessible by personal access token'),
    ).toContain('missing permission');
    expect(providerErrorMessage('github', 403, 'Resource protected by organization SSO')).toContain(
      'organization SSO',
    );
  });

  it('distinguishes invalid tokens and rate limits', () => {
    expect(providerErrorMessage('github', 401)).toContain('rejected the access token');
    expect(providerErrorMessage('github', 403, 'API rate limit exceeded', '0')).toContain(
      'rate limit reached',
    );
  });

  it("shows the host's reason for a request it refuses as invalid", () => {
    expect(providerErrorMessage('bitbucket', 400, 'Not a valid hook')).toBe(
      'Bitbucket rejected the request: Not a valid hook',
    );
  });
});

describe('files attached on the host', () => {
  const id = '0f8e2c4a-1b2c-4d5e-8f90-123456789abc';
  const repo = (webUrl: string) => ({
    externalId: '42',
    fullName: 'acme/site',
    webUrl,
    private: true,
  });

  it('reads a GitLab upload through the API, then from the page of a public project', () => {
    const input = { provider: 'gitlab' as const, baseUrl: 'https://gitlab.example', token: 't' };
    const repository = repo('https://gitlab.example/acme/site');
    const secret = '66dbcd21ec5d24ed6ea225176098d52b';
    expect(providerFileRequests(input, repository, `/uploads/${secret}/shot.png`)).toEqual([
      {
        url: `https://gitlab.example/api/v4/projects/42/uploads/${secret}/shot.png`,
        headers: { 'private-token': 't' },
      },
      { url: `https://gitlab.example/acme/site/uploads/${secret}/shot.png` },
    ]);
    expect(
      providerFileRequests(input, repository, `https://elsewhere.example/uploads/${secret}/x.png`),
    ).toBeNull();
  });

  it('keeps a GitLab upload name to one path segment, so the token reaches no other route', () => {
    const input = { provider: 'gitlab' as const, baseUrl: 'https://gitlab.example', token: 't' };
    const repository = repo('https://gitlab.example/acme/site');
    const secret = '66dbcd21ec5d24ed6ea225176098d52b';
    const upload = (name: string) =>
      providerFileRequests(input, repository, `/uploads/${secret}/${name}`);
    expect(upload('..')).toBeNull();
    expect(upload('%2e%2e')).toBeNull();
    expect(upload('..%5C..%5Cvariables')).toBeNull();
    expect(upload('..\\..\\variables')).toBeNull();
    expect(upload('%E0%A4%A')).toBeNull();
    expect(upload('a%3Fb.png')![0]!.url).toBe(
      `https://gitlab.example/api/v4/projects/42/uploads/${secret}/a%3Fb.png`,
    );
  });

  it('reads a Gitea attachment with the token, by path or by address on the host', () => {
    const input = { provider: 'gitea' as const, baseUrl: 'https://gitea.example', token: 't' };
    const repository = repo('https://gitea.example/acme/site');
    const expected = [
      { url: `https://gitea.example/attachments/${id}`, headers: { authorization: 'token t' } },
    ];
    expect(providerFileRequests(input, repository, `/attachments/${id}`)).toEqual(expected);
    expect(
      providerFileRequests(input, repository, `https://gitea.example/acme/site/attachments/${id}`),
    ).toEqual(expected);
    expect(providerFileRequests(input, repository, `//evil.example/attachments/${id}`)).toBeNull();
  });

  it('takes only GitHub attachments, not other images', () => {
    const input = { provider: 'github' as const, baseUrl: 'https://github.com', token: 't' };
    const repository = repo('https://github.com/acme/site');
    const asset = `https://github.com/user-attachments/assets/${id}`;
    expect(providerFileRequests(input, repository, asset)).toEqual([{ url: asset }]);
    expect(providerFileRequests(input, repository, 'https://example.com/x.png')).toBeNull();
  });
});
