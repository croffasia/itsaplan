import { beforeEach, describe, expect, it } from 'bun:test';
import { PG_INT_MAX } from '#shared/lib';
import { app, authedApi } from '../helpers/app';
import { signUpTestUser } from '../helpers/auth';
import { resetDb } from '../helpers/db';

describe('malformed input', () => {
  beforeEach(resetDb);

  it('answers 400 to a body that is not JSON, with no session', async () => {
    const res = await app.handle(
      new Request('http://localhost/teams', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{',
      }),
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid request body' });
  });

  it('answers 400 to a path id no integer column holds', async () => {
    await signUpTestUser({ name: 'God' });
    const { cookie } = await signUpTestUser();

    const res = await authedApi(cookie)
      .issues({ issueId: PG_INT_MAX + 1 })
      .get();

    expect(res.status).toBe(400);
    expect(res.error?.value).toEqual({ error: 'A number is out of range' });
  });

  it('still answers 404 to an unknown id inside the range', async () => {
    await signUpTestUser({ name: 'God' });
    const { cookie } = await signUpTestUser();

    const res = await authedApi(cookie).issues({ issueId: PG_INT_MAX }).get();

    expect(res.status).toBe(404);
  });
});
