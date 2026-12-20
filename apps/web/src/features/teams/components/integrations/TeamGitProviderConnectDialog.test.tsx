import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { toast } from 'sonner';
import settings from '../../../../../messages/en/settings.json';

// The team Connect dialog offers a GitHub App next to the access token when the host is
// GitHub. The App fields are the App id, the installation id and the App's private key,
// chosen from its .pem file or pasted. They go to the team's github-app route and the
// dialog closes when the connection exists.

const git = settings.git;
const KEY_BODY = 'MIIEowIBAAKCAQEAsecretkeybody';
const PRIVATE_KEY = `-----BEGIN RSA PRIVATE KEY-----\n${KEY_BODY}\n-----END RSA PRIVATE KEY-----\n`;
const MAX_KEY_BYTES = 8192;
const connected = (provider: string) => git.nativeConnected.replace('{provider}', provider);

let dom: JSDOM;
let root: Root;
let queryClient: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;
let originalSuccess: typeof toast.success;
let calls: { method: string; path: string; body: unknown }[];
let openChanges: boolean[];
let successes: string[];

const wait = (ms = 20) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

async function render(open = true) {
  const { default: TeamGitProviderConnectDialog } = await import('./TeamGitProviderConnectDialog');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ settings }} timeZone="UTC">
        <QueryClientProvider client={queryClient}>
          <TeamGitProviderConnectDialog
            teamId={7}
            open={open}
            onOpenChange={(next) => openChanges.push(next)}
          />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
  await wait();
}

function field(label: string) {
  const element = [...document.querySelectorAll('label')].find(
    (candidate) => candidate.textContent === label,
  );
  assert.ok(element, `Missing label: ${label}`);
  return document.getElementById(element.htmlFor) as
    HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement;
}

async function type(label: string, value: string) {
  const target = field(label);
  const prototype =
    target.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement : dom.window.HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype.prototype, 'value')!.set!.call(target, value);
    target.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

const loaded = (name = 'key.pem') => git.nativePrivateKeyLoaded.replace('{name}', name);
const pem = (content = PRIVATE_KEY, name = 'key.pem') => new File([content], name);

function slowPem(name = 'key.pem') {
  let resolveText!: (text: string) => void;
  const file = pem('', name);
  Object.defineProperty(file, 'text', {
    value: () => new Promise<string>((resolve) => (resolveText = resolve)),
  });
  return {
    file,
    finish: (text: string) =>
      act(async () => {
        resolveText(text);
        await new Promise<void>((resolve) => setTimeout(resolve, 20));
      }),
  };
}

async function pickFile(file: File) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  assert.ok(input, 'Missing file input');
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
  });
}

const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (element) => element.textContent === name || element.getAttribute('aria-label') === name,
  ) ?? null;

async function click(label: string) {
  const target = button(label);
  assert.ok(target, `Missing button: ${label}`);
  await act(async () => target.click());
}

const submitButton = () =>
  [...document.querySelectorAll('button')].find(
    (element) => element.type === 'submit',
  ) as HTMLButtonElement;

async function submit() {
  await act(async () => {
    submitButton().click();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
  });
}

async function fillAppIds(appId = '123456', installationId = '98765') {
  await type(git.nativeAppId, appId);
  await type(git.nativeInstallationId, installationId);
}

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test/teams/7/settings',
    pretendToBeVisual: true,
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
    HTMLFormElement: dom.window.HTMLFormElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    NodeFilter: dom.window.NodeFilter,
    CustomEvent: dom.window.CustomEvent,
    MutationObserver: dom.window.MutationObserver,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  originalFetch = globalThis.fetch;
  originalSuccess = toast.success;
  calls = [];
  openChanges = [];
  successes = [];
  toast.success = ((message: Parameters<typeof toast.success>[0]) => {
    successes.push(String(message));
    return '';
  }) as typeof toast.success;
  globalThis.fetch = (async (input, init) => {
    calls.push({
      method: init?.method ?? 'GET',
      path: new URL(String(input)).pathname,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    return Response.json({ id: 1 }, { status: 201 });
  }) as typeof fetch;
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
});

