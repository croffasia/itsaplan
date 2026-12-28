import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { setGodSectionsOff } from '#shared/god-sections';
import { resetDb } from '#tests/helpers/db';
import { addUser, setup } from '../helpers';

// The configuration problems god mode lists. The checks read the api's environment on each
// request, so a test sets the variables and puts the suite's values back afterwards.

const KEYS = ['BETTER_AUTH_SECRET', 'DATABASE_URL', 'S3_SECRET_ACCESS_KEY'] as const;
const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

const OWN = {
  BETTER_AUTH_SECRET: 'b3VyLW93bi1zZWNyZXQtdGhhdC1ub2JvZHktcHVibGlzaGVk',
  DATABASE_URL: 'postgres://itsaplan:5f1d0c9a7e@postgres:5432/itsaplan',
  S3_SECRET_ACCESS_KEY: 'c2VjcmV0LW9mLXRoZS1vYmplY3Qtc3RvcmU',
};

const EXAMPLES = {
  BETTER_AUTH_SECRET: 'change-me-please-generate-a-real-secret',
  DATABASE_URL: 'postgres://itsaplan:itsaplan@postgres:5432/itsaplan',
  S3_SECRET_ACCESS_KEY: 'minioadmin',
};

function useEnv(values: Partial<Record<(typeof KEYS)[number], string>>) {
  Object.assign(process.env, OWN, values);
}

describe('god problems — GET /god/problems', () => {
  beforeEach(async () => {
    await resetDb();
  });

  afterEach(() => {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    setGodSectionsOff();
  });

  it('lists every example value with its severity', async () => {
    const { god } = await setup();
    useEnv(EXAMPLES);

    const res = await god.api.god.problems.get();

    expect(res.status).toBe(200);
    expect(res.data).toEqual([
      { key: 'exampleAuthSecret', severity: 'critical' },
      { key: 'exampleDatabasePassword', severity: 'warning' },
      { key: 'exampleStorageSecret', severity: 'warning' },
    ]);
  });

  it('lists nothing when no value is an example', async () => {
    const { god } = await setup();
    useEnv({});

    const res = await god.api.god.problems.get();

    expect(res.status).toBe(200);
    expect(res.data).toEqual([]);
  });

  it.each([
    ['exampleAuthSecret', { BETTER_AUTH_SECRET: 'change-me-please-generate-a-real-secret' }],
    ['exampleAuthSecret', { BETTER_AUTH_SECRET: 'test-secret-not-for-production-use-only' }],
    ['exampleDatabasePassword', { DATABASE_URL: EXAMPLES.DATABASE_URL }],
    ['exampleDatabasePassword', { DATABASE_URL: 'postgres://app:changeme@db:5432/app' }],
    ['exampleStorageSecret', { S3_SECRET_ACCESS_KEY: 'minioadmin' }],
  ] as const)('lists %s alone for %j', async (key, values) => {
    const { god } = await setup();
    useEnv(values);

    const res = await god.api.god.problems.get();

    expect(res.data?.map((problem) => problem.key)).toEqual([key]);
  });

  it('matches the whole value, not a value that starts like an example', async () => {
    const { god } = await setup();
    useEnv({
      BETTER_AUTH_SECRET: 'change-me-please-generate-a-real-secret-2',
      DATABASE_URL: 'postgres://itsaplan:itsaplan2@postgres:5432/itsaplan',
      S3_SECRET_ACCESS_KEY: 'minioadmin1',
    });

    const res = await god.api.god.problems.get();

    expect(res.data).toEqual([]);
  });

  it('reads the database password escaped in the URL', async () => {
    const { god } = await setup();
    useEnv({ DATABASE_URL: 'postgres://itsaplan:%69tsaplan@postgres:5432/itsaplan' });

    const res = await god.api.god.problems.get();

    expect(res.data?.map((problem) => problem.key)).toEqual(['exampleDatabasePassword']);
  });

  it('lists no database problem for a URL it cannot read', async () => {
    const { god } = await setup();
    useEnv({ DATABASE_URL: 'not a url' });

    const res = await god.api.god.problems.get();

    expect(res.status).toBe(200);
    expect(res.data).toEqual([]);
  });

  it('never returns a value', async () => {
    const { god } = await setup();
    useEnv(EXAMPLES);

    const res = await god.api.god.problems.get();
    const body = JSON.stringify(res.data);

    expect(body).not.toContain('change-me');
    expect(body).not.toContain('itsaplan');
    expect(body).not.toContain('minioadmin');
  });

  it('refuses a user who is not the instance owner', async () => {
    await setup();
    const outsider = await addUser();
    useEnv(EXAMPLES);

    const res = await outsider.api.god.problems.get();

    expect(res.status).toBe(403);
  });

  it('refuses the list while its section is off', async () => {
    const { god } = await setup();
    setGodSectionsOff(['problems']);

    const res = await god.api.god.problems.get();

    expect(res.status).toBe(403);
    expect(res.error?.value).toMatchObject({ code: 'GOD_SECTION_OFF' });
  });
});
