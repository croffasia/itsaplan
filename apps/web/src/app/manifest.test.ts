import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import * as server from 'next/server';
import manifest from './manifest';

const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (
    target: object,
    key: string,
  ) => {
    mockResolvedValue: (value: undefined) => { mockRestore: () => void };
  };
};

it('registers the issue share target for text, links and attachments', async () => {
  const connection = spyOn(server, 'connection').mockResolvedValue(undefined);
  try {
    const target = (await manifest()).share_target!;
    assert.equal(target.action, '/issue/share-target');
    assert.equal(target.method, 'POST');
    assert.equal(target.enctype, 'multipart/form-data');
    const { files, ...fields } = target.params;
    assert.deepEqual(fields, { title: 'title', text: 'text', url: 'url' });
    assert.ok(Array.isArray(files));
    assert.equal(files[0]!.name, 'files');
    for (const mime of ['image/*', 'application/pdf', 'text/plain', 'audio/*']) {
      assert.ok(files[0]!.accept.includes(mime));
    }
  } finally {
    connection.mockRestore();
  }
});
