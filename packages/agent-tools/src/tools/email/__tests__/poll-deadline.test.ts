import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import type { ToolConfig } from '../../../types';
import { pollInbox, readInboxCursor } from '../poll';

// A mail server that answers every command with untagged lines and never completes it, so the
// socket is never idle.
describe('a mail server that keeps sending', () => {
  const allowedHosts = process.env.SSRF_ALLOWED_HOSTS;
  let server: Server;
  let sockets: Socket[];
  let closed: Promise<void>;
  let credential: ToolConfig;

  beforeEach(async () => {
    process.env.SSRF_ALLOWED_HOSTS = '127.0.0.1';
    const { promise, resolve } = Promise.withResolvers<void>();
    closed = promise;
    sockets = [];
    server = createServer((socket) => {
      sockets.push(socket);
      const timer = setInterval(() => socket.write('* OK still working\r\n'), 20);
      socket.on('error', () => {});
      socket.on('close', () => {
        clearInterval(timer);
        resolve();
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    credential = {
      address: 'agent@example.com',
      password: 'pw',
      imapHost: '127.0.0.1',
      imapPort: (server.address() as AddressInfo).port,
    };
  });

  afterEach(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
    if (allowedHosts === undefined) delete process.env.SSRF_ALLOWED_HOSTS;
    else process.env.SSRF_ALLOWED_HOSTS = allowedHosts;
  });

  it('ends a poll at its deadline and closes the connection', async () => {
    const error = await pollInbox(credential, null, { timeoutMs: 200 }).catch((err) => err);
    expect(error).toBeInstanceOf(Error);
    await closed;
  }, 2_000);

  it('closes the connection of a baseline read that timed out', async () => {
    const error = await readInboxCursor(credential, { timeoutMs: 200 }).catch((err) => err);
    expect(error).toBeInstanceOf(Error);
    await closed;
  }, 2_000);
});
