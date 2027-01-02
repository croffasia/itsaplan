import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, type ComponentProps, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { toast, type ToastT } from 'sonner';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { Editor } from '@tiptap/core';
import type { PermissionResource } from '@/lib/api/endpoints/roles';
import { JSDOM } from 'jsdom';
import common from '../../../../../messages/en/common.json';
import discussions from '../../../../../messages/en/discussions.json';
import issue from '../../../../../messages/en/issue.json';
import settings from '../../../../../messages/en/settings.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLAnchorElement',
  'HTMLFormElement',
  'DocumentFragment',
  'Node',
  'Element',
  'SVGElement',
  'NodeFilter',
  'Event',
  'CustomEvent',
  'PointerEvent',
  'getComputedStyle',
  'MutationObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

// The candidates the api returns for a comment on the project's issues.
const candidates = [
  { userId: 'u-ana', name: 'Ana', username: 'ana', kind: 'member' },
  { userId: 'u-triage', name: 'Triage', username: 'triage', kind: 'agent' },
];
let requested: string[];
// The bodies of the comments posted, in order.
let sentComments: { body: string; internal: boolean; replyToId?: number }[];
// Answers the upload of a comment's file; replaced by a test that holds the upload open.
let uploadResponse: () => Promise<Response>;
let commentResponse: () => Promise<Response>;
const uploaded = {
  id: 'f-1',
  filename: 'shot.png',
  contentType: 'image/png',
  sizeBytes: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  url: '/attachments/f-1/raw',
};

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  requested = [];
  sentComments = [];
  commentResponse = async () => Response.json(null);
  uploadResponse = async () => Response.json(uploaded, { status: 201 });
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  // ProseMirror measures the caret to scroll it into view; jsdom lays nothing out.
  dom.window.Range.prototype.getClientRects = () => [] as never;
  dom.window.Range.prototype.getBoundingClientRect = () => new dom.window.DOMRect();
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  Object.defineProperties(globalThis, {
    fetch: {
      configurable: true,
      value: async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        requested.push(init?.method === 'POST' ? `POST ${url}` : url);
        if (init?.method === 'POST' && url.endsWith('/comments')) {
          sentComments.push(JSON.parse(init.body as string));
          return commentResponse();
        }
        if (url.includes('/account/git-accounts')) return Response.json([]);
        if (init?.method === 'POST' && url.endsWith('/attachments')) return uploadResponse();
        return Response.json(url.includes('/mention-candidates') ? candidates : null);
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  // Better Auth's stores dispose their browser listeners one second after unmount.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

type ComposerProps = Partial<ComponentProps<(typeof import('./CommentComposer'))['default']>>;

// What the person may create in the project; unset is everything, as for its owner.
async function renderComposer(composer: ReactNode, creates?: PermissionResource[]) {
  const { ProjectAccessCtx } = await import('@/context/shellContext');
  const access = {
    viewer: { role: creates ? 'member' : 'owner' },
    permissions: Object.fromEntries((creates ?? []).map((key) => [key, { create: true }])),
  } as never;
  await act(async () => {
    root.render(
      <AppRouterContext.Provider value={{ push() {}, prefetch() {} } as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider
            locale="en"
            messages={{ common, issue, discussions, settings }}
            timeZone="UTC"
          >
            <ProjectAccessCtx.Provider value={access}>{composer}</ProjectAccessCtx.Provider>
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    );
  });
}

// Renders the box, or nothing for null, which unmounts it as closing the panel does.
async function show(props: ComposerProps | null, creates?: PermissionResource[]) {
  const { default: CommentComposer } = await import('./CommentComposer');
  await renderComposer(
    props && (
      <CommentComposer
        issueId={1}
        projectKey="acme.TEST"
        userId="u-ana"
        authorName="Ana"
        authorImage={null}
        repositoryIssue={null}
        {...props}
      />
    ),
    creates,
  );
}

// tiptap hangs its editor on the element it renders into.
const box = () => document.querySelector<HTMLElement & { editor: Editor }>('.ProseMirror')!.editor;

async function type(text: string) {
  await act(async () => box().chain().focus().insertContent(text).run());
}

// Picks files with the paperclip, as the file dialog would.
async function attach(...files: File[]) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
}

async function click(label: string) {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent === label)!;
  await act(async () => button.click());
}

const boxText = () => box().storage.markdown.getMarkdown() as string;
const buttonNamed = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label);

const visibilityButton = () =>
  document.querySelector<HTMLButtonElement>('button[title="Who sees the comment"]') ?? undefined;

// Picks who sees the comment in its menu.
async function choose(label: string) {
  await act(async () => {
    const press = { key: 'Enter', bubbles: true, cancelable: true };
    visibilityButton()!.dispatchEvent(new dom.window.KeyboardEvent('keydown', press));
  });
  const items = [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')];
  await act(async () => items.find((item) => item.textContent!.startsWith(label))!.click());
}

describe('CommentComposer', () => {
  it('asks the api who a comment on the project reaches, for the @ menu', async () => {
    await show({});

    assert.ok(
      requested.some((url) => url.endsWith('/projects/acme.TEST/mention-candidates?place=comment')),
    );
  });
});

describe('DiscussionComposer', () => {
  type DiscussionProps = ComponentProps<
    (typeof import('@/components/common/discussion/DiscussionComposer'))['default']
  >;

  async function showDiscussion(
    onSend: DiscussionProps['onSend'],
    props: Partial<DiscussionProps> = {},
  ) {
    const { default: DiscussionComposer } =
      await import('@/components/common/discussion/DiscussionComposer');
    await renderComposer(
      <DiscussionComposer
        placeholder="Comment"
        mentionsFor={() => null}
        onSend={onSend}
        {...props}
      />,
    );
  }

  it('keeps the next draft typed while sending and clears it once sent', async () => {
    const sent: string[] = [];
    let finish!: () => void;
    await showDiscussion(({ body }) => {
      sent.push(body);
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    });
    const send = () =>
      document.querySelector<HTMLButtonElement>('button[aria-label="Send"]')!.click();
    await type('First');
    await act(async () => send());
    await act(async () => box().commands.clearContent());
    await type('Next');
    await act(async () => finish());
    assert.equal(boxText(), 'Next');

    await act(async () => send());
    await act(async () => finish());
    assert.deepEqual(sent, ['First', 'Next']);
    assert.equal(boxText(), '');
  });

  it('closes an edit only after the latest text has been saved', async () => {
    let finish!: () => void;
    let closed = 0;
    await showDiscussion(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      { onCloseEdit: () => closed++ },
    );
    await type('First');
    await click('Save');
    await type(' edit');
    await act(async () => finish());
    assert.equal(closed, 0);
    await click('Save');
    await act(async () => finish());
    assert.equal(closed, 1);
  });

  it('sends an answer to an internal message as internal, also once the answer is dropped', async () => {
    const sent: boolean[] = [];
    const onSend = async ({ internal }: { internal: boolean }) => void sent.push(internal);
    const rights = { everyone: true, internal: true };
    const send = () =>
      act(async () =>
        document.querySelector<HTMLButtonElement>('button[aria-label="Send"]')!.click(),
      );
    await showDiscussion(onSend, { rights, onInternal: true });
    assert.equal(visibilityButton(), undefined);
    await type('Answer');
    await showDiscussion(onSend, { rights });
    assert.equal(visibilityButton()?.textContent, 'Internal');
    await send();
    assert.equal(visibilityButton()?.textContent, 'Everyone');
    await type('News');
    await send();
    assert.deepEqual(sent, [true, false]);
  });
});

describe('CommentComposer visibility', () => {
  const both: PermissionResource[] = ['comments', 'internal_comments'];

  it('posts for everyone and offers no choice without access to internal comments', async () => {
    await show({}, ['comments']);
    await type('From a client');
    assert.equal(visibilityButton(), undefined);
    await click('Comment');
    assert.deepEqual(sentComments, [{ body: 'From a client', internal: false }]);
  });

  it('posts an internal comment once chosen, then goes back to everyone', async () => {
    await show({}, both);
    await choose('Internal');
    assert.equal(
      box().view.dom.querySelector('[data-placeholder]')?.getAttribute('data-placeholder'),
      issue.comments.internalPlaceholder,
    );
    await type('For the team');
    await click('Comment');
    assert.deepEqual(sentComments, [{ body: 'For the team', internal: true }]);
    assert.equal(visibilityButton()?.textContent, 'Everyone');
  });

  it('brings a draft back as internal, so it is not posted for everyone', async () => {
    await show({}, both);
    await type('Half a note');
    await choose('Internal');
    await show(null);
    await show({}, both);
    await click('Comment');
    assert.deepEqual(sentComments, [{ body: 'Half a note', internal: true }]);
  });

  it('answers an internal comment only with an internal one', async () => {
    await show({ replyToId: 7, onInternal: true, onClose: () => {} }, both);
    assert.equal(visibilityButton(), undefined);
    await type('Answer');
    await click('Reply');
    assert.deepEqual(sentComments, [{ body: 'Answer', internal: true, replyToId: 7 }]);
  });

  it('writes only internal comments with the right to those alone', async () => {
    await show({}, ['internal_comments']);
    assert.equal(visibilityButton(), undefined);
    await type('Note');
    await click('Comment');
    assert.deepEqual(sentComments, [{ body: 'Note', internal: true }]);
  });

  it('takes files only with the right to add them', async () => {
    await show({}, ['comments']);
    assert.equal(document.querySelector('input[type="file"]'), null);
    await show({}, ['comments', 'attachments']);
    assert.ok(document.querySelector('input[type="file"]'));
  });

  it('refuses a file dropped without the right to add files, so the browser does not open it', async () => {
    await show({}, ['comments']);
    toast.dismiss();
    // jsdom lays nothing out, so ProseMirror cannot map the pointer to a position.
    box().view.posAtCoords = () => ({ pos: 1, inside: -1 });
    const file = new File(['png'], 'shot.png', { type: 'image/png' });
    const dropFile = async (html: string) => {
      const drop = new dom.window.MouseEvent('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(drop, 'dataTransfer', {
        value: {
          files: [file],
          types: html ? ['text/html', 'Files'] : ['Files'],
          getData: (type: string) => (type === 'text/html' ? html : ''),
        },
      });
      await act(async () => {
        document.querySelector('.ProseMirror')!.dispatchEvent(drop);
      });
      return drop.defaultPrevented;
    };
    const toasts = () =>
      toast
        .getToasts()
        .filter((one): one is ToastT => !('dismiss' in one))
        .map((one) => ({ type: one.type, title: one.title }));

    // A file dragged from the OS carries the file and no text, html or uri-list.
    assert.equal(await dropFile(''), true);
    assert.deepEqual(toasts(), [{ type: 'error', title: common.editor.filesNotAllowed }]);
    assert.equal(boxText(), '');
    // An image dragged from a page also carries its html, which is inserted.
    toast.dismiss();
    assert.equal(await dropFile('<img src="https://example.test/photo.png" alt="photo">'), true);
    assert.deepEqual(toasts(), []);
    assert.equal(boxText(), '![photo](https://example.test/photo.png)');
    assert.ok(!requested.includes('POST https://api.test/issues/1/attachments'));
    toast.dismiss();
  });
});

describe('CommentComposer files', () => {
  it('uploads a picked file as an attachment of the issue and embeds it at the caret', async () => {
    await show({});
    await type('What I see: ');
    await attach(new File(['png'], 'shot.png', { type: 'image/png' }));

    assert.ok(requested.includes('POST https://api.test/issues/1/attachments'));
    assert.match(boxText(), /^What I see:\s+!\[shot\.png\]\(\/media\/attachments\/f-1\/raw\)$/);
  });

  it('takes a file picked into an empty box, which the file dialog leaves without focus', async () => {
    await show({});
    await act(async () => box().commands.focus());
    await act(async () => (document.activeElement as HTMLElement).blur());
    await attach(new File(['png'], 'shot.png', { type: 'image/png' }));

    assert.equal(boxText(), '![shot.png](/media/attachments/f-1/raw)');
  });

  it('holds the comment back until its upload has ended', async () => {
    let finish!: () => void;
    uploadResponse = () =>
      new Promise((resolve) => {
        finish = () => resolve(Response.json(uploaded, { status: 201 }));
      });
    await show({});
    await type('Fixed state');
    await attach(new File(['png'], 'shot.png', { type: 'image/png' }));

    assert.equal(buttonNamed('Uploading…')?.disabled, true);
    await act(async () => finish());
    assert.equal(buttonNamed('Comment')?.disabled, false);
  });

  it('embeds a pending upload after the comment was shortened', async () => {
    let finish!: () => void;
    uploadResponse = () =>
      new Promise((resolve) => {
        finish = () => resolve(Response.json(uploaded, { status: 201 }));
      });
    await show({});
    await type('A long description before the attachment');
    await attach(new File(['png'], 'shot.png', { type: 'image/png' }));

    await act(async () => box().commands.clearContent());
    await type('Short: ');
    await act(async () => finish());

    assert.match(boxText(), /^Short:\s+!\[shot\.png\]\(\/media\/attachments\/f-1\/raw\)$/);
  });

  it('leaves the caret after an embedded image, so the text typed next keeps it', async () => {
    await show({});
    await attach(new File(['png'], 'shot.png', { type: 'image/png' }));
    await type('Fixed');

    assert.equal(boxText(), '![shot.png](/media/attachments/f-1/raw)\n\nFixed');
  });

  it('shows no text formatting over a selected image', async () => {
    await show({});
    await attach(new File(['png'], 'shot.png', { type: 'image/png' }));
    await type('Fixed');
    await act(async () => box().chain().focus().setNodeSelection(0).run());
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(document.querySelector('[data-selection-menu]'), null);

    await act(async () => box().chain().focus().setTextSelection({ from: 2, to: 5 }).run());
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.ok(document.querySelector('[data-selection-menu]'));
  });
});

describe('CommentComposer focus', () => {
  it('stays open until the click that took its focus lands, so the feed under it holds still', async () => {
    await show({});
    // Tiptap moves the focus on the next animation frame.
    await act(async () => {
      box().commands.focus();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    const outside = document.body.appendChild(document.createElement('button'));
    const footerShown = () => !buttonNamed('Comment')!.closest('.hidden');

    await act(async () => outside.focus());
    assert.equal(footerShown(), true);
    await act(async () => outside.click());
    assert.equal(footerShown(), false);
  });
});

describe('CommentComposer keys', () => {
  it('closes a reply on Escape, which ProseMirror marks as handled', async () => {
    let closed = 0;
    await show({ replyToId: 7, onClose: () => closed++ });
    await type('half a reply');
    await act(async () => {
      const escape = { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true };
      box().view.dom.dispatchEvent(new dom.window.KeyboardEvent('keydown', escape));
    });

    assert.equal(closed, 1);
  });
});

describe('CommentComposer drafts', () => {
  it('brings back unsent text after the box is closed, until the reply is cancelled', async () => {
    const reply = { replyToId: 7, onClose: () => {} };
    await show(reply);
    await type('half a reply');
    await show(null);
    await show(reply);
    assert.equal(boxText(), 'half a reply');

    await click('Cancel');
    await show(null);
    await show(reply);
    assert.equal(boxText(), '');
  });

  it('keeps a draft per issue when the same box switches issues', async () => {
    await show({ issueId: 1 });
    await type('about issue one');
    await show({ issueId: 2 });
    assert.equal(boxText(), '');
    await show({ issueId: 1 });
    assert.equal(boxText(), 'about issue one');
  });

  for (const reopen of [false, true]) {
    const when = reopen ? 'after reopening the issue' : 'in the open editor';
    it(`retains a newer draft ${when} when an earlier post completes`, async () => {
      let finish!: () => void;
      commentResponse = () =>
        new Promise((resolve) => {
          finish = () => resolve(Response.json(null));
        });
      await show({});
      await type('First');
      await click('Comment');
      if (reopen) {
        await show(null);
        await show({});
      }
      await act(async () => box().commands.clearContent());
      await type('Next');
      await act(async () => finish());
      assert.equal(boxText(), 'Next');
      await show(null);
      await show({});
      assert.equal(boxText(), 'Next');
    });
  }

  it('preserves a draft another tab wrote while this tab was posting', async () => {
    let finish!: () => void;
    commentResponse = () =>
      new Promise((resolve) => {
        finish = () => resolve(Response.json(null));
      });
    await show({});
    await type('First');
    await click('Comment');
    const { writeCommentDraft } = await import('@/utils/commentDrafts');
    writeCommentDraft('u-ana', 1, 'new', { body: 'Other tab', internal: false });
    await act(async () => finish());
    assert.equal(boxText(), '');

    await show(null);
    await show({});
    assert.equal(boxText(), 'Other tab');
  });

  it('drops the draft once the comment is posted', async () => {
    await show({});
    await type('posted text');
    await click('Comment');
    assert.ok(
      requested.some((url) => url.startsWith('POST ') && url.endsWith('/issues/1/comments')),
    );
    await show(null);
    await show({});
    assert.equal(boxText(), '');
  });

  it('ignores a draft older than 30 days', async () => {
    localStorage.setItem(
      'itsaplan:comment-draft:u-ana:1:new',
      JSON.stringify({ body: 'old text', savedAt: Date.now() - 31 * 24 * 60 * 60 * 1000 }),
    );
    await show({});
    assert.equal(boxText(), '');
  });
});

describe('CommentComposer on an issue synced with a repository', () => {
  const repositoryIssue = {
    provider: 'github',
    repository: 'acme/site',
    number: 7,
    url: null,
    state: 'open',
    baseUrl: 'https://github.com',
    pushComments: true,
  } as const;
  const posted = () =>
    requested.some((url) => url.startsWith('POST ') && url.endsWith('/issues/1/comments'));

  it('says first that the comment stays here when its author has no account on the host', async () => {
    await show({ repositoryIssue });
    await type('stays here');
    await click('Comment');

    assert.ok(document.body.textContent!.includes("This comment won't reach GitHub"));
    assert.equal(posted(), false);
    await click('Post here only');
    assert.equal(posted(), true);
  });

  it('keeps the connect dialog open when the notice is turned off on the way', async () => {
    const { qk } = await import('@/services/queryKeys');
    const { PREFERENCE_DEFAULTS } = await import('@/services/preferences.service');
    client.setQueryData(qk.accountPreferences, PREFERENCE_DEFAULTS);
    const fetchRest = globalThis.fetch;
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      value: (input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === 'PATCH'
          ? Response.json({ ...PREFERENCE_DEFAULTS, unsentCommentNoticeHidden: true })
          : fetchRest(input, init),
    });
    await show({ repositoryIssue });
    await type('goes out');
    await click('Comment');
    await act(async () => document.getElementById('unsent-comment-hide')!.click());
    await click('Connect GitHub');

    assert.ok(document.body.textContent!.includes('Connect a repository account'));
  });

  it('posts at once when the repository does not take comments', async () => {
    await show({ repositoryIssue: { ...repositoryIssue, pushComments: false } });
    await type('plain');
    await click('Comment');

    assert.equal(posted(), true);
  });
});
