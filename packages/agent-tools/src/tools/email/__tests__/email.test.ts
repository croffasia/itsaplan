import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { Readable } from 'node:stream';
import { PrivateAddressError, UrlNotAllowedError } from '@repo/net';

const resolvePublicHost = mock(async (_host: string) => '203.0.113.5');
mock.module('@repo/net', () => ({ resolvePublicHost, PrivateAddressError, UrlNotAllowedError }));

class TokenError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}
const microsoftAccessToken = mock(async () => 'ms-token');
mock.module('@repo/mailer', () => ({ microsoftAccessToken, TokenError }));

interface Sent {
  envelope: { from: string; to: string[] };
  raw: Buffer;
}
const smtp = {
  options: [] as Record<string, unknown>[],
  sent: [] as Sent[],
  verify: mock(async () => true),
};
mock.module('nodemailer', () => ({
  default: {
    createTransport: (options: Record<string, unknown>) => {
      smtp.options.push(options);
      return {
        sendMail: async (mail: Sent) => {
          smtp.sent.push(mail);
          return { rejected: [] };
        },
        verify: smtp.verify,
        close: () => {},
      };
    },
  },
}));

const address = (name: string, mail: string) => ({ name, address: mail });
const imap = {
  options: undefined as Record<string, unknown> | undefined,
  connect: mock(async () => {}),
  capabilities: new Map<string, boolean>(),
  opened: [] as unknown[],
  mailbox: { path: 'INBOX', exists: 3, uidValidity: 100n, uidNext: 10 } as {
    path: string;
    exists: number;
    uidValidity: bigint;
    uidNext?: number;
  },
  searchUids: [5, 9, 7] as number[] | false,
  searchCalls: [] as unknown[],
  query: undefined as unknown,
  calls: [] as unknown[][],
  appended: [] as { path: string; raw: string; flags: string[] }[],
  structure: undefined as unknown,
  parts: {} as Record<string, string>,
  big: undefined as string | undefined,
  // What fetchAll yields in place of one whole row for each message.
  onFetchAll: undefined as ((rows: { uid: number }[]) => unknown[]) | undefined,
  gone: undefined as number | undefined,
  // Stands in for a download, by its number from 1.
  onDownload: undefined as ((count: number) => unknown) | undefined,
  downloads: 0,
  ended: false,
};

class FakeImapFlow {
  usable = true;
  capabilities = imap.capabilities;
  mailbox: typeof imap.mailbox | false = false;
  constructor(options: Record<string, unknown>) {
    imap.options = options;
  }
  on() {}
  connect() {
    return imap.connect();
  }
  async logout() {}
  close() {}
  async mailboxOpen(path: string, options?: unknown) {
    imap.opened.push([path, options]);
    this.mailbox = { ...imap.mailbox, path };
    return this.mailbox;
  }
  async list() {
    return [
      { path: 'INBOX', flags: new Set(), specialUse: '\\Inbox' },
      { path: '[Mail]', flags: new Set(['\\Noselect']) },
      { path: 'Sent Items', flags: new Set(), specialUse: '\\Sent' },
    ];
  }
  async search(query: unknown) {
    imap.query = query;
    imap.searchCalls.push(query);
    return imap.searchUids;
  }
  async fetchAll(uids: number[]) {
    const rows = uids.map((uid) => ({
      uid,
      flags: new Set(uid === 9 ? ['\\Seen'] : []),
      bodyStructure: imap.structure ?? { part: '1', type: 'text/plain' },
      internalDate: new Date('2026-06-14T10:00:00Z'),
      envelope: {
        subject: `m${uid}`,
        messageId: `<m${uid}@example.com>`,
        from: [address('Ann', 'ann@example.com')],
        to: [address('', 'agent@example.com')],
      },
    }));
    return imap.onFetchAll?.(rows) ?? rows;
  }
  async fetchOne(uid: string) {
    if (imap.ended) throw new Error('Connection not available');
    if (imap.gone === Number(uid)) return false;
    return {
      uid: Number(uid),
      flags: new Set(['\\Seen']),
      headers: Buffer.from('References: <a@x>\r\n <b@x>\r\n'),
      bodyStructure: imap.structure ?? { part: '1', type: 'text/plain' },
      envelope: {
        subject: 'Invoice',
        messageId: '<c@x>',
        from: [address('Ann', 'ann@example.com')],
        replyTo: [address('Billing', 'billing@example.com')],
        to: [address('', 'agent@example.com'), address('Bob', 'bob@example.com')],
        cc: [address('', 'BILLING@example.com'), address('', 'carol@example.com')],
      },
    };
  }
  async download(_uid: string, part: string, options?: { maxBytes?: number }) {
    const other = imap.onDownload?.(++imap.downloads);
    if (other) return other;
    const data =
      imap.big === part ? Buffer.alloc(60 * 1024 * 1024) : Buffer.from(imap.parts[part] ?? '');
    return { content: Readable.from([data.subarray(0, options?.maxBytes)]) };
  }
  async append(path: string, raw: Buffer, flags: string[]) {
    imap.appended.push({ path, raw: raw.toString(), flags });
    return { uid: 1 };
  }
  async messageFlagsAdd(range: unknown, flags: string[]) {
    imap.calls.push(['add', range, flags]);
    return true;
  }
  async messageFlagsRemove(range: unknown, flags: string[]) {
    imap.calls.push(['remove', range, flags]);
    return true;
  }
}
mock.module('imapflow', () => ({ ImapFlow: FakeImapFlow }));

