import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import invite from '../../../../messages/en/invite.json';
import ReceivedInvitesList from './ReceivedInvitesList';

const base = {
  workspaceId: 1,
  workspaceName: 'Acme',
  workspaceColor: null,
  workspaceImage: null,
  teamImage: null,
  projectKey: null,
  teamRole: 'member' as const,
  role: 'member' as const,
  roleName: null,
  invitedByName: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  expiresAt: null,
};

it('distinguishes invitations for different projects of the same team', () => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ invite }} timeZone="UTC">
      <ReceivedInvitesList
        items={[
          { ...base, token: 'marketing-token', teamName: 'Acme', projectName: 'Marketing' },
          { ...base, token: 'platform-token', teamName: 'Acme', projectName: 'Platform' },
        ]}
      />
    </NextIntlClientProvider>,
  );
  const dom = new JSDOM(html);
  try {
    const links = [...dom.window.document.querySelectorAll('a')];
    assert.deepEqual(
      links.map((link) => link.getAttribute('aria-label')),
      ['Review invitation: Acme / Marketing', 'Review invitation: Acme / Platform'],
    );
    assert.deepEqual(
      links.map((link) => link.getAttribute('href')),
      ['/invite/marketing-token', '/invite/platform-token'],
    );
  } finally {
    dom.window.close();
  }
});

it('lays out the team and project names by their own script', () => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ invite }} timeZone="UTC">
      <ReceivedInvitesList
        items={[{ ...base, token: 'sales-token', teamName: 'فريق المبيعات', projectName: 'عملاء' }]}
      />
    </NextIntlClientProvider>,
  );
  const dom = new JSDOM(html);
  try {
    const names = [...dom.window.document.querySelectorAll('li p')];
    assert.deepEqual(
      names.map((name) => [name.textContent, name.getAttribute('dir')]),
      [
        ['فريق المبيعات', 'auto'],
        ['عملاء', 'auto'],
      ],
    );
  } finally {
    dom.window.close();
  }
});
