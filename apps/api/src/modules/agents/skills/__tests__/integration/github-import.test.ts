import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { type Api, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// Importing skills from GitHub. GitHub and jsDelivr are answered by a stub that serves one
// repository, o/r, at one commit: the commits feed resolves each branch to that commit,
// the jsDelivr listing returns every file, and the jsDelivr CDN serves each file.

const SHA = 'a'.repeat(40);
const realFetch = globalThis.fetch;

let github: { branches: string[]; files: Record<string, string>; feeds: string[] };

beforeEach(async () => {
  await resetDb();
  github = { branches: ['main'], files: {}, feeds: [] };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === 'github.com') {
      const feed = /^\/o\/r\/commits\/(.+)\.atom$/.exec(url.pathname);
      const ref = feed ? decodeURIComponent(feed[1]) : null;
      if (ref) github.feeds.push(ref);
      return ref && github.branches.includes(ref)
        ? new Response(`<link href="https://github.com/o/r/commit/${SHA}"/>`)
        : new Response('Not Found', { status: 404 });
    }
    if (url.hostname === 'data.jsdelivr.com') {
      return Response.json({
        files: Object.entries(github.files).map(([name, content]) => ({
          name: `/${name}`,
          size: Buffer.byteLength(content),
        })),
      });
    }
    if (url.hostname === 'cdn.jsdelivr.net') {
      const path = decodeURIComponent(url.pathname.slice(`/gh/o/r@${SHA}/`.length));
      return path in github.files
        ? new Response(github.files[path])
        : new Response('Not Found', { status: 404 });
    }
    return realFetch(input, init);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const skills = (api: Api, teamId: number) => api.teams({ teamId })['agent-skills'];
const skillMd = (name: string) => `---\nname: ${name}\ndescription: About ${name}\n---\n\nBody`;

async function setup() {
  const owner = await signUpTestUser();
  const api = authedApi(owner.cookie);
  const project = await createProject(api, { key: 'MKT', name: 'Marketing' });
  return { api, teamId: project.data!.teamId };
}

describe('GitHub skill import', () => {
  it('imports from a branch whose name has a slash', async () => {
    const { api, teamId } = await setup();
    github.branches = ['main', 'feature/x'];
    github.files = { 'skills/foo/SKILL.md': skillMd('Foo') };

    const created = await skills(api, teamId).post({
      source: 'github',
      sourceUrl: 'https://github.com/o/r/tree/feature/x/skills/foo',
    });
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({ name: 'Foo', source: 'github' });
    expect(github.feeds).toEqual(['feature', 'feature/x']);

    const found = await skills(api, teamId).github.discover.post({
      url: 'https://github.com/o/r/blob/feature/x/skills/foo/SKILL.md',
    });
    expect(found.status).toBe(200);
    expect(found.data).toMatchObject([{ name: 'Foo', subpath: 'skills/foo' }]);
  });

  it('asks GitHub once for a branch without a slash', async () => {
    const { api, teamId } = await setup();
    github.files = { 'skills/foo/SKILL.md': skillMd('Foo') };

    const created = await skills(api, teamId).post({
      source: 'github',
      sourceUrl: 'https://github.com/o/r/tree/main/skills/foo',
    });
    expect(created.status).toBe(201);
    expect(github.feeds).toEqual(['main']);
  });

  it('answers 404 when no prefix of the path is a branch', async () => {
    const { api, teamId } = await setup();
    github.files = { 'skills/foo/SKILL.md': skillMd('Foo') };

    const created = await skills(api, teamId).post({
      source: 'github',
      sourceUrl: 'https://github.com/o/r/tree/nope/skills/foo',
    });
    expect(created.status).toBe(404);
    expect(github.feeds).toEqual(['nope', 'nope/skills', 'nope/skills/foo']);
  });

  it('asks GitHub for refs of at most five segments', async () => {
    const { api, teamId } = await setup();

    const created = await skills(api, teamId).post({
      source: 'github',
      sourceUrl: 'https://github.com/o/r/tree/nope/a/b/c/d/e/f/g',
    });
    expect(created.status).toBe(404);
    expect(github.feeds).toEqual(['nope', 'nope/a', 'nope/a/b', 'nope/a/b/c', 'nope/a/b/c/d']);
  });

  it('keeps a reference file whose path has a space or a non-ASCII letter', async () => {
    const { api, teamId } = await setup();
    github.files = {
      'skills/foo/SKILL.md': skillMd('Foo'),
      'skills/foo/café notes.md': '# Café',
      'skills/foo/my docs/guide.md': '# Guide',
      'skills/foo/plain.md': '# Plain',
    };

    const created = await skills(api, teamId).post({
      source: 'github',
      sourceUrl: 'https://github.com/o/r/tree/main/skills/foo',
    });
    expect(created.status).toBe(201);
    expect(created.data!.files.map((f) => f.path).sort()).toEqual([
      'cafe_notes.md',
      'my_docs/guide.md',
      'plain.md',
    ]);

    const refs = skills(api, teamId)({ skillId: created.data!.id }).references;
    const content = await refs.content.get({ query: { path: 'cafe_notes.md' } });
    expect(content.status).toBe(200);
    expect(content.data?.content).toBe('# Café');
  });

  it('keeps the first of two reference files that get the same path', async () => {
    const { api, teamId } = await setup();
    github.files = {
      'skills/foo/SKILL.md': skillMd('Foo'),
      'skills/foo/a b.md': '# First',
      'skills/foo/a_b.md': '# Second',
    };

    const created = await skills(api, teamId).post({
      source: 'github',
      sourceUrl: 'https://github.com/o/r/tree/main/skills/foo',
    });
    expect(created.status).toBe(201);
    expect(created.data!.files.map((f) => f.path)).toEqual(['a_b.md']);

    const refs = skills(api, teamId)({ skillId: created.data!.id }).references;
    const content = await refs.content.get({ query: { path: 'a_b.md' } });
    expect(content.data?.content).toBe('# First');
  });

  it('keeps SKILL.md when a reference name becomes SKILL.md', async () => {
    const { api, teamId } = await setup();
    github.files = {
      'skills/foo/SKILL.md': skillMd('Foo'),
      'skills/foo/SKÍLL.md': '# Other',
    };

    const created = await skills(api, teamId).post({
      source: 'github',
      sourceUrl: 'https://github.com/o/r/tree/main/skills/foo',
    });
    expect(created.status).toBe(201);
    expect(created.data!.files).toEqual([]);

    const skill = skills(api, teamId)({ skillId: created.data!.id });
    expect((await skill.markdown.get()).data?.markdown).toBe(skillMd('Foo'));
  });

  it('imports a discovered skill whose folder name has a space or a non-ASCII letter', async () => {
    const { api, teamId } = await setup();
    github.files = {
      'skills/my skill/SKILL.md': skillMd('Spaced'),
      'skills/café/SKILL.md': skillMd('Accented'),
    };

    const found = await skills(api, teamId).github.discover.post({
      url: 'https://github.com/o/r/tree/main/skills',
    });
    expect(found.status).toBe(200);
    expect(found.data!.map((s) => s.subpath).sort()).toEqual(['skills/café', 'skills/my skill']);

    for (const skill of found.data!) {
      const created = await skills(api, teamId).post({ source: 'github', sourceUrl: skill.url });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({ name: skill.name, source: 'github' });
    }
  });

  it('imports a pasted URL that percent-encodes the folder name', async () => {
    const { api, teamId } = await setup();
    github.files = { 'skills/my skill/SKILL.md': skillMd('Spaced') };

    const created = await skills(api, teamId).post({
      source: 'github',
      sourceUrl: 'https://github.com/o/r/tree/main/skills/my%20skill',
    });
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({ name: 'Spaced' });
  });
});
