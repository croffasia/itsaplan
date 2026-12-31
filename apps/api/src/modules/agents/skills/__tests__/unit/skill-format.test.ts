import { describe, it, expect } from 'bun:test';
import { parseFrontmatter, isDisallowedRef, parseGithubSkillUrl } from '../../skill-format';

// Pure parsing/validation for the skill format: SKILL.md frontmatter, the reference
// file denylist, and the GitHub URL parser. No network or DB, so these are unit
// tests. The network import itself (importGithubSkill/discoverGithubSkills) is
// covered in integration/github-import.test.ts, with fetch stubbed.

describe('parseFrontmatter', () => {
  it('reads name and description from a leading --- block', () => {
    const md = `---\nname: Triage\ndescription: How to triage issues\n---\n\nBody`;
    expect(parseFrontmatter(md)).toEqual({ name: 'Triage', description: 'How to triage issues' });
  });

  it('strips surrounding quotes', () => {
    const md = `---\nname: "Quoted"\ndescription: 'single'\n---`;
    expect(parseFrontmatter(md)).toEqual({ name: 'Quoted', description: 'single' });
  });

  it('returns an empty object when there is no frontmatter', () => {
    expect(parseFrontmatter('Just a body, no frontmatter.')).toEqual({});
  });

  it('ignores keys other than name/description', () => {
    const md = `---\nname: X\nversion: 2\n---`;
    expect(parseFrontmatter(md)).toEqual({ name: 'X' });
  });
});

describe('isDisallowedRef', () => {
  it('rejects executable file types', () => {
    for (const f of ['run.sh', 'tool.py', 'a.js', 'x.exe', 'lib.dll']) {
      expect(isDisallowedRef(f)).toBe(true);
    }
  });

  it('allows documents and files without a script extension', () => {
    for (const f of ['notes.md', 'table.csv', 'image.png', 'README']) {
      expect(isDisallowedRef(f)).toBe(false);
    }
  });
});

describe('parseGithubSkillUrl', () => {
  it('parses a repository root (default branch, root folder)', () => {
    expect(parseGithubSkillUrl('https://github.com/owner/repo')).toEqual({
      owner: 'owner',
      repo: 'repo',
      ref: '',
      subpath: '',
    });
  });

  it('strips a .git suffix from the repo name', () => {
    expect(parseGithubSkillUrl('https://github.com/owner/repo.git').repo).toBe('repo');
  });

  it('parses a /tree/<ref>/<folder> link', () => {
    expect(parseGithubSkillUrl('https://github.com/o/r/tree/main/skills/triage')).toEqual({
      owner: 'o',
      repo: 'r',
      ref: 'main',
      subpath: 'skills/triage',
    });
  });

  it('parses a /blob/<ref>/<file> link to the containing folder', () => {
    expect(parseGithubSkillUrl('https://github.com/o/r/blob/main/skills/triage/SKILL.md')).toEqual({
      owner: 'o',
      repo: 'r',
      ref: 'main',
      subpath: 'skills/triage',
    });
  });

  it('decodes a folder name with a space or a non-ASCII letter', () => {
    const spaced = parseGithubSkillUrl('https://github.com/o/r/tree/main/skills/my%20skill');
    expect(spaced.subpath).toBe('skills/my skill');
    expect(parseGithubSkillUrl('https://github.com/o/r/tree/main/caf%C3%A9').subpath).toBe('café');
    expect(parseGithubSkillUrl('https://github.com/o/r/tree/main/café').subpath).toBe('café');
  });

  it('decodes the ref', () => {
    expect(parseGithubSkillUrl('https://github.com/o/r/tree/caf%C3%A9/skills').ref).toBe('café');
    const slashed = parseGithubSkillUrl('https://github.com/o/r/tree/feature%2Fx/skills/foo');
    expect(slashed).toMatchObject({ ref: 'feature/x', subpath: 'skills/foo' });
  });

  it('rejects an encoded slash that leaves the repository', () => {
    expect(() => parseGithubSkillUrl('https://github.com/o/r/tree/main/a%2F..%2F..%2Fx')).toThrow();
    expect(() => parseGithubSkillUrl('https://github.com/o/r/tree/a%2F..%2F..%2Fx')).toThrow();
  });

  it('rejects a malformed percent-encoding', () => {
    expect(() => parseGithubSkillUrl('https://github.com/o/r/tree/main/%E0%A4%A')).toThrow();
  });

  it('rejects a non-https URL', () => {
    expect(() => parseGithubSkillUrl('http://github.com/o/r')).toThrow();
  });

  it('rejects a non-github host', () => {
    expect(() => parseGithubSkillUrl('https://gitlab.com/o/r')).toThrow();
  });

  it('rejects a URL missing the repository', () => {
    expect(() => parseGithubSkillUrl('https://github.com/owner')).toThrow();
  });

  it('rejects an unsupported marker', () => {
    expect(() => parseGithubSkillUrl('https://github.com/o/r/commits/main')).toThrow();
  });
});
