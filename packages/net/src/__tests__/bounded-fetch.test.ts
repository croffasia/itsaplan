import { afterEach, describe, expect, it } from 'bun:test';
import { createServer, type RequestListener } from 'node:http';
import {
  assertPublicHttpUrl,
  isClosedOwnFile,
  pinnedFetch,
  ResponseTooLargeError,
  UrlNotAllowedError,
  withOwnFiles,
} from '../index';

describe('public-only URL policy', () => {
  const environment = process.env.NODE_ENV;
  const allowedHosts = process.env.SSRF_ALLOWED_HOSTS;
  const apiUrl = process.env.API_URL;
  afterEach(() => {
    process.env.NODE_ENV = environment;
    if (apiUrl === undefined) delete process.env.API_URL;
    else process.env.API_URL = apiUrl;
    if (allowedHosts === undefined) delete process.env.SSRF_ALLOWED_HOSTS;
    else process.env.SSRF_ALLOWED_HOSTS = allowedHosts;
  });

  it('rejects private, reserved and local addresses even in development with an allowlist', async () => {
    process.env.NODE_ENV = 'development';
    process.env.SSRF_ALLOWED_HOSTS = '127.0.0.1,localhost';
    for (const host of [
      '127.0.0.1',
      'localhost',
      '10.0.0.1',
      '169.254.169.254',
      '224.0.0.1',
      '255.255.255.255',
      '[::1]',
      '[fe90::1]',
      '[fea0::1]',
      '[feb0::1]',
      '[::ffff:127.0.0.1]',
      '[2001:db8::1]',
      '[2002:7f00:1::]',
    ]) {
      await expect(
        assertPublicHttpUrl(`http://${host}/`, { publicOnly: true }),
      ).rejects.toBeInstanceOf(UrlNotAllowedError);
    }
  });

  it('rejects credentials and non-HTTP schemes', async () => {
    for (const url of [
      'https://user:secret@example.com/',
      'file:///etc/passwd',
      'javascript:alert(1)',
    ]) {
      await expect(assertPublicHttpUrl(url, { publicOnly: true })).rejects.toBeInstanceOf(
        UrlNotAllowedError,
      );
    }
  });

  it('refuses a hostname resolving privately despite its allowlist entry', async () => {
    process.env.NODE_ENV = 'development';
    process.env.SSRF_ALLOWED_HOSTS = 'localtest.me';
    await expect(
      assertPublicHttpUrl('https://localtest.me/', { publicOnly: true }),
    ).rejects.toBeInstanceOf(UrlNotAllowedError);
  });

  it('takes an attachment of this instance only when asked to', async () => {
    const file = '/attachments/b7cee3db-6e63-41e9-b7a9-c0f63d07024d/raw';
    process.env.API_URL = 'http://localhost:3000/';
    const policy = { publicOnly: true, ownFiles: 'anyone' as const };
    for (const url of [
      `http://localhost:3000${file}`,
      `http://localhost:3000/initiative-${file.slice(1)}`,
    ]) {
      expect((await assertPublicHttpUrl(url, policy)).href).toBe(url);
      await expect(assertPublicHttpUrl(url, { publicOnly: true })).rejects.toBeInstanceOf(
        UrlNotAllowedError,
      );
    }
    for (const url of [
      'http://localhost:3000/',
      'http://localhost:3000/projects',
      `http://localhost:3000${file}/../../../projects`,
      `http://localhost:30001${file}`,
      `http://127.0.0.1:3000${file}`,
      `http://user:secret@localhost:3000${file}`,
    ]) {
      await expect(assertPublicHttpUrl(url, policy)).rejects.toBeInstanceOf(UrlNotAllowedError);
    }
    delete process.env.API_URL;
    await expect(
      assertPublicHttpUrl(`http://localhost:3000${file}`, policy),
    ).rejects.toBeInstanceOf(UrlNotAllowedError);
  });

  it('hands only an attachment of this instance to the reader of own files', async () => {
    process.env.API_URL = 'http://localhost:1/base';
    const path = '/attachments/b7cee3db-6e63-41e9-b7a9-c0f63d07024d/raw';
    const file = `http://localhost:1/base${path}?download=1`;
    const policy = { publicOnly: true, ownFiles: 'caller' };
    const read: string[] = [];
    const open = (url: string, init: object) =>
      withOwnFiles(
        async (opened, as) => {
          read.push(`${as} ${opened}`);
          return new Response('content', { status: 203, headers: { 'content-type': 'text/x' } });
        },
        () => pinnedFetch(url, init),
      );

    const res = await open(file, { ...policy, maxBytes: 7 });
    expect([res.status, res.headers.get('content-type'), await res.text()]).toEqual([
      203,
      'text/x',
      'content',
    ]);
    expect(await (await open(file, { ...policy, streamBody: true })).text()).toBe('content');
    await expect(open(file, { ...policy, maxBytes: 6 })).rejects.toBeInstanceOf(
      ResponseTooLargeError,
    );
    await open(file, { ...policy, ownFiles: 'anyone' });
    expect(read).toEqual([...Array(3).fill(`caller ${path}`), `anyone ${path}`]);

    for (const [url, init] of [
      [file, { publicOnly: true }],
      [`http://localhost:2/base${path}`, policy],
      ['http://localhost:1/base/projects', policy],
    ] as const) {
      await expect(open(url, init)).rejects.toBeInstanceOf(UrlNotAllowedError);
    }
    expect(read).toHaveLength(4);
  });

  it('ends the read of an own file that stalls, or whose signal aborts', async () => {
    process.env.API_URL = 'http://localhost:1';
    const file = 'http://localhost:1/attachments/b7cee3db-6e63-41e9-b7a9-c0f63d07024d/raw';
    const never = new Promise<never>(() => {});
    let canceled = 0;
    const bodyOf = (pull: (controller: ReadableStreamDefaultController) => Promise<void>) =>
      new Response(new ReadableStream({ pull, cancel: () => void canceled++ }));
    const stalled = async () => bodyOf(() => never);
    const endless = async () =>
      bodyOf(async (controller) => {
        await Bun.sleep(10);
        controller.enqueue(new Uint8Array(1));
      });
    const open = (read: () => Promise<Response>, init: object) =>
      withOwnFiles(read, () =>
        pinnedFetch(file, { publicOnly: true, ownFiles: 'caller', ...init }),
      );
    const idle = { timeoutMs: 50 };
    const aborted = () => ({ timeoutMs: 5000, signal: AbortSignal.timeout(50) });

    await expect(open(() => never, idle)).rejects.toThrow('timed out');
    await expect(open(() => never, aborted())).rejects.toThrow('timed out');
    expect(canceled).toBe(0);
    await expect(open(stalled, idle)).rejects.toThrow('timed out');
    await expect(open(endless, aborted())).rejects.toThrow('timed out');
    const streamed = await open(stalled, { ...idle, streamBody: true });
    await expect(streamed.text()).rejects.toThrow('timed out');
    expect(canceled).toBe(3);

    // Aborted while nobody was reading.
    const controller = new AbortController();
    const left = await open(endless, { signal: controller.signal, streamBody: true });
    const reader = left.body!.getReader();
    await reader.read();
    await Bun.sleep(30);
    controller.abort();
    await expect(reader.read().then(() => reader.read())).rejects.toThrow('aborted');
    expect(canceled).toBe(4);

    // An answer after the timeout is let go.
    const late = () => Bun.sleep(80).then(stalled);
    await expect(open(late, idle)).rejects.toThrow('timed out');
    await Bun.sleep(60);
    expect(canceled).toBe(5);

    // Data that keeps coming is no stall, however long the whole file takes.
    let chunks = 8;
    const slow = async () =>
      bodyOf(async (controller) => {
        await Bun.sleep(15);
        if (chunks-- > 0) controller.enqueue(new Uint8Array(1));
        else controller.close();
      });
    expect((await (await open(slow, idle)).arrayBuffer()).byteLength).toBe(8);
  });

  it('tells a file of this instance that asks for sign-in, though the api cannot reach itself', async () => {
    process.env.API_URL = 'http://localhost:1';
    const file = 'http://localhost:1/attachments/b7cee3db-6e63-41e9-b7a9-c0f63d07024d/raw';
    let publicStatus = 401;
    const isClosed = (url: string) =>
      withOwnFiles(
        async (_path, as) => new Response('x', { status: as === 'anyone' ? publicStatus : 200 }),
        () => isClosedOwnFile(url),
      );
    expect(await isClosed(file)).toBe(true);
    expect(await isClosed('http://localhost:1/projects')).toBe(false);
    for (publicStatus of [200, 404]) expect(await isClosed(file)).toBe(false);
    for (publicStatus of [500, 503]) {
      await expect(isClosed(file)).rejects.toThrow(`status ${publicStatus}`);
    }
    await expect(
      withOwnFiles(
        () => Promise.reject(new Error('no database')),
        () => isClosedOwnFile(file),
      ),
    ).rejects.toThrow('no database');
  });

  it('honors an already aborted signal before DNS or HTTP', async () => {
    await expect(
      pinnedFetch('https://example.com', { publicOnly: true, signal: AbortSignal.abort() }),
    ).rejects.toBeDefined();
  });
});

