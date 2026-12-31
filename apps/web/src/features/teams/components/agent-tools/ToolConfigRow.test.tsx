import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import type { ConfiguredTool } from '@/lib/api/endpoints/agentTools';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';
import { ToolConfigRow } from './ToolConfigRow';

const changedTool: ConfiguredTool = {
  id: 9,
  teamId: 1,
  toolKey: 'mcp_server:lookup_order',
  credentialId: 4,
  integrationKey: 'mcp_server',
  credentialLabel: 'Orders',
  label: 'lookup_order',
  description: 'Look up an order',
  source: null,
  supported: false,
  definitionChanged: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

function renderRow(onApprove?: () => void) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
      <table>
        <tbody>
          <ToolConfigRow
            tool={changedTool}
            meta={undefined}
            integration={{ label: 'Custom MCP server', kind: 'tool' }}
            locked={false}
            canDelete={false}
            onApprove={onApprove}
            onDelete={() => {}}
          />
        </tbody>
      </table>
    </NextIntlClientProvider>,
  );
}

it('shows definition changed state with Approve button when caller may approve', () => {
  const html = renderRow(() => {});
  assert.match(html, /Definition changed — needs approval/);
  assert.match(html, /Approve/);
});

it('shows definition changed state without Approve button for read-only users', () => {
  const html = renderRow(undefined);
  assert.match(html, /Definition changed — needs approval/);
  assert.doesNotMatch(html, />Approve</);
});