afterEach(async () => {
  await act(() => root.unmount());
  await wait(5);
  queryClient.clear();
  globalThis.fetch = originalFetch;
  toast.success = originalSuccess;
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe('TeamGitProviderConnectDialog', () => {
  it('replaces the token field with the GitHub App fields and hint when GitHub App is chosen', async () => {
    await render();
    assert.ok(field(git.nativeAccessToken));
    assert.ok(button(git.nativeAccessToken));
    assert.ok(button(git.nativeGithubApp));

    await click(git.nativeGithubApp);

    assert.equal(document.getElementById('git-provider-token'), null);
    assert.ok(document.body.textContent?.includes(git.nativeGithubAppHint));
    assert.equal(field(git.accountAddress).value, 'https://github.com');
    assert.ok(field(git.nativeAppId));
    assert.ok(field(git.nativeInstallationId));
    assert.equal(field(git.nativePrivateKey).tagName, 'BUTTON');
    assert.equal(field(git.nativePrivateKey).textContent, git.nativePrivateKeyChooseFile);
    assert.equal(document.querySelector('input[type="file"]')?.getAttribute('accept'), '.pem');
    assert.equal(document.querySelector('textarea'), null);
    assert.ok(document.body.textContent?.includes(git.nativePrivateKeyFileHint));
    assert.equal(button(git.nativeGithubApp)?.getAttribute('aria-pressed'), 'true');
  });

  it("connects through the team's github-app route with the chosen file's content and closes", async () => {
    await render();
    await click(git.nativeGithubApp);
    await type(git.nativeAppId, ' 123456 ');
    await type(git.nativeInstallationId, ' 98765 ');
    await pickFile(pem());

    await submit();

    assert.deepEqual(calls, [
      {
        method: 'POST',
        path: '/teams/7/settings/git/connections/github-app',
        body: {
          baseUrl: 'https://github.com',
          appId: '123456',
          installationId: '98765',
          privateKey: PRIVATE_KEY,
        },
      },
    ]);
    assert.deepEqual(successes, [connected(git.nativeGithubApp)]);
    assert.deepEqual(openChanges, [false]);
  });

  it('shows no auth-method choice for hosts other than GitHub and keeps the token flow', async () => {
    await render();
    for (const host of ['GitLab', 'Bitbucket', 'Gitea', 'Forgejo']) {
      await click(host);
      assert.equal(button(git.nativeGithubApp), null);
      assert.equal(button(git.nativeAccessToken), null);
      assert.ok(field(git.nativeAccessToken));
    }

    await click('GitLab');
    await type(git.nativeAccessToken, 'secret-token');
    await submit();

    assert.deepEqual(calls, [
      {
        method: 'POST',
        path: '/teams/7/settings/git/connections',
        body: { provider: 'gitlab', baseUrl: 'https://gitlab.com', token: 'secret-token' },
      },
    ]);
    assert.deepEqual(successes, [connected('GitLab')]);
    assert.deepEqual(openChanges, [false]);
  });

  it('starts at host GitHub with Access token and empty fields when opened again', async () => {
    await render();
    await click('GitLab');
    await type(git.nativeAccessToken, 'old-token');

    await render(false);
    await render(true);

    assert.equal(button('GitHub')?.getAttribute('aria-pressed'), 'true');
    assert.equal(button(git.nativeAccessToken)?.getAttribute('aria-pressed'), 'true');
    assert.equal(button(git.nativeGithubApp)?.getAttribute('aria-pressed'), 'false');
    assert.equal((field(git.nativeAccessToken) as HTMLInputElement).value, '');
    assert.equal((field(git.accountAddress) as HTMLInputElement).value, 'https://github.com');
    assert.equal(submitButton().disabled, true);
  });

  it('keeps Connect disabled until the App ID, installation ID and key are filled in', async () => {
    await render();
    await click(git.nativeGithubApp);
    assert.equal(submitButton().disabled, true);

    await type(git.nativeAppId, '123456');
    await type(git.nativeInstallationId, '   ');
    await pickFile(pem());
    assert.equal(submitButton().disabled, true);

    await type(git.nativeInstallationId, '98765');
    assert.equal(submitButton().disabled, false);

    await type(git.nativeAppId, '  ');
    assert.equal(submitButton().disabled, true);
    await type(git.nativeAppId, '123456');

    await pickFile(pem('  '));
    assert.equal(submitButton().disabled, true);
  });

  it('shows the name of the chosen file and never its content', async () => {
    await render();
    await click(git.nativeGithubApp);
    await pickFile(pem(PRIVATE_KEY, 'my-app.private-key.pem'));

    assert.ok(
      document.body.textContent?.includes(
        git.nativePrivateKeyLoaded.replace('{name}', 'my-app.private-key.pem'),
      ),
    );
    assert.equal(document.querySelector('textarea'), null);
    assert.ok(!document.body.textContent?.includes(KEY_BODY));
    assert.ok(!document.body.innerHTML.includes(KEY_BODY));
  });

  it('refuses a file too large to be a key without keeping the key of an earlier file', async () => {
    await render();
    await click(git.nativeGithubApp);
    await fillAppIds();
    await pickFile(pem());
    assert.equal(submitButton().disabled, false);
    const big = pem('a'.repeat(MAX_KEY_BYTES + 1), 'big.pem');
    let reads = 0;
    Object.defineProperty(big, 'text', {
      value: () => {
        reads += 1;
        return Promise.resolve('');
      },
    });

    await pickFile(big);

    assert.equal(reads, 0);
    assert.equal(
      document.querySelector('[role="alert"]')?.textContent,
      git.nativePrivateKeyTooLarge,
    );
    assert.ok(!document.body.textContent?.includes(loaded()));
    assert.equal(submitButton().disabled, true);
  });

  it('accepts a file of exactly the largest size and clears an earlier error', async () => {
    await render();
    await click(git.nativeGithubApp);
    await fillAppIds();
    await pickFile(pem('a'.repeat(MAX_KEY_BYTES + 1), 'big.pem'));
    assert.ok(document.querySelector('[role="alert"]'));

    await pickFile(pem('a'.repeat(MAX_KEY_BYTES)));

    assert.equal(document.querySelector('[role="alert"]'), null);
    assert.equal(submitButton().disabled, false);
  });

  it('says so when the file cannot be read', async () => {
    await render();
    await click(git.nativeGithubApp);
    const unreadable = pem();
    Object.defineProperty(unreadable, 'text', {
      value: () => Promise.reject(new Error('denied')),
    });

    await pickFile(unreadable);

    assert.equal(
      document.querySelector('[role="alert"]')?.textContent,
      git.nativePrivateKeyUnreadable,
    );
    assert.equal(submitButton().disabled, true);
  });

  it('offers a text area to paste the key and sends what was pasted', async () => {
    await render();
    await click(git.nativeGithubApp);
    await fillAppIds();

    await click(git.nativePrivateKeyPasteInstead);

    assert.equal(document.querySelector('input[type="file"]'), null);
    assert.equal(field(git.nativePrivateKey).tagName, 'TEXTAREA');
    assert.equal(field(git.nativePrivateKey).getAttribute('dir'), 'ltr');
    assert.ok(document.body.textContent?.includes(git.nativePrivateKeyPasteHint));
    assert.equal(submitButton().disabled, true);

    await type(git.nativePrivateKey, PRIVATE_KEY);
    assert.equal(submitButton().disabled, false);
    await type(git.nativePrivateKey, '  ');
    assert.equal(submitButton().disabled, true);
    await type(git.nativePrivateKey, PRIVATE_KEY);
    await submit();

    assert.equal((calls[0].body as { privateKey: string }).privateKey, PRIVATE_KEY);
  });

  it('clears the key when it switches between choosing a file and pasting', async () => {
    await render();
    await click(git.nativeGithubApp);
    await fillAppIds();
    await pickFile(pem());
    assert.equal(submitButton().disabled, false);

    await click(git.nativePrivateKeyPasteInstead);
    assert.equal((field(git.nativePrivateKey) as HTMLTextAreaElement).value, '');
    assert.equal(submitButton().disabled, true);

    await type(git.nativePrivateKey, PRIVATE_KEY);
    assert.equal(submitButton().disabled, false);

    await click(git.nativePrivateKeyFileInstead);
    assert.equal(field(git.nativePrivateKey).tagName, 'BUTTON');
    assert.ok(!document.body.textContent?.includes(loaded()));
    assert.equal(submitButton().disabled, true);
  });

  it('drops a file that finishes reading after switching to paste', async () => {
    await render();
    await click(git.nativeGithubApp);
    const slow = slowPem();
    await pickFile(slow.file);
    await click(git.nativePrivateKeyPasteInstead);

    await slow.finish(PRIVATE_KEY);

    assert.equal((field(git.nativePrivateKey) as HTMLTextAreaElement).value, '');
  });

  it('keeps the later file when an earlier one finishes reading last', async () => {
    await render();
    await click(git.nativeGithubApp);
    await fillAppIds();
    const slow = slowPem('slow.pem');
    await pickFile(slow.file);
    await pickFile(pem(PRIVATE_KEY, 'later.pem'));

    await slow.finish('stale key');

    assert.ok(document.body.textContent?.includes(loaded('later.pem')));
    await submit();
    assert.equal((calls[0].body as { privateKey: string }).privateKey, PRIVATE_KEY);
  });

  it('clears the App fields when the host changes and never submits the earlier key', async () => {
    await render();
    await click(git.nativeGithubApp);
    await fillAppIds();
    await pickFile(pem(PRIVATE_KEY, 'old.pem'));
    assert.equal(submitButton().disabled, false);

    await click('GitLab');
    await click('GitHub');
    await click(git.nativeGithubApp);

    assert.equal(submitButton().disabled, true);
    assert.equal((field(git.nativeAppId) as HTMLInputElement).value, '');
    assert.equal((field(git.nativeInstallationId) as HTMLInputElement).value, '');
    assert.equal(field(git.nativePrivateKey).tagName, 'BUTTON');
    assert.ok(!document.body.textContent?.includes(loaded('old.pem')));

    const newKey = '-----BEGIN RSA PRIVATE KEY-----\nfresh\n-----END RSA PRIVATE KEY-----\n';
    await fillAppIds();
    await pickFile(pem(newKey, 'new.pem'));
    await submit();

    assert.deepEqual(calls, [
      {
        method: 'POST',
        path: '/teams/7/settings/git/connections/github-app',
        body: {
          baseUrl: 'https://github.com',
          appId: '123456',
          installationId: '98765',
          privateKey: newKey,
        },
      },
    ]);
  });

  it('clears the App fields when the auth method changes and never submits the earlier key', async () => {
    await render();
    await click(git.nativeGithubApp);
    await fillAppIds();
    await pickFile(pem(PRIVATE_KEY, 'old.pem'));
    assert.equal(submitButton().disabled, false);

    await click(git.nativeAccessToken);
    await click(git.nativeGithubApp);

    assert.equal(submitButton().disabled, true);
    assert.equal((field(git.nativeAppId) as HTMLInputElement).value, '');
    assert.equal((field(git.nativeInstallationId) as HTMLInputElement).value, '');
    assert.ok(!document.body.textContent?.includes(loaded('old.pem')));

    const newKey = '-----BEGIN RSA PRIVATE KEY-----\nfresh\n-----END RSA PRIVATE KEY-----\n';
    await fillAppIds();
    await pickFile(pem(newKey, 'new.pem'));
    await submit();

    assert.deepEqual(calls, [
      {
        method: 'POST',
        path: '/teams/7/settings/git/connections/github-app',
        body: {
          baseUrl: 'https://github.com',
          appId: '123456',
          installationId: '98765',
          privateKey: newKey,
        },
      },
    ]);
  });

  it('starts again with empty token and App fields after the dialog closes and reopens', async () => {
    await render();
    await type(git.nativeAccessToken, 'secret-token');
    await click(git.nativeGithubApp);
    await fillAppIds();
    await pickFile(pem());
    assert.equal(submitButton().disabled, false);

    await render(false);
    await render(true);

    assert.equal((field(git.nativeAccessToken) as HTMLInputElement).value, '');
    await click(git.nativeGithubApp);
    assert.equal((field(git.nativeAppId) as HTMLInputElement).value, '');
    assert.equal((field(git.nativeInstallationId) as HTMLInputElement).value, '');
    assert.equal(field(git.nativePrivateKey).tagName, 'BUTTON');
    assert.equal(submitButton().disabled, true);
  });

  it('drops a file read that finishes after the dialog closes and opens again', async () => {
    await render();
    await click(git.nativeGithubApp);
    await fillAppIds();
    const slow = slowPem('slow.pem');
    await pickFile(slow.file);

    await render(false);
    await render(true);
    await click(git.nativeGithubApp);
    await slow.finish(PRIVATE_KEY);

    assert.equal((field(git.nativeAppId) as HTMLInputElement).value, '');
    assert.equal((field(git.nativeInstallationId) as HTMLInputElement).value, '');
    assert.equal(field(git.nativePrivateKey).tagName, 'BUTTON');
    assert.equal(submitButton().disabled, true);
    await fillAppIds();
    assert.equal(submitButton().disabled, true);
  });

  it('keeps the IDs typed while a file is still being read', async () => {
    await render();
    await click(git.nativeGithubApp);
    const slow = slowPem('slow.pem');
    await pickFile(slow.file);
    await fillAppIds();

    await slow.finish(PRIVATE_KEY);

    assert.equal((field(git.nativeAppId) as HTMLInputElement).value, '123456');
    assert.equal((field(git.nativeInstallationId) as HTMLInputElement).value, '98765');
    assert.equal(submitButton().disabled, false);
  });

  it('keeps Connect disabled while the App submit is pending', async () => {
    await render();
    await click(git.nativeGithubApp);
    await fillAppIds();
    await pickFile(pem());
    let resolveFetch: ((response: Response) => void) | undefined;
    globalThis.fetch = ((input, init) => {
      calls.push({
        method: init?.method ?? 'GET',
        path: new URL(String(input)).pathname,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    }) as typeof fetch;

    await act(async () => {
      submitButton().click();
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    });

    assert.equal(submitButton().disabled, true);
    assert.equal(submitButton().textContent, git.nativeConnecting);
    assert.equal(calls.length, 1);
    assert.ok(resolveFetch);
    const resolve = resolveFetch;

    await act(async () => {
      resolve(Response.json({ id: 1 }, { status: 201 }));
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    });
    assert.deepEqual(openChanges, [false]);
  });

  it('starts again from the file chooser, without a key, when it is opened again', async () => {
    await render();
    await click(git.nativeGithubApp);
    await fillAppIds();
    await pickFile(pem());
    await click(git.nativePrivateKeyPasteInstead);
    await type(git.nativePrivateKey, PRIVATE_KEY);

    await render(false);
    await render(true);

    await click(git.nativeGithubApp);
    assert.equal(field(git.nativePrivateKey).tagName, 'BUTTON');
    assert.ok(!document.body.textContent?.includes(loaded()));
    assert.equal((field(git.nativeAppId) as HTMLInputElement).value, '');
    assert.equal((field(git.nativeInstallationId) as HTMLInputElement).value, '');
    assert.equal(submitButton().disabled, true);
  });
});
