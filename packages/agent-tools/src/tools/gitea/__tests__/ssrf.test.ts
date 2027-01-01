import { afterAll, describe, expect, it } from 'bun:test';
import { giteaRequest } from '../client';

// The instance URL is entered by whoever edits the team's integrations, so a call to it
// goes through the SSRF guard like every other configured address.
describe('gitea client address', () => {
  let connections = 0;
  const internal = Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      open(socket) {
        connections++;
        socket.end();
      },
      data() {},
    },
  });
  afterAll(() => internal.stop(true));

  it('names SSRF_ALLOWED_HOSTS only when a private address is refused', async () => {
    const credential = { baseUrl: `https://127.0.0.1:${internal.port}`, token: 't' };
    const { NODE_ENV, SSRF_ALLOWED_HOSTS } = process.env;
    try {
      process.env.NODE_ENV = 'test';
      delete process.env.SSRF_ALLOWED_HOSTS;
      await expect(giteaRequest(credential, 'GET', 'x')).rejects.toThrow('SSRF_ALLOWED_HOSTS');
      await expect(
        giteaRequest({ ...credential, baseUrl: 'http://127.0.0.1' }, 'GET', 'x'),
      ).rejects.toThrow(/\(url must use https\)\.$/);
    } finally {
      if (NODE_ENV === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = NODE_ENV;
      if (SSRF_ALLOWED_HOSTS !== undefined) process.env.SSRF_ALLOWED_HOSTS = SSRF_ALLOWED_HOSTS;
    }
  });

  it('refuses a loopback instance URL without sending the request', async () => {
    const credential = { baseUrl: `https://127.0.0.1:${internal.port}`, token: 't' };
    const { NODE_ENV, SSRF_ALLOWED_HOSTS } = process.env;
    try {
      process.env.NODE_ENV = 'test';
      delete process.env.SSRF_ALLOWED_HOSTS;
      await expect(giteaRequest(credential, 'GET', 'repos/a/b/issues')).rejects.toThrow(
        'private or local address',
      );
      expect(connections).toBe(0);
    } finally {
      if (NODE_ENV === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = NODE_ENV;
      if (SSRF_ALLOWED_HOSTS !== undefined) process.env.SSRF_ALLOWED_HOSTS = SSRF_ALLOWED_HOSTS;
    }
  });
});
