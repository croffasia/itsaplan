import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// The paging fields are shared by every paged list, so one route covers them.
describe('page and pageSize', () => {
  beforeEach(resetDb);

  // Returns the client: a treaty path has a `then`, so awaiting one never resolves.
  async function owner() {
    await signUpTestUser({ name: 'God' });
    const api = authedApi((await signUpTestUser()).cookie);
    await createProject(api, { key: 'MKT', name: 'Marketing' });
    return api;
  }

  it('refuses a fraction with 400', async () => {
    const list = (await owner()).projects({ projectKey: 'MKT' }).members;

    expect((await list.get({ query: { page: 1.5 } })).status).toBe(400);
    expect((await list.get({ query: { pageSize: 2.5 } })).status).toBe(400);
  });

  it('takes whole numbers', async () => {
    const list = (await owner()).projects({ projectKey: 'MKT' }).members;

    const res = await list.get({ query: { page: 2, pageSize: 1 } });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ page: 2, pageSize: 1 });
  });
});