describe('bounded pinned fetch', () => {
  const environment = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = environment;
  });

  async function withServer(handler: RequestListener, run: (url: string) => Promise<void>) {
    const server = createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test port');
    process.env.NODE_ENV = 'development';
    try {
      await run(`http://127.0.0.1:${address.port}`);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  it('accepts exactly the byte limit and rejects a larger response', async () => {
    await withServer(
      (_req, res) => res.end('12345'),
      async (url) => {
        expect(await (await pinnedFetch(url, { maxBytes: 5 })).text()).toBe('12345');
        await expect(pinnedFetch(url, { maxBytes: 4 })).rejects.toThrow('byte limit');
        await expect(pinnedFetch(url, { maxBytes: 4 })).rejects.toBeInstanceOf(
          ResponseTooLargeError,
        );
      },
    );
  });

  it('aborts a response that keeps sending bytes before its inactivity timeout', async () => {
    await withServer(
      (_req, res) => {
        const timer = setInterval(() => res.write('x'), 10);
        res.on('close', () => clearInterval(timer));
      },
      async (url) => {
        await expect(
          pinnedFetch(url, { timeoutMs: 500, signal: AbortSignal.timeout(80) }),
        ).rejects.toThrow('timed out');
      },
    );
  });

  it('returns only the bounded prefix when requested for document metadata', async () => {
    await withServer(
      (_req, res) => res.end('123456789'),
      async (url) => {
        expect(await (await pinnedFetch(url, { maxBytes: 5, truncateBody: true })).text()).toBe(
          '12345',
        );
      },
    );
  });

  it('returns a redirect without following its target', async () => {
    await withServer(
      (_req, res) => {
        res.writeHead(302, { Location: 'http://169.254.169.254/' });
        res.end();
      },
      async (url) => {
        expect((await pinnedFetch(url, { maxBytes: 512 })).status).toBe(302);
      },
    );
  });

  it('rejects invalid upstream status codes without leaving the request pending', async () => {
    await withServer(
      (_req, res) => {
        res.writeHead(600);
        res.end();
      },
      async (url) => {
        await expect(pinnedFetch(url, { signal: AbortSignal.timeout(100) })).rejects.toThrow(
          'invalid HTTP status',
        );
      },
    );
  });

  // Sends one part, then keeps the response open until the client leaves.
  function openEnded(closed: () => void): RequestListener {
    return (_req, res) => {
      res.on('close', closed);
      res.write('first');
    };
  }

  it('hands over a streamed body while the server is still sending it', async () => {
    const finish = Promise.withResolvers<void>();
    await withServer(
      async (_req, res) => {
        res.writeHead(201, { 'x-kind': 'stream' });
        res.write('first');
        await finish.promise;
        res.end('second');
      },
      async (url) => {
        const res = await pinnedFetch(url, { streamBody: true });
        expect(res.status).toBe(201);
        expect(res.headers.get('x-kind')).toBe('stream');
        const reader = res.body!.getReader();
        const read = async () => new TextDecoder().decode((await reader.read()).value);
        expect(await read()).toBe('first');
        finish.resolve();
        expect(await read()).toBe('second');
        expect((await reader.read()).done).toBe(true);
      },
    );
  });

  it('ends a streamed body with the reason of the signal, and closes the connection', async () => {
    const closed = Promise.withResolvers<void>();
    await withServer(openEnded(closed.resolve), async (url) => {
      const controller = new AbortController();
      const res = await pinnedFetch(url, { streamBody: true, signal: controller.signal });
      const reader = res.body!.getReader();
      await reader.read();
      const next = reader.read();
      controller.abort();
      await expect(next).rejects.toMatchObject({ name: 'AbortError' });
      await closed.promise;
    });
  });

  it('closes the connection of a streamed body its reader gave up on', async () => {
    const closed = Promise.withResolvers<void>();
    await withServer(openEnded(closed.resolve), async (url) => {
      const res = await pinnedFetch(url, { streamBody: true });
      await res.body!.cancel();
      await closed.promise;
    });
  });

  // One signal covers every request of an agent's run, so it fires after most of them ended.
  it('ignores the signal once a streamed body was read or given up', async () => {
    await withServer(
      (_req, res) => res.end('all'),
      async (url) => {
        const controller = new AbortController();
        const init = { streamBody: true, signal: controller.signal, timeoutMs: 50 };
        expect(await (await pinnedFetch(url, init)).text()).toBe('all');
        await (await pinnedFetch(url, init)).body!.cancel();
        controller.abort();
        await Bun.sleep(100);
      },
    );
  });

  it('closes the connection of a streamed answer that has no body to read', async () => {
    const closed = Promise.withResolvers<void>();
    await withServer(
      (_req, res) => {
        res.on('close', closed.resolve);
        res.writeHead(205, { 'transfer-encoding': 'chunked' });
        res.write('more');
      },
      async (url) => {
        expect((await pinnedFetch(url, { streamBody: true })).body).toBeNull();
        await closed.promise;
      },
    );
  });

  it('ends a streamed body that falls silent', async () => {
    await withServer(
      openEnded(() => {}),
      async (url) => {
        const res = await pinnedFetch(url, { streamBody: true, timeoutMs: 100 });
        await expect(res.text()).rejects.toThrow('timed out');
      },
    );
  });
});
