import { afterAll, afterEach, describe, expect, it, spyOn } from 'bun:test';
import { notionUpdatePage } from '../update-page';

const fetchSpy = spyOn(globalThis, 'fetch');
const pageId = '1a2b3c4d5e6f7081920a1b2c3d4e5f60';

function paths() {
  return fetchSpy.mock.calls.map(([url]) => String(url).replace('https://api.notion.com/v1/', ''));
}

describe('notion update page', () => {
  afterEach(() => fetchSpy.mockReset());
  afterAll(() => fetchSpy.mockRestore());

  it('refuses an edit without find before it renames the page', async () => {
    fetchSpy.mockResolvedValue(Response.json({}));
    await expect(
      notionUpdatePage.execute(
        { token: 't' },
        { pageId, title: 'New title', mode: 'edit', markdown: 'new text' },
      ),
    ).rejects.toThrow('Mode "edit" needs the text to replace in find.');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps the old title when the body update fails', async () => {
    fetchSpy.mockResolvedValue(
      Response.json({ code: 'validation_error', message: 'old_str not found' }, { status: 400 }),
    );
    await expect(
      notionUpdatePage.execute(
        { token: 't' },
        { pageId, title: 'New title', mode: 'edit', markdown: 'new', find: 'missing' },
      ),
    ).rejects.toThrow('old_str not found');
    expect(paths()).toEqual([`pages/${pageId}/markdown`]);
  });

  it('says the body was updated when only the rename fails', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({}));
    fetchSpy.mockResolvedValueOnce(
      Response.json({ code: 'validation_error', message: 'bad title' }, { status: 400 }),
    );
    await expect(
      notionUpdatePage.execute({ token: 't' }, { pageId, title: 'New title', markdown: 'more' }),
    ).rejects.toThrow('The body was updated, but the rename failed');
    expect(paths()).toEqual([`pages/${pageId}/markdown`, `pages/${pageId}`]);
  });

  it('renames the page alone when no markdown is given', async () => {
    fetchSpy.mockResolvedValue(Response.json({}));
    expect(await notionUpdatePage.execute({ token: 't' }, { pageId, title: 'New title' })).toEqual({
      id: pageId,
      renamed: true,
    });
    expect(paths()).toEqual([`pages/${pageId}`]);
  });
});
