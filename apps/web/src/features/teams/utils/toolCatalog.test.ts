import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IntegrationMeta } from '@/lib/api/endpoints/integrations';
import {
  credentialKeyOf,
  integrationLabelOf,
  matchingTools,
  toolEntries,
  toolIntegrations,
  toolRail,
  toolSections,
} from './toolCatalog';

const tool = (key: string, label: string, group?: string) => ({
  key,
  label,
  description: `${label} description`,
  group,
});

const catalog: IntegrationMeta[] = [
  { key: 'openai', label: 'OpenAI', kind: 'llm', credentialSchema: [], tools: [] },
  { key: 'http', label: 'HTTP', kind: 'tool', credentialSchema: [], tools: [] },
  {
    key: 'github',
    label: 'GitHub',
    kind: 'tool',
    credentialSchema: [{ key: 'token', label: 'Token', type: 'secret', required: true }],
    tools: [
      tool('gh_list', 'GitHub List Issues', 'Issues'),
      tool('gh_talk', 'GitHub List Discussions', 'Discussions'),
      tool('gh_ping', 'Ping'),
      tool('gh_new', 'GitHub Create Issue', 'Issues'),
    ],
  },
];

describe('toolIntegrations', () => {
  it('keeps the tool integrations that offer a tool', () => {
    const [github, ...rest] = toolIntegrations(catalog);
    assert.equal(rest.length, 0);
    assert.equal(github.takesCredential, true);
    assert.equal(github.needsCredential, true);
    assert.equal(github.locked, false);
    assert.deepEqual(
      github.tools.map((o) => o.name),
      ['List Issues', 'List Discussions', 'Ping', 'Create Issue'],
    );
  });

  it('marks an integration of another edition locked', () => {
    const [locked] = toolIntegrations([{ ...catalog[2], locked: true }]);
    assert.equal(locked.locked, true);
  });
});

describe('matchingTools', () => {
  const [github] = toolIntegrations(catalog);

  it('filters by tool text', () => {
    assert.deepEqual(
      matchingTools(github, ' discuss ').map((o) => o.toolKey),
      ['gh_talk'],
    );
  });

  it('keeps every tool when the integration name matches', () => {
    assert.equal(matchingTools(github, 'github').length, 4);
    assert.equal(matchingTools(github, '').length, 4);
  });
});

describe('toolSections', () => {
  it('groups in catalog order with the ungrouped tools first', () => {
    const [github] = toolIntegrations(catalog);
    assert.deepEqual(
      toolSections(github.tools).map((s) => [s.group, s.tools.map((o) => o.toolKey)]),
      [
        [null, ['gh_ping']],
        ['Issues', ['gh_list', 'gh_new']],
        ['Discussions', ['gh_talk']],
      ],
    );
  });
});

describe('toolEntries', () => {
  const social: IntegrationMeta = {
    key: 'social',
    label: 'Social',
    kind: 'tool',
    credentialSchema: [{ key: 'apiKey', label: 'API key', type: 'secret', required: true }],
    tools: [
      tool('s_tt_profile', 'TikTok Profile', 'TikTok'),
      tool('s_ig_post', 'Instagram Post', 'Instagram'),
      tool('s_tt_video', 'TikTok Video', 'TikTok'),
      tool('s_balance', 'Credit Balance'),
      tool('s_old', 'Old Thing', 'Unlisted'),
    ],
    groups: [
      { name: 'TikTok', description: 'TikTok things.', icon: { path: 'M0 0' } },
      { name: 'Instagram' },
      { name: 'Empty' },
    ],
  };

  it('gives an entry per group listed apart by name, all on the integration credential', () => {
    const entries = toolEntries([social]);
    assert.deepEqual(
      entries.map((e) => [e.key, e.label, e.tools.map((o) => o.toolKey)]),
      [
        ['social', 'Social', ['s_balance', 's_old']],
        ['social/Instagram', 'Instagram', ['s_ig_post']],
        ['social/TikTok', 'TikTok', ['s_tt_profile', 's_tt_video']],
      ],
    );
    for (const entry of entries) {
      assert.equal(credentialKeyOf(entry), 'social');
      assert.equal(integrationLabelOf(entry), 'Social');
    }
    const [, , tiktok] = entries;
    assert.equal(tiktok.description, 'TikTok things.');
    assert.deepEqual(tiktok.icon, { path: 'M0 0' });
    assert.deepEqual(
      tiktok.tools.map((o) => [o.name, o.group]),
      [
        ['Profile', null],
        ['Video', null],
      ],
    );
  });

  it('keeps one with no groups whole, and splits a locked one as the rest', () => {
    const entries = toolEntries([{ ...social, locked: true }, catalog[2]]);
    assert.deepEqual(
      entries.map((e) => [e.key, e.of?.key, e.locked, e.tools.length]),
      [
        ['github', undefined, false, 4],
        ['social', 'social', true, 2],
        ['social/Instagram', 'social', true, 1],
        ['social/TikTok', 'social', true, 2],
      ],
    );
    assert.equal(credentialKeyOf(entries[0]), 'github');
  });

  it('lists the recommended integrations first, then the rest, each by name', () => {
    const entries = toolEntries([
      { ...catalog[2], key: 'zed', label: 'Zed', recommended: true },
      catalog[2],
      { ...social, recommended: true },
      { ...catalog[2], key: 'acme', label: 'Acme' },
    ]);
    assert.deepEqual(
      entries.map((e) => [e.key, e.recommended]),
      [
        ['social', true],
        ['social/Instagram', true],
        ['social/TikTok', true],
        ['zed', true],
        ['acme', false],
        ['github', false],
      ],
    );
  });

  it('folds the entries of an integration listed apart into one row', () => {
    const rows = toolRail(
      toolEntries([catalog[2], { ...social, recommended: true }]).map((integration) => ({
        integration,
      })),
    );
    assert.deepEqual(
      rows.map((r) => [r.key, r.label, r.folds, r.recommended, r.entries.length]),
      [
        ['social', 'Social', true, true, 3],
        ['github', 'GitHub', false, false, 1],
      ],
    );
    assert.equal(rows[0].icon, undefined);
  });

  it('keeps every tool of a group when the search names the integration', () => {
    const [, , tiktok] = toolEntries([social]);
    assert.equal(matchingTools(tiktok, 'soc').length, 2);
    assert.deepEqual(
      matchingTools(tiktok, 'video').map((o) => o.toolKey),
      ['s_tt_video'],
    );
  });
});
