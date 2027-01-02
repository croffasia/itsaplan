import { afterAll, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { withOwnFiles } from '@repo/net';
import { facebookPublishReel, facebookPublishVideo } from '../publish';

// The check of an attachment url with the real @repo/net. Facebook is stubbed.
const apiUrl = process.env.API_URL;
const fetchSpy = spyOn(globalThis, 'fetch');

const videoUrl = 'http://localhost:1/attachments/b7cee3db-6e63-41e9-b7a9-c0f63d07024d/raw';

describe('a Facebook video or reel of an attachment', () => {
  beforeEach(() => {
    process.env.API_URL = 'http://localhost:1';
    fetchSpy.mockReset();
    fetchSpy.mockImplementation((async () => {
      throw new Error('Facebook was called');
    }) as unknown as typeof fetch);
  });
  afterAll(() => {
    fetchSpy.mockRestore();
    if (apiUrl === undefined) delete process.env.API_URL;
    else process.env.API_URL = apiUrl;
  });

  for (const tool of [facebookPublishVideo, facebookPublishReel]) {
    const publish = (status: number) =>
      withOwnFiles(
        async () => new Response('x', { status }),
        () => tool.execute({ pageAccessToken: 'page-token' }, { videoUrl, description: 'Demo' }),
      );

    it(`sends nothing to Facebook when ${tool.key} cannot tell if the file is open`, async () => {
      for (const status of [500, 503]) {
        await expect(publish(status)).rejects.toThrow(`status ${status}`);
      }
      await expect(publish(401)).rejects.toThrow('requires sign-in');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it(`goes on to Facebook when ${tool.key} gets an open file`, async () => {
      await expect(publish(200)).rejects.toThrow();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
  }
});
