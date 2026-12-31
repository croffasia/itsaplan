import { describe, it, expect, beforeEach } from 'bun:test';
import { resetDb } from '#tests/helpers/db';
import { addUser, setup } from '../helpers';

// The keyboard shortcut overrides of the instance. Only the owner changes them; every
// signed-in user reads them, because the web app applies them for everyone.

describe('god hotkey settings', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('refuses both god routes for a user who is not the instance owner', async () => {
    await setup();
    const outsider = await addUser();

    expect((await outsider.api.god['hotkey-settings'].get()).status).toBe(403);
    expect((await outsider.api.god['hotkey-settings'].put({})).status).toBe(403);
  });

  it('starts with no override, for the owner and for everyone else', async () => {
    const { god } = await setup();
    const user = await addUser();

    expect((await god.api.god['hotkey-settings'].get()).data).toEqual({});
    expect((await user.api.settings.hotkeys.get()).data).toEqual({});
  });

  it('replaces the overrides, and everyone reads the new set', async () => {
    const { god } = await setup();
    const user = await addUser();
    await god.api.god['hotkey-settings'].put({ 'issue.create': 'c', 'search.open': 'mod+k' });

    const put = await god.api.god['hotkey-settings'].put({ 'search.open': 'mod+shift+p' });

    expect(put.status).toBe(200);
    expect(put.data).toEqual({ 'search.open': 'mod+shift+p' });
    expect((await god.api.god['hotkey-settings'].get()).data).toEqual(put.data!);
    expect((await user.api.settings.hotkeys.get()).data).toEqual(put.data!);
  });

  it('takes a key name up to 10 characters', async () => {
    const { god } = await setup();
    const longest = { 'search.open': `alt+${'k'.repeat(10)}` };

    const put = await god.api.god['hotkey-settings'].put(longest);

    expect(put.status).toBe(200);
    expect(put.data).toEqual(longest);
  });

  it('refuses a binding outside the format, and keeps the stored set', async () => {
    const { god } = await setup();
    const stored = { 'search.open': 'mod+k' };
    await god.api.god['hotkey-settings'].put(stored);
    const put = (combos: Record<string, string>) => god.api.god['hotkey-settings'].put(combos);

    expect((await put({ 'search.open': 'ctrl+k' })).status).toBe(400);
    expect((await put({ 'search.open': 'k'.repeat(11) })).status).toBe(400);
    expect((await put({ 'search.open': '' })).status).toBe(400);
    expect((await god.api.god['hotkey-settings'].get()).data).toEqual(stored);
  });
});
