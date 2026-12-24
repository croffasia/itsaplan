import { afterEach, expect, it, spyOn } from 'bun:test';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { sendEmail } from '../index';

let server: Server;
let restore = () => {};

afterEach(() => {
  restore();
  server.close();
});

it('gives up on an SMTP server that never finishes its answer', async () => {
  // The greeting, then one more line of the same answer every few milliseconds.
  server = createServer((socket) => {
    socket.on('error', () => {});
    socket.write('220 slow\r\n');
    socket.once('data', () => {
      const line = setInterval(() => socket.write('250-wait\r\n'), 5);
      socket.on('close', () => clearInterval(line));
    });
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  // The deadline is a minute; here it is a tenth of a second.
  const realSetTimeout = globalThis.setTimeout;
  const spy = spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => void, ms?: number) =>
    realSetTimeout(run, ms === 60_000 ? 100 : ms)) as typeof setTimeout);
  restore = () => spy.mockRestore();

  const result = await sendEmail(
    {
      smtp: {
        enabled: true,
        host: '127.0.0.1',
        port: (server.address() as AddressInfo).port,
        encryption: 'none',
        username: '',
        password: '',
        timeout: null,
      },
      resend: { enabled: false, apiKey: '' },
      from: 'noreply@example.com',
    },
    { to: 'ann@example.com', subject: 'Hi', text: 'Hi', html: '<p>Hi</p>' },
  );

  expect(result).toEqual({ ok: false, retryable: true, error: 'smtp send timed out' });
});
