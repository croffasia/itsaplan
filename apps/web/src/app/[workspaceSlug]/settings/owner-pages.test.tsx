import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { qk } from '@/services/queryKeys';
import type { WorkspaceRole } from '@/lib/api/endpoints/workspaces';
import common from '../../../../messages/en/common.json';
import teams from '../../../../messages/en/teams.json';
import DiscordPage from './discord/page';
import EmailPage from './email/page';
import SlackPage from './slack/page';
import TelegramPage from './telegram/page';

// The api refuses these settings to everyone but the workspace owner.
const pages: [string, ComponentType][] = [
  ['email', EmailPage],
  ['telegram', TelegramPage],
  ['slack', SlackPage],
  ['discord', DiscordPage],
];

function render(Page: ComponentType, role: WorkspaceRole) {
  const client = new QueryClient();
  client.setQueryData(qk.workspaces, [{ id: 1, slug: 'studio', role, locked: false }]);
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={{} as never}>
      <PathParamsContext.Provider value={{ workspaceSlug: 'studio' }}>
        <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
          <QueryClientProvider client={client}>
            <Page />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </PathParamsContext.Provider>
    </AppRouterContext.Provider>,
  );
}

describe('the owner-only workspace settings pages', () => {
  for (const [name, Page] of pages) {
    it(`tells an admin who opens the ${name} page that only the owner does`, () => {
      const html = render(Page, 'admin');
      assert.ok(html.includes(teams.workspace.ownerOnly.title));
      assert.ok(!html.includes('animate-pulse'));
    });

    it(`loads the ${name} settings for the owner`, () => {
      const html = render(Page, 'owner');
      assert.ok(!html.includes(teams.workspace.ownerOnly.title));
      // With no settings in the cache, the mounted section shows its skeleton.
      assert.ok(html.includes('animate-pulse'));
    });
  }
});
