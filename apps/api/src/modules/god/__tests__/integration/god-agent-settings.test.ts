import { describe, it, expect, beforeEach } from 'bun:test';
import { resetDb } from '#tests/helpers/db';
import { addUser, setup } from '../helpers';

// The instance-wide agent settings under god mode: what applies to every team's
// agents: how long the traces of their runs are kept, which the background sweep reads
// (agents/core/runtime/trace-retention.ts), the longest one run may take, how many
// runs are in flight at once, and how much of an answer is saved.

describe('god agent settings', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('refuses both routes for a user who is not the instance owner', async () => {
    await setup();
    const outsider = await addUser();

    expect((await outsider.api.god['agent-settings'].get()).status).toBe(403);
    expect((await outsider.api.god['agent-settings'].put({ traceRetentionDays: 7 })).status).toBe(
      403,
    );
  });

  it('starts at 30 days', async () => {
    const { god } = await setup();

    const res = await god.api.god['agent-settings'].get();

    expect(res.status).toBe(200);
    expect(res.data?.traceRetentionDays).toBe(30);
  });

  it('stores a change and reads it back', async () => {
    const { god } = await setup();

    const put = await god.api.god['agent-settings'].put({ traceRetentionDays: 7 });
    const get = await god.api.god['agent-settings'].get();

    expect(put.status).toBe(200);
    expect(get.data?.traceRetentionDays).toBe(7);
  });

  it('takes 0, which keeps every trace', async () => {
    const { god } = await setup();

    const res = await god.api.god['agent-settings'].put({ traceRetentionDays: 0 });

    expect(res.status).toBe(200);
    expect(res.data?.traceRetentionDays).toBe(0);
  });

  it('refuses a negative window and one past ten years', async () => {
    const { god } = await setup();

    expect((await god.api.god['agent-settings'].put({ traceRetentionDays: -1 })).status).toBe(400);
    expect((await god.api.god['agent-settings'].put({ traceRetentionDays: 3651 })).status).toBe(
      400,
    );
  });

  it('starts the run time maximum at 240 seconds', async () => {
    const { god } = await setup();

    const res = await god.api.god['agent-settings'].get();

    expect(res.data?.maxRunSeconds).toBe(240);
  });

  it('changes one setting without touching the other', async () => {
    const { god } = await setup();

    await god.api.god['agent-settings'].put({ traceRetentionDays: 7 });
    const res = await god.api.god['agent-settings'].put({ maxRunSeconds: 900 });

    expect(res.status).toBe(200);
    expect(res.data).toEqual({
      traceRetentionDays: 7,
      maxRunSeconds: 900,
      maxModelWaitSeconds: 0,
      maxConcurrentRuns: 5,
      maxAnswerChars: 200_000,
      countExternalAgents: false,
    });
  });

  it('keeps the model wait allowance separate from execution time and off by default', async () => {
    const { god } = await setup();
    const settings = god.api.god['agent-settings'];
    expect((await settings.get()).data?.maxModelWaitSeconds).toBe(0);
    for (const seconds of [-1, 1.5, 3601]) {
      expect((await settings.put({ maxModelWaitSeconds: seconds })).status).toBe(400);
    }
    for (const seconds of [1, 3600, 0]) {
      expect((await settings.put({ maxModelWaitSeconds: seconds })).data).toMatchObject({
        maxModelWaitSeconds: seconds,
        maxRunSeconds: 240,
      });
    }
  });

  it('counts external agents only once switched on', async () => {
    const { god } = await setup();

    expect((await god.api.god['agent-settings'].get()).data?.countExternalAgents).toBe(false);
    const res = await god.api.god['agent-settings'].put({ countExternalAgents: true });
    expect(res.data?.countExternalAgents).toBe(true);
    expect((await god.api.god['agent-settings'].get()).data?.countExternalAgents).toBe(true);
  });

  it('refuses a run time maximum under 10 seconds or over an hour', async () => {
    const { god } = await setup();

    expect((await god.api.god['agent-settings'].put({ maxRunSeconds: 9 })).status).toBe(400);
    expect((await god.api.god['agent-settings'].put({ maxRunSeconds: 3601 })).status).toBe(400);
  });

  it('starts at 5 runs at once and takes 0, which sets no limit', async () => {
    const { god } = await setup();

    expect((await god.api.god['agent-settings'].get()).data?.maxConcurrentRuns).toBe(5);
    const res = await god.api.god['agent-settings'].put({ maxConcurrentRuns: 0 });

    expect(res.status).toBe(200);
    expect(res.data?.maxConcurrentRuns).toBe(0);
  });

  it('refuses a negative run limit and one over 1000', async () => {
    const { god } = await setup();

    expect((await god.api.god['agent-settings'].put({ maxConcurrentRuns: -1 })).status).toBe(400);
    expect((await god.api.god['agent-settings'].put({ maxConcurrentRuns: 1001 })).status).toBe(400);
  });

  it('starts the answer limit at 200,000 characters and takes 0, which sets no limit', async () => {
    const { god } = await setup();

    expect((await god.api.god['agent-settings'].get()).data?.maxAnswerChars).toBe(200_000);
    const res = await god.api.god['agent-settings'].put({ maxAnswerChars: 0 });

    expect(res.status).toBe(200);
    expect(res.data?.maxAnswerChars).toBe(0);
  });

  it('takes an answer limit of ten million characters and refuses one past it or below 0', async () => {
    const { god } = await setup();

    expect((await god.api.god['agent-settings'].put({ maxAnswerChars: 10_000_000 })).status).toBe(
      200,
    );
    expect((await god.api.god['agent-settings'].put({ maxAnswerChars: 10_000_001 })).status).toBe(
      400,
    );
    expect((await god.api.god['agent-settings'].put({ maxAnswerChars: -1 })).status).toBe(400);
  });
});
