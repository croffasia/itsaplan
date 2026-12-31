import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { Readable } from 'node:stream';
import { HostNotResolvedError, PrivateAddressError, UrlNotAllowedError } from '@repo/net';

const resolvePublicHost = mock(async (_host: string) => '203.0.113.5');
mock.module('@repo/net', () => ({
  resolvePublicHost,
  HostNotResolvedError,
  PrivateAddressError,
  UrlNotAllowedError,
}));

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
  query: undefined as unknown,
  calls: [] as unknown[][],
  appended: [] as { path: string; raw: string; flags: string[] }[],
  structure: undefined as unknown,
  parts: {} as Record<string, string>,
  big: undefined as string | undefined,
};

class FakeImapFlow {
  usable = true;
  capabilities = imap.capabilities;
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
    return [5, 9, 7];
  }
  async fetchAll(uids: number[]) {
    return uids.map((uid) => ({
      uid,
      flags: new Set(uid === 9 ? ['\\Seen'] : []),
      envelope: { subject: `m${uid}`, from: [address('Ann', 'ann@example.com')] },
    }));
  }
  async fetchOne(uid: string) {
    return {
      uid: Number(uid),
      flags: new Set(['\\Seen']),
      headers: Buffer.from('References: <a@x>\r\n <b@x>\r\n'),
      bodyStructure: imap.structure,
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
      calls: [],
      appended: [],
      structure: undefined,
      parts: {},
      big: undefined,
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

  it('reports a failed DNS lookup as unavailable for both kinds of mailbox', async () => {
    const signal = new AbortController().signal;
    resolvePublicHost.mockImplementation(async () => {
      throw new HostNotResolvedError('url host could not be resolved');
    });
    expect(await verifyEmail(password, signal)).toBe('unavailable');
    expect(await verifyEmail(microsoft, signal)).toBe('unavailable');
    await expect(emailSearch.execute(password, {})).rejects.toThrow(
      'The mail server "imap.example.com" could not be found in DNS.',
    );
  });
});
