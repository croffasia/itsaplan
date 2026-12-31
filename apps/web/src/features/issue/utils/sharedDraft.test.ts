import assert from 'node:assert/strict';
import { it } from 'node:test';
import { draftFromForm, readSharedDraft } from './sharedDraft';

function fields(values: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
}

it('keeps links shared in text or url once, with the full query and a useful title', () => {
  const url = 'https://example.org/hello_world?from=a&to=b';
  const variants: Record<string, string>[] = [
    { text: url },
    { url },
    { title: url },
    { title: url, text: url, url },
  ];
  for (const values of variants) {
    assert.deepEqual(draftFromForm(fields(values)), {
      title: 'example.org',
      description: `<${url}>`,
      files: [],
    });
  }
  const text = 'Look here\n' + url;
  assert.deepEqual(draftFromForm(fields({ title: 'Read this', text, url })), {
    title: 'Read this',
    description: `Look here\n<${url}>`,
    files: [],
  });
  assert.equal(
    draftFromForm(fields({ text: 'First line\nMore', url }))?.description,
    `First line\nMore\n\n<${url}>`,
  );
});

it('keeps punctuation and nested parentheses in the exact address from the share sheet', () => {
  for (const url of ['https://example.org/a?key=end!', 'https://example.org/map(a(b))']) {
    const variants: Record<string, string>[] = [
      { url },
      { title: url },
      { text: url },
      { url, title: url, text: url },
    ];
    for (const values of variants) {
      assert.deepEqual(draftFromForm(fields(values)), {
        title: 'example.org',
        description: `<${url}>`,
        files: [],
      });
    }
    assert.equal(
      draftFromForm(fields({ url, text: `See (${url}).` }))?.description,
      `See (<${url}>).`,
    );
    assert.equal(draftFromForm(fields({ url, text: 'See ' + url }))?.description, `See <${url}>`);
  }
});

it('adds only links missing from the shared prose', () => {
  const url = 'https://example.org/card';
  for (const text of [`See (${url}).`, `See ${url}!`]) {
    assert.deepEqual(draftFromForm(fields({ text, url })), draftFromForm(fields({ text })));
  }
  assert.equal(
    draftFromForm(fields({ text: url + '/more', url }))?.description,
    `<${url}/more>\n\n<${url}>`,
  );
});

it('keeps oversized titles in the description and sends a valid issue title', () => {
  const title = '📎'.repeat(251);
  const draft = draftFromForm(fields({ title, text: 'Notes' }))!;
  assert.equal(draft.title, '📎'.repeat(120));
  assert.equal(draft.description, title + '\n\nNotes');
  assert.equal(draftFromForm(fields({ title, text: title }))?.description, title);
  assert.equal(draftFromForm(fields({ title: 'a'.repeat(500) }))?.title, 'a'.repeat(500));
});

it('keeps shared files in order and uses the first filename for a photo-only share', () => {
  const form = new FormData();
  form.append('files', new File(['jpeg'], 'снимок.jpg', { type: 'image/jpeg' }));
  form.append('files', new File(['pdf'], 'notes.pdf', { type: 'application/pdf' }));
  const draft = draftFromForm(form)!;
  assert.equal(draft.title, 'снимок.jpg');
  assert.deepEqual(
    draft.files.map((file) => file.name),
    ['снимок.jpg', 'notes.pdf'],
  );
  assert.equal(draft.description, '');
});

