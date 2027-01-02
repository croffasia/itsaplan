import { describe, it, expect } from 'bun:test';
import { numberRef, repoPath } from '../client';

describe('gitea helpers', () => {
  const credential = { baseUrl: 'https://git.example.com', token: 't' };
  const repo = { owner: 'acme', repo: 'widgets' };
  const issueRef = (issue: unknown) => numberRef(credential, { ...repo, issue }, 'issue');

  it('takes an issue number bare, hashed, or from the issue URL', () => {
    expect(issueRef(12)).toBe(12);
    expect(issueRef('#12')).toBe(12);
    expect(issueRef('https://git.example.com/acme/widgets/issues/12')).toBe(12);
    expect(() => issueRef('an issue')).toThrow('not a Gitea issue or pull request number or URL');
  });

  it('requires a pull request URL for a pull operation', () => {
    const pull = 'https://git.example.com/acme/widgets/issues/12';
    expect(() => numberRef(credential, { ...repo, pull }, 'pull')).toThrow(
      'not a Gitea pull request number or URL',
    );
  });

  it('builds the repository path with each segment encoded', () => {
    expect(repoPath('acme', 'widgets')).toBe('repos/acme/widgets');
    expect(repoPath('a cme', 'wi/dgets')).toBe('repos/a%20cme/wi%2Fdgets');
  });
});
