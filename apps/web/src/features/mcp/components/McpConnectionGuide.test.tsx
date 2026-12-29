import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { it } from 'node:test';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { APP_NAME } from '@/utils/app';
import McpConnectionGuide from './McpConnectionGuide';
import McpClientSetup from './McpClientSetup';
import McpClientSteps from './McpClientSteps';
import { MCP_CLIENTS, MCP_URL } from '../utils/clients';

const messagesDir = new URL('../../../../messages/', import.meta.url);
const locales = readdirSync(messagesDir);

function markup(locale: string, node: ReactNode) {
  const read = (ns: string) =>
    JSON.parse(readFileSync(new URL(`${locale}/${ns}.json`, messagesDir), 'utf8'));
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={{ mcp: read('mcp'), common: read('common') }}
      timeZone="UTC"
      onError={(error) => {
        throw error;
      }}
    >
      {node}
    </NextIntlClientProvider>,
  );
}

it('names the app in the setup of every client, in every language', () => {
  const appName = renderToStaticMarkup(<>{APP_NAME}</>);
  assert.ok(locales.length > 1);
  for (const locale of locales) {
    for (const method of ['oauth', 'apiKey'] as const) {
      for (const client of MCP_CLIENTS[method]) {
        const html = markup(locale, <McpClientSetup client={client} method={method} />);
        assert.ok(html.includes(appName), `${locale} ${client.id}`);
        assert.doesNotMatch(html, /Itsaplan/, locale);
      }
    }
  }
});

it('has every step in every language', () => {
  for (const locale of locales) {
    for (const client of [...MCP_CLIENTS.oauth, ...MCP_CLIENTS.apiKey]) {
      markup(locale, <McpClientSteps steps={client.steps} />);
    }
  }
});

// The test API is on plain HTTP: the api serves no OAuth there, and an app that connects
// from its maker's servers cannot reach it.
it('offers only what works without HTTPS', () => {
  const guide = markup('en', <McpConnectionGuide />);
  assert.doesNotMatch(guide, />OAuth</);
  assert.match(guide, /API keys/);

  const desktop = MCP_CLIENTS.apiKey.find((client) => client.id === 'claude-desktop')!;
  assert.match(desktop.steps[0]!.code!, /"--allow-http"/);

  const claude = MCP_CLIENTS.oauth.find((client) => client.id === 'claude')!;
  const setup = markup('en', <McpClientSetup client={claude} method="oauth" />);
  assert.match(setup, /public HTTPS address/);
  assert.doesNotMatch(setup, /claude\.ai/);
});

it('fills in the server in the install links', () => {
  const link = (id: string) =>
    new URL(MCP_CLIENTS.oauth.find((client) => client.id === id)!.installLink!('Plan & Co'));

  const claude = link('claude').searchParams;
  assert.equal(claude.get('connectorName'), 'Plan & Co');
  assert.equal(claude.get('connectorUrl'), MCP_URL);

  const grokBuild = link('grok-build').searchParams;
  assert.equal(grokBuild.get('name'), 'itsaplan');
  assert.deepEqual(JSON.parse(atob(grokBuild.get('config')!)), { url: MCP_URL });

  assert.deepEqual(JSON.parse(decodeURIComponent(link('vscode').search.slice(1))), {
    name: 'itsaplan',
    type: 'http',
    url: MCP_URL,
  });
});
