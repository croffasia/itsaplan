import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlPreviewSource, isPreviewPath } from './htmlPreviewSource';

const id = '01234567-89ab-4123-8123-456789abcdef';
const url = `/media/initiative-attachments/${id}/raw`;

test('HTML previews accept only the local initiative and document file routes', () => {
  assert.ok(isPreviewPath(url));
  assert.ok(isPreviewPath(`/protected-media/documents/531/assets/${id}/raw`));
  for (const invalid of [
    'https://example.org' + url,
    '/media/avatars/' + id + '/raw',
    url + '?download=1',
  ]) {
    assert.equal(isPreviewPath(invalid), false);
  }
});

test('an HTML preview checks the response type and places the policy before the file', async () => {
  const fetchFile = globalThis.fetch;
  const html = '<!doctype html><title>Discounts</title>';
  let type = 'text/plain';
  try {
    globalThis.fetch = async () => new Response(html, { headers: { 'content-type': type } });
    const load = () => htmlPreviewSource(url, 'discount.html', new AbortController().signal);
    await assert.rejects(load(), /Expected an HTML attachment/);
    type = 'text/html;charset=utf-8';
    const { source } = await load();
    assert.ok(source?.startsWith('<!doctype html><meta http-equiv="Content-Security-Policy"'));
    assert.ok(source?.includes("default-src 'none'"));
    assert.ok(source?.endsWith(html));
  } finally {
    globalThis.fetch = fetchFile;
  }
});
