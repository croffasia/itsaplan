import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import type { PermissionCatalog } from '@/lib/api/endpoints/roles';
import { matrixFromCatalog } from '@/utils/permissions';
import messages from '../../../../messages/en/permissions.json';
import AccessLevelList from './AccessLevelList';

const actions = ['read', 'create', 'edit', 'delete'];
const catalog = {
  resources: [
    { key: 'work_items', actions },
    { key: 'initiatives', actions },
    { key: 'global_initiatives', actions: ['create', 'edit', 'delete'] },
    { key: 'dashboards', actions },
    { key: 'documents', actions },
  ],
  actions,
} as PermissionCatalog;

// The text of the list, one entry per element.
function listText(source: unknown): string[] {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ permissions: messages }} timeZone="UTC">
      <AccessLevelList catalog={catalog} permissions={matrixFromCatalog(catalog, source)} />
    </NextIntlClientProvider>,
  );
  return html.split(/<[^>]*>/).filter(Boolean);
}

describe('AccessLevelList', () => {
  it('names the level of each group, and Custom where its resources differ', () => {
    const all = { read: true, create: true, edit: true, delete: true };
    assert.deepEqual(listText({ work_items: all, dashboards: { read: true } }), [
      'Work items',
      'Custom',
      'Dashboards',
      'View',
      'Docs',
      'No access',
    ]);
  });

  it('opens a group with a resource out of granting order and lists what it grants', () => {
    const text = listText({
      work_items: { read: true, edit: true },
      initiatives: { read: true },
    });
    assert.deepEqual(text.slice(0, 8), [
      'Work items',
      'Custom',
      'Work items',
      'View, Edit',
      'Initiatives',
      'View',
      'Global initiatives',
      'View',
    ]);
  });
});