const { getTool } = await import('../../../registry');
const { htmlToText } = await import('../read');
const { verifyEmail } = await import('../verify');
const { pollInbox } = await import('../poll');

const tool = (key: string) => getTool(key)!.tool;
const emailSearch = tool('email_search');
const emailRead = tool('email_read');
const emailReadAttachment = tool('email_read_attachment');
const emailMark = tool('email_mark');
const emailSend = tool('email_send');
const emailReply = tool('email_reply');
const outlookSend = tool('outlook_send');

const password = {
  address: 'agent@example.com',
  password: 'app-password',
  imapHost: 'imap.example.com',
  smtpHost: 'smtp.example.com',
};
const microsoft = {
  address: 'agent@contoso.com',
  tenantId: 'tenant',
  clientId: 'client',
  clientSecret: 'secret',
};

describe('email', () => {
  beforeEach(() => {
    Object.assign(imap, {
      options: undefined,
      capabilities: new Map(),
      opened: [],
      mailbox: { path: 'INBOX', exists: 3, uidValidity: 100n, uidNext: 10 },
      searchUids: [5, 9, 7],
      searchCalls: [],
      calls: [],
      appended: [],
      structure: undefined,
      parts: {},
      big: undefined,
      onFetchAll: undefined,
      gone: undefined,
      onDownload: undefined,
      downloads: 0,
      ended: false,
    });
    imap.connect.mockImplementation(async () => {});
    smtp.options = [];
    smtp.sent = [];
    smtp.verify.mockImplementation(async () => true);
    resolvePublicHost.mockImplementation(async () => '203.0.113.5');
    microsoftAccessToken.mockImplementation(async () => 'ms-token');
  });

  it('gives each way of signing in its own integration, tools and required fields', () => {
    const fields = (key: string) =>
      getTool(key)!
        .integration.credentialSchema.filter((f) => f.required)
        .map((f) => f.key);
    expect(getTool('email_reply')?.integration.key).toBe('email');
    expect(fields('email_search')).toEqual(['address', 'password', 'imapHost']);
    expect(getTool('outlook_reply')?.integration.key).toBe('outlook');
    expect(fields('outlook_search')).toEqual(['address', 'tenantId', 'clientId', 'clientSecret']);
    expect(tool('outlook_read').description).toContain('outlook_read_attachment');
  });

  it('connects to the checked address and verifies TLS against the hostname', async () => {
    await emailSearch.execute(password, {});
    expect(resolvePublicHost).toHaveBeenCalledWith('imap.example.com');
    expect(imap.options).toMatchObject({
      host: '203.0.113.5',
      servername: 'imap.example.com',
      port: 993,
      secure: true,
      connectionTimeout: 30_000,
      greetingTimeout: 30_000,
      socketTimeout: 30_000,
      auth: { user: 'agent@example.com', pass: 'app-password' },
    });

    await emailSearch.execute({ ...password, imapPort: 143 }, {});
    expect(imap.options).toMatchObject({ port: 143, secure: false, doSTARTTLS: true });
  });

  it('searches with the given conditions and returns the newest first', async () => {
    const result = (await emailSearch.execute(password, {
      folder: 'Archive',
      from: 'ann',
      since: '2026-06-14',
      unread: true,
      limit: 2,
    })) as { total: number; messages: { uid: number; unread: boolean }[] };

    expect(imap.opened).toEqual([['Archive', { readOnly: true }]]);
    expect(imap.query).toEqual({ from: 'ann', since: new Date('2026-06-14'), seen: false });
    expect(result.total).toBe(3);
    expect(result.messages.map((m) => [m.uid, m.unread])).toEqual([
      [9, false],
      [7, true],
    ]);
  });

  it('reads the text part, lists the attachments and opens one', async () => {
    imap.structure = {
      type: 'multipart/mixed',
      childNodes: [
        {
          type: 'multipart/alternative',
          childNodes: [
            { part: '1.1', type: 'text/plain' },
            { part: '1.2', type: 'text/html' },
          ],
        },
        {
          part: '2',
          type: 'application/pdf',
          disposition: 'attachment',
          dispositionParameters: { filename: 'invoice.pdf' },
          size: 1200,
        },
        { part: '3', type: 'image/png', disposition: 'inline', size: 300 },
        {
          part: '4',
          type: 'message/rfc822',
          size: 900,
          childNodes: [{ part: '4.1', type: 'text/plain' }],
        },
      ],
    };
    imap.parts = { '1.1': 'Plain body', '1.2': '<p>HTML body</p>', '2': '%PDF' };

    const result = (await emailRead.execute(password, { uid: 4 })) as Record<string, unknown>;
    expect(result.text).toBe('Plain body');
    expect(result.attachments).toEqual([
      { id: '2', filename: 'invoice.pdf', type: 'application/pdf', size: 1200 },
      { id: '3', filename: 'unnamed', type: 'image/png', size: 300 },
      { id: '4', filename: 'message.eml', type: 'message/rfc822', size: 900 },
    ]);
    expect(imap.opened).toEqual([['INBOX', { readOnly: true }]]);

    expect(await emailReadAttachment.execute(password, { uid: 4, attachment: '2' })).toEqual({
      filename: 'invoice.pdf',
      contentType: 'application/pdf',
      data: Buffer.from('%PDF'),
    });
    await expect(
      emailReadAttachment.execute(password, { uid: 4, attachment: '1.1' }),
    ).rejects.toThrow('has no attachment 1.1');

    imap.big = '2';
    await expect(
      emailReadAttachment.execute(password, { uid: 4, attachment: '2' }),
    ).rejects.toThrow('invoice.pdf is larger than 50 MB');
  });

  it('turns an HTML-only body into text with link targets', async () => {
    const html =
      '<html><head><style>p{}</style></head><body><p>Hi&nbsp;Ann,</p><p>Pay <a href="https://pay.example.com/1">here</a> &amp; reply.<br>Thanks</p></body></html>';
    expect(await htmlToText(html)).toBe(
      'Hi Ann,\nPay here (https://pay.example.com/1) & reply.\nThanks',
    );
    expect(
      await htmlToText(
        '<a href="https://x.example/?a=1&amp;b=2">https://x.example/?a=1&amp;b=2</a><!-- note --><script>run()</script>',
      ),
    ).toBe('https://x.example/?a=1&b=2');
  });

  it('marks messages read and removes a flag', async () => {
    await emailMark.execute(password, { uids: [3, 4], read: true, flagged: false });
    expect(imap.calls).toEqual([
      ['add', [3, 4], ['\\Seen']],
      ['remove', [3, 4], ['\\Flagged']],
    ]);
  });

  it('replies in the thread to everyone but the mailbox itself and saves a copy to Sent', async () => {
    const result = (await emailReply.execute(password, {
      uid: 12,
      text: 'Paid.',
      all: true,
    })) as Record<string, unknown>;

    const [mail] = smtp.sent;
    const raw = mail!.raw.toString();
    expect(mail!.envelope).toEqual({
      from: 'agent@example.com',
      to: ['billing@example.com', 'bob@example.com', 'carol@example.com'],
    });
    expect(raw).toContain('Subject: Re: Invoice');
    expect(raw).toContain('In-Reply-To: <c@x>');
    expect(raw).toContain('References: <a@x> <b@x> <c@x>');
    expect(smtp.options[0]).toMatchObject({
      host: '203.0.113.5',
      port: 465,
      secure: true,
      tls: { servername: 'smtp.example.com' },
      auth: { user: 'agent@example.com', pass: 'app-password' },
    });
    expect(imap.appended).toEqual([{ path: 'Sent Items', raw, flags: ['\\Seen'] }]);
    expect(imap.calls).toEqual([['add', '12', ['\\Answered']]]);
    expect(result).toMatchObject({ sent: true, savedToSent: true });
  });

  it('keeps Bcc out of the sent message and in its copy in Sent', async () => {
    const message = {
      to: ['ann@example.com'],
      bcc: ['boss@example.com'],
      subject: 'Hi',
      text: 'Hi',
    };
    await emailSend.execute(password, message);
    const sent = smtp.sent[0]!.raw.toString();
    expect(smtp.sent[0]!.envelope.to).toEqual(['ann@example.com', 'boss@example.com']);
    expect(sent).not.toContain('boss@example.com');
    expect(imap.appended[0]!.raw.replace('Bcc: boss@example.com\r\n', '')).toBe(sent);

    imap.appended = [];
    imap.capabilities.set('X-GM-EXT-1', true);
    await emailSend.execute(password, message);
    expect(imap.appended).toEqual([]);
  });

  it('signs in to Microsoft 365 with the app token and its own servers', async () => {
    await outlookSend.execute(microsoft, { to: ['ann@example.com'], subject: 'Hi', text: 'Hi' });
    expect(microsoftAccessToken).toHaveBeenCalledWith({
      tenantId: 'tenant',
      clientId: 'client',
      clientSecret: 'secret',
    });
    expect(resolvePublicHost.mock.calls.map(([host]) => host)).toContain('outlook.office365.com');
    expect(imap.options).toMatchObject({
      auth: { user: 'agent@contoso.com', accessToken: 'ms-token' },
    });
    expect(smtp.options[0]).toMatchObject({
      port: 587,
      secure: false,
      requireTLS: true,
      tls: { servername: 'smtp.office365.com' },
      auth: { type: 'OAuth2', user: 'agent@contoso.com', accessToken: 'ms-token' },
    });
    expect(imap.appended).toEqual([]);
  });

  it('only reads with a password mailbox that has no SMTP server', async () => {
    const readOnly = { ...password, smtpHost: '' };
    smtp.verify.mockImplementation(async () => {
      throw Object.assign(new Error('535 bad'), { code: 'EAUTH' });
    });
    expect(await verifyEmail(readOnly, new AbortController().signal)).toBe('valid');
    await expect(
      emailSend.execute(readOnly, { to: ['ann@example.com'], subject: 'Hi', text: 'Hi' }),
    ).rejects.toThrow('Sending is not set up for this mailbox');
    expect(smtp.sent).toEqual([]);
  });

  it('rejects a refused sign-in or a missing setting, and reports other failures as unavailable', async () => {
    const signal = new AbortController().signal;
    expect(await verifyEmail(password, signal)).toBe('valid');
    expect(await verifyEmail({ ...password, password: '' }, signal)).toBe('rejected');

    imap.connect.mockImplementation(async () => {
      throw Object.assign(new Error('auth'), { authenticationFailed: true });
    });
    expect(await verifyEmail(password, signal)).toBe('rejected');

    imap.connect.mockImplementation(async () => {});
    smtp.verify.mockImplementation(async () => {
      throw Object.assign(new Error('535 bad'), { code: 'EAUTH' });
    });
    expect(await verifyEmail(password, signal)).toBe('rejected');

    smtp.verify.mockImplementation(async () => {
      throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' });
    });
    expect(await verifyEmail(password, signal)).toBe('unavailable');

    microsoftAccessToken.mockImplementation(async () => {
      throw new TokenError('microsoft refused the credentials', false);
    });
    expect(await verifyEmail(microsoft, signal)).toBe('rejected');

    resolvePublicHost.mockImplementation(async () => {
      throw new UrlNotAllowedError('host must be a hostname only');
    });
    expect(await verifyEmail({ ...password, imapHost: 'imap.example.com:993' }, signal)).toBe(
      'rejected',
    );

    resolvePublicHost.mockImplementation(async () => {
      throw new PrivateAddressError('url must not point to a private or local address');
    });
    await expect(verifyEmail(password, signal)).rejects.toBeInstanceOf(UrlNotAllowedError);
  });

  describe('pollInbox', () => {
    it('baselines an existing mailbox without returning old messages', async () => {
      imap.mailbox = { path: 'INBOX', exists: 40, uidValidity: 500n, uidNext: 42 };
      const res = await pollInbox(password, null);
      expect(res).toEqual({
        cursor: { uidValidity: '500', lastUid: 41 },
        messages: [],
        hasMore: false,
      });
      expect(imap.opened).toEqual([['INBOX', { readOnly: true }]]);
      expect(imap.searchCalls).toEqual([]);
    });

    it('falls back to searching all UIDs when uidNext is absent on baseline', async () => {
      imap.mailbox = { path: 'INBOX', exists: 3, uidValidity: 500n };
      imap.searchUids = [2, 11, 7];
      const res = await pollInbox(password, null);
      expect(res).toEqual({
        cursor: { uidValidity: '500', lastUid: 11 },
        messages: [],
        hasMore: false,
      });
    });

    it('skips searching when uidNext has not advanced past the cursor', async () => {
      imap.mailbox = { path: 'INBOX', exists: 10, uidValidity: 500n, uidNext: 42 };
      const res = await pollInbox(password, { uidValidity: '500', lastUid: 41 });
      expect(res).toEqual({
        cursor: { uidValidity: '500', lastUid: 41 },
        messages: [],
        hasMore: false,
      });
      expect(imap.searchCalls).toEqual([]);
    });

    it('fetches only messages strictly above lastUid in ascending order and filters RFC 3501 N:* spillover', async () => {
      imap.mailbox = { path: 'INBOX', exists: 12, uidValidity: 500n, uidNext: 45 };
      // Simulate RFC 3501 N:* returning lastUid (41) along with new UIDs 43 and 42.
      imap.searchUids = [41, 43, 42];
      imap.parts = { '1': 'Hello from mail' };
      const res = await pollInbox(password, { uidValidity: '500', lastUid: 41 });
      expect(imap.searchCalls).toEqual([{ uid: '42:*' }]);
      expect(res.cursor).toEqual({ uidValidity: '500', lastUid: 43 });
      expect(res.hasMore).toBe(false);
      expect(res.messages.map((m) => [m.uid, m.subject, m.messageId, m.text])).toEqual([
        [42, 'Invoice', '<c@x>', 'Hello from mail'],
        [43, 'Invoice', '<c@x>', 'Hello from mail'],
      ]);
    });

    it('re-baselines without returning messages when UIDVALIDITY changes', async () => {
      imap.mailbox = { path: 'INBOX', exists: 5, uidValidity: 999n, uidNext: 6 };
      const res = await pollInbox(password, { uidValidity: '500', lastUid: 41 });
      expect(res).toEqual({
        cursor: { uidValidity: '999', lastUid: 5 },
        messages: [],
        hasMore: false,
      });
    });

    it('caps per-tick batch size and reports hasMore while advancing cursor only through the batch', async () => {
      imap.mailbox = { path: 'INBOX', exists: 20, uidValidity: 500n, uidNext: 50 };
      imap.searchUids = [42, 43, 44, 45];
      imap.parts = { '1': 'Body' };
      const res = await pollInbox(password, { uidValidity: '500', lastUid: 41 }, { limit: 2 });
      expect(res.cursor).toEqual({ uidValidity: '500', lastUid: 43 });
      expect(res.hasMore).toBe(true);
      expect(res.messages.map((m) => m.uid)).toEqual([42, 43]);
    });

    it('truncates oversized bodies and marks truncated', async () => {
      imap.mailbox = { path: 'INBOX', exists: 2, uidValidity: 500n, uidNext: 43 };
      imap.searchUids = [42];
      imap.parts = { '1': 'x'.repeat(200) };
      const res = await pollInbox(
        password,
        { uidValidity: '500', lastUid: 41 },
        { maxBodyChars: 50 },
      );
      expect(res.messages[0]).toMatchObject({ text: 'x'.repeat(50), truncated: true });
    });

    describe('a read that ends early', () => {
      const cursor = { uidValidity: '500', lastUid: 41 };

      beforeEach(() => {
        imap.mailbox = { path: 'INBOX', exists: 3, uidValidity: 500n, uidNext: 44 };
        imap.searchUids = [42, 43];
        imap.parts = { '1': 'Body' };
      });

      const failure = (code: string, responseStatus?: string) =>
        Object.assign(new Error('Command failed'), { code, responseStatus });
      const poll = () => pollInbox(password, cursor).catch((err: Error) => err);

      it('fails when the session closes between two bodies', async () => {
        // A download on a closed client answers an empty object.
        imap.onDownload = (count) => {
          if (count === 1) return undefined;
          imap.ended = true;
          return {};
        };
        expect(await poll()).toBeInstanceOf(Error);
      });

      it('fails when the server says goodbye between two bodies', async () => {
        // The client stays usable until its deferred close runs.
        imap.onDownload = (count) => {
          if (count === 1) return undefined;
          imap.ended = true;
          throw failure('NoMailboxSelected');
        };
        expect(await poll()).toBeInstanceOf(Error);
      });

      it('fails when the server throttles a body', async () => {
        imap.onDownload = () => {
          throw failure('ETHROTTLE', 'NO');
        };
        expect(await poll()).toBeInstanceOf(Error);
      });

      it('marks a body the server refused or no longer has as truncated', async () => {
        imap.onDownload = (count) => {
          if (count === 1) return {};
          throw failure('', 'NO');
        };
        const res = await pollInbox(password, cursor);
        expect(res.messages.map((m) => [m.uid, m.text, m.truncated])).toEqual([
          [42, '', true],
          [43, '', true],
        ]);
      });

      it('takes no message from a flag update that arrives during the fetch', async () => {
        imap.onFetchAll = (rows) => [...rows, { uid: 42, flags: new Set(['\\Seen']) }];
        const res = await pollInbox(password, cursor);
        expect(res.messages.map((m) => m.uid)).toEqual([42, 43]);
      });

      it('takes every message when a flag update precedes a throttled fetch', async () => {
        // The retry skips every row up to the highest UID it yielded, the flag update included.
        imap.onFetchAll = () => [{ uid: 43, flags: new Set(['\\Seen']) }];
        const res = await pollInbox(password, cursor);
        expect(res.messages.map((m) => m.uid)).toEqual([42, 43]);
      });

      it('takes one whole message from metadata split over two rows', async () => {
        imap.onFetchAll = (rows) =>
          rows.flatMap((row) => [
            { ...row, bodyStructure: undefined },
            { ...row, envelope: undefined },
          ]);
        const res = await pollInbox(password, cursor);
        expect(res.messages.map((m) => [m.uid, m.from, m.text])).toEqual([
          [42, 'Ann <ann@example.com>', 'Body'],
          [43, 'Ann <ann@example.com>', 'Body'],
        ]);
      });

      it('skips a message that is gone before its fetch', async () => {
        imap.gone = 42;
        const res = await pollInbox(password, cursor);
        expect(res.cursor.lastUid).toBe(43);
        expect(res.messages.map((m) => m.uid)).toEqual([43]);
      });

      it('sets no baseline when the server refuses the search for it', async () => {
        imap.mailbox = { path: 'INBOX', exists: 3, uidValidity: 500n };
        imap.searchUids = false;
        const res = await pollInbox(password, null).catch((err: Error) => err);
        expect(res).toBeInstanceOf(Error);
      });
    });
  });
});
