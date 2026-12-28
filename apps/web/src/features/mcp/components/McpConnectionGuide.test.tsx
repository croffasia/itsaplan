import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { it } from 'node:test';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { APP_NAME } from '@/utils/app';
import McpConnectionGuide from './McpConnectionGuide';
import McpClientSteps from './McpClientSteps';
import { MCP_OAUTH_CLIENTS } from '../utils/clients';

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

it('names the app in the OAuth guide in every language', () => {
  const appName = renderToStaticMarkup(<>{APP_NAME}</>);
  assert.ok(locales.length > 1);
  for (const locale of locales) {
    const html = markup(locale, <McpConnectionGuide method="oauth" />);
    assert.ok(html.includes(appName), locale);
    assert.doesNotMatch(html, /Itsaplan/, locale);
  }
});

it('has every OAuth step in every language', () => {
  for (const locale of locales) {
    for (const client of MCP_OAUTH_CLIENTS) {
      markup(locale, <McpClientSteps client={client} />);
    }
  }
});