it('keeps shared text literal in the Markdown editor and avoids pinging agents', () => {
  const text = '<img src="https://example.org/track">\n![x](https://example.org/track) @bot';
  const draft = draftFromForm(fields({ text }))!;
  assert.ok(!draft.description.includes('<img'));
  assert.ok(!draft.description.includes('!['));
  assert.ok(draft.description.includes('`@bot`'));
  // The editor would show the image if its brackets were left unescaped outside a link.
  const image = '![x](https://evil.test/t.png)';
  const crafted: Record<string, string> = {
    'https://a.test/)': '<https://a.test/>)!\\[x\\](<https://evil.test/t.png>)',
    'xhttps://a.test/': 'xhttps://a.test/!\\[x\\](<https://evil.test/t.png>)',
    '-https://a.test/': '-<https://a.test/![x](https://evil.test/t.png)>',
  };
  for (const [before, description] of Object.entries(crafted))
    assert.equal(draftFromForm(fields({ text: before + image }))!.description, description);
  assert.ok(draftFromForm(fields({ text: 'xhttps://(@bob' }))!.description.includes('`@bob`'));
  assert.equal(draftFromForm(fields({ text: '@a@bob' }))!.description, '`@a@bob`');
  assert.equal(draftFromForm(fields({ text: '  ' })), null);
  assert.equal(
    draftFromForm(fields({ title: 'Title', url: 'javascript:alert(1)' }))?.description,
    '',
  );
});

it('makes no code block, heading or table of the layout of a shared text', () => {
  const text = 'Intro\n\n    _a_\n\tc\n--\nAnn\n===\n-      one\n\na|b\n:--';
  assert.equal(
    draftFromForm(fields({ text }))!.description,
    'Intro\n\n\\_a\\_\nc\n\\--\nAnn\n\\===\n- one\n\na\\|b\n\\:--',
  );
});

it('keeps the address of a link whatever stands next to it', () => {
  const url = 'https://a.test/b_c?d=1&e[f]=2';
  const shared: Record<string, string> = {
    [`Join<${url}>`]: `Join&lt;<${url}>&gt;`,
    [`[see (${url}).]`]: `\\[see (<${url}>).\\]`,
    [`[${url}](${url})`]: `\\[<${url}>\\](<${url}>)`,
    [`"${url}","${url}"`]: `"<${url}>","<${url}>"`,
    [`*${url}* \`${url}\``]: `\\*<${url}>\\* \\\`<${url}>\\\``,
    'https://a.test/b_(c)': '<https://a.test/b_(c)>',
    'a.test/~me/_b_c?d=1&_e=2#top': 'a.test/~me/_b_c?d=1&_e=2#top',
  };
  for (const [text, description] of Object.entries(shared))
    assert.equal(draftFromForm(fields({ text }))!.description, description);
});

it('can still be claimed when the form stayed open past the expiry', async (t) => {
  const id = crypto.randomUUID();
  const entry = new Response(fields({ text: 'Message' }), {
    headers: { expires: new Date(Date.now() + 60_000).toUTCString() },
  });
  let stored = true;
  const draft = await readSharedDraft(id, {
    match: async () => entry,
    delete: async () => {
      const had = stored;
      stored = false;
      return had;
    },
  });
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 3_600_000);
  assert.equal(await draft!.claim(), true);
  assert.equal(await draft!.claim(), false);
});

it('keeps simultaneous shares separate and lets only one tab claim a draft', async () => {
  const id = crypto.randomUUID();
  const expires = new Date(Date.now() + 60000).toUTCString();
  const entries = new Map([
    [
      '/issue/share-target/' + id,
      new Response(fields({ text: 'Message' }), { headers: { expires } }),
    ],
  ]);
  const cache = {
    match: async (key: string) => entries.get(key)?.clone(),
    delete: async (key: string) => entries.delete(key),
  };
  assert.equal(await readSharedDraft('../bad', cache), null);
  assert.equal(await readSharedDraft(crypto.randomUUID(), cache), null);
  const [a, b] = await Promise.all([readSharedDraft(id, cache), readSharedDraft(id, cache)]);
  assert.equal(a?.title, 'Message');
  assert.deepEqual(await Promise.all([a!.claim(), b!.claim()]), [true, false]);
  assert.equal(await readSharedDraft(id, cache), null);
  entries.set(
    '/issue/share-target/' + id,
    new Response(fields({ text: 'Old' }), { headers: { expires: new Date(0).toUTCString() } }),
  );
  assert.equal(await readSharedDraft(id, cache), null);
  assert.equal(entries.size, 0);
});
