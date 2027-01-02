import { describe, it, expect } from 'bun:test';
import { markdownToDocumentJson } from '../markdown';

// The expected JSON is what the web editor builds from the same Markdown
// (importedMarkdownJson), so a page written through the API opens as one typed in.

const p = (content: unknown[], textAlign: string | null = null) => ({
  type: 'paragraph',
  attrs: { blockId: null, textAlign },
  content,
});
const text = (value: string, marks?: unknown[]) =>
  marks ? { type: 'text', marks, text: value } : { type: 'text', text: value };
const link = (href: string, title: string | null = null) => ({
  type: 'link',
  attrs: {
    href,
    target: '_blank',
    rel: 'noopener noreferrer nofollow',
    class: 'cursor-pointer',
    title,
  },
});
const mention = (username: string, marks?: unknown[]) => ({
  type: 'mention',
  attrs: { username },
  ...(marks ? { marks } : {}),
});
const image = (src: string, attrs: Record<string, unknown> = {}) => ({
  type: 'image',
  attrs: {
    blockId: null,
    src,
    alt: null,
    title: null,
    width: null,
    style: null,
    href: null,
    ...attrs,
  },
});
const cell = (type: string, align: string, content: unknown[]) => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align },
  content: [p(content)],
});
const json = (markdown: string) => JSON.parse(JSON.stringify(markdownToDocumentJson(markdown)));

describe('markdownToDocumentJson', () => {
  it("reads an extension's block, empty or expanded, and skips the text inside it", () => {
    const block = (ref: string) => ({
      type: 'documentBlock',
      attrs: { blockId: null, kind: 'template', ref },
    });
    expect(
      json(
        '<div data-document-block="template" data-ref="a1"></div>\n\n<div data-document-block="template" data-ref="b2">\n\n## Inside\n\nold text\n\n</div>\n\nafter',
      ),
    ).toEqual({ type: 'doc', content: [block('a1'), block('b2'), p([text('after')])] });
  });

  it('drops a block whose kind or ref is not a name', () => {
    expect(
      json(
        '<div data-document-block="Bad Kind" data-ref="1"></div>\n\n<div data-document-block="ok" data-ref="a b"></div>\n\nafter',
      ),
    ).toEqual({ type: 'doc', content: [p([text('after')])] });
  });

  it('keeps safe links and leaves an unsafe one as text', () => {
    expect(
      json(
        '[link](https://example.com "T") [bad](javascript:alert(1)) [rel](/p/x) <mailto:a@b.co>',
      ),
    ).toEqual({
      type: 'doc',
      content: [
        p([
          text('link', [link('https://example.com', 'T')]),
          text(' [bad](javascript:alert(1)) '),
          text('rel', [link('/p/x')]),
          text(' '),
          text('mailto:a@b.co', [link('mailto:a@b.co')]),
        ]),
      ],
    });
  });

  it('reads @handles as mentions outside code, links and email addresses', () => {
    expect(
      json(
        'Hi @alice and @bob.smith, mail a@b.com, @@double, `@code`, [@link](https://x.y), **@bold** and @trailing-',
      ),
    ).toEqual({
      type: 'doc',
      content: [
        p([
          text('Hi '),
          mention('alice'),
          text(' and '),
          mention('bob.smith'),
          text(', mail '),
          text('a@b.com', [link('mailto:a@b.com')]),
          text(', @@double, '),
          text('@code', [{ type: 'code' }]),
          text(', '),
          text('@link', [link('https://x.y')]),
          text(', '),
          mention('bold', [{ type: 'bold' }]),
          text(' and '),
          mention('trailing'),
          text('-'),
        ]),
      ],
    });
  });

  it('reads images, raw image sizing and an image inside a paragraph', () => {
    expect(
      json(
        '![alt text](https://img.example.com/a.png "Title")\n\n' +
          '<img src="https://img.example.com/b.png" alt="b" width="320" style="max-width: 50%">\n\n' +
          'text before <img src="https://img.example.com/c.png"> text after',
      ),
    ).toEqual({
      type: 'doc',
      content: [
        image('https://img.example.com/a.png', { alt: 'alt text', title: 'Title' }),
        image('https://img.example.com/b.png', { alt: 'b', width: 320, style: 'max-width: 50%' }),
        p([text('text before')]),
        image('https://img.example.com/c.png'),
        p([text('text after')]),
      ],
    });
  });

  it('reads a linked image with its link, out of the paragraph it sits in', () => {
    expect(
      json(
        '[![logo](https://img.example.com/a.png)](https://x.y/page)\n\n' +
          'see <a href="https://x.y/b"><img src="https://img.example.com/b.png" width="120"></a> here\n\n' +
          '[![bad](https://img.example.com/c.png)](javascript:alert(1))',
      ),
    ).toEqual({
      type: 'doc',
      content: [
        image('https://img.example.com/a.png', {
          alt: 'logo',
          href: 'https://x.y/page',
        }),
        p([text('see')]),
        image('https://img.example.com/b.png', { width: 120, href: 'https://x.y/b' }),
        p([text('here')]),
        p([text('[')]),
        image('https://img.example.com/c.png', { alt: 'bad' }),
        p([text('](javascript:alert(1))')]),
      ],
    });
  });

  it('reads the raw HTML the editor writes for colors and alignment', () => {
    expect(
      json(
        '<u>under</u> <mark data-color="#ffff00">hi</mark> <span style="color: #ff0000">red</span>\n\n' +
          '<p style="text-align: center">centered</p>\n\n<h2 style="text-align: right">right</h2>',
      ),
    ).toEqual({
      type: 'doc',
      content: [
        p([
          text('under', [{ type: 'underline' }]),
          text(' '),
          text('hi', [{ type: 'highlight', attrs: { color: '#ffff00' } }]),
          text(' '),
          text('red', [{ type: 'textStyle', attrs: { color: '#ff0000' } }]),
        ]),
        p([text('centered')], 'center'),
        {
          type: 'heading',
          attrs: { blockId: null, textAlign: 'right', level: 2 },
          content: [text('right')],
        },
      ],
    });
  });

  it('reads task lists, tables and code blocks', () => {
    expect(
      json(
        '- [ ] open\n- [x] done\n\n| h1 | h2 |\n| :--- | ---: |\n| a \\| b | **b** |\n\n```ts\nconst a = 1;\n```',
      ),
    ).toEqual({
      type: 'doc',
      content: [
        {
          type: 'taskList',
          attrs: { blockId: null },
          content: [
            { type: 'taskItem', attrs: { checked: false }, content: [p([text('open')])] },
            { type: 'taskItem', attrs: { checked: true }, content: [p([text('done')])] },
          ],
        },
        {
          type: 'table',
          attrs: { blockId: null },
          content: [
            {
              type: 'tableRow',
              content: [
                cell('tableHeader', 'left', [text('h1')]),
                cell('tableHeader', 'right', [text('h2')]),
              ],
            },
            {
              type: 'tableRow',
              content: [
                cell('tableCell', 'left', [text('a | b')]),
                cell('tableCell', 'right', [text('b', [{ type: 'bold' }])]),
              ],
            },
          ],
        },
        {
          type: 'codeBlock',
          attrs: { blockId: null, language: 'ts' },
          content: [text('const a = 1;')],
        },
      ],
    });
  });

  it('drops what a page cannot hold and keeps the text around it', () => {
    expect(
      json(
        '<span style="color: rgb(255, 0, 0);">red</span> <span style="color: red">named</span> <mark>plain</mark>\n\n' +
          '![relative](/media/x.png)\n\n' +
          '<p style="text-align: justify" data-block-id="bad id!">justified</p>\n\n' +
          '<a href="https://x.y" target="_top" class="a$b" rel="evil()">link</a> <span data-mention="bad handle!"></span>end',
      ),
    ).toEqual({
      type: 'doc',
      content: [
        p([
          text('red', [{ type: 'textStyle', attrs: { color: '#ff0000' } }]),
          text(' '),
          text('named', [{ type: 'textStyle', attrs: { color: null } }]),
          text(' '),
          text('plain', [{ type: 'highlight', attrs: { color: null } }]),
        ]),
        p([text('justified')]),
        p([text('link', [link('https://x.y')]), text(' end')]),
      ],
    });
  });

  it('splits a list that mixes tasks and plain items, and drops the numbers of a task list', () => {
    const task = (checked: boolean, value: string) => ({
      type: 'taskItem',
      attrs: { checked },
      content: [p([text(value)])],
    });
    expect(json('- plain note\n- [ ] task\n\n1. [ ] first\n2. [x] second')).toEqual({
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          attrs: { blockId: null, tight: true },
          content: [{ type: 'listItem', content: [p([text('plain note')])] }],
        },
        { type: 'taskList', attrs: { blockId: null }, content: [task(false, 'task')] },
        {
          type: 'taskList',
          attrs: { blockId: null },
          content: [task(false, 'first'), task(true, 'second')],
        },
      ],
    });
    expect(json('3. three\n4. [ ] four\n5. five')).toMatchObject({
      content: [
        { type: 'orderedList', attrs: { start: 3 } },
        { type: 'taskList' },
        { type: 'orderedList', attrs: { start: 5 }, content: [{ content: [p([text('five')])] }] },
      ],
    });
  });

  it('reads a table the editor writes as HTML, with lists nested in a cell', () => {
    const list = (
      type: string,
      attrs: Record<string, unknown>,
      value: string,
      nested?: unknown,
    ) => ({
      type,
      attrs: { blockId: null, tight: false, ...attrs },
      content: [{ type: 'listItem', content: [p([text(value)]), ...(nested ? [nested] : [])] }],
    });
    const htmlCell = (attrs: Record<string, unknown>, content: unknown[]) => ({
      type: 'tableCell',
      attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null, ...attrs },
      content,
    });
    expect(
      json(
        '<table><tbody><tr><td colspan="2"><ul><li><p>one</p><ul><li><p>two</p><ol><li><p>three</p></li></ol></li></ul></li></ul><p style="text-align: center">mid</p></td></tr>' +
          '<tr><td><p><strong><em>a</em></strong></p></td><td><p>b</p></td></tr></tbody></table>',
      ),
    ).toEqual({
      type: 'doc',
      content: [
        {
          type: 'table',
          attrs: { blockId: null },
          content: [
            {
              type: 'tableRow',
              content: [
                htmlCell({ colspan: 2 }, [
                  list(
                    'bulletList',
                    {},
                    'one',
                    list(
                      'bulletList',
                      {},
                      'two',
                      list('orderedList', { start: 1, type: null }, 'three'),
                    ),
                  ),
                  p([text('mid')], 'center'),
                ]),
              ],
            },
            {
              type: 'tableRow',
              content: [
                htmlCell({}, [p([text('a', [{ type: 'bold' }, { type: 'italic' }])])]),
                htmlCell({}, [p([text('b')])]),
              ],
            },
          ],
        },
      ],
    });
  });

  it('reads blocks nested as deep as Markdown nests them', () => {
    let node: unknown = p([text('deep', [{ type: 'bold' }])]);
    for (let level = 0; level < 98; level += 1)
      node = { type: 'blockquote', attrs: { blockId: null }, content: [node] };
    expect(json(`${'>'.repeat(98)} **deep**`)).toEqual({ type: 'doc', content: [node] });
  });

  // Reading a page nested thousands of elements deep took time that grew with the square of
  // its depth: over seven seconds for 4,000 elements. The bound leaves room for a loaded machine.
  it.each([
    ['raw HTML', '<div>'.repeat(4_000)],
    ['emphasis', `${'*a '.repeat(4_000)}x${' a*'.repeat(4_000)}`],
    [
      'HTML that nests only once it is read back',
      `<form><math><mtext></form><form><mglyph><style></math>${'<div>'.repeat(4_000)}`,
    ],
  ])('does not read a page nested deeper than the editor writes, by %s', (_, markdown) => {
    const started = performance.now();
    expect(markdownToDocumentJson(markdown)).toBeNull();
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  // parse5 opens the formatting tags still open again inside each new block. This page had its
  // 3,000 tags rebuilt inside each of its 1,500 paragraphs before its nodes could be counted:
  // 2.4 seconds and 1 GB of memory.
  it('does not read a page that opens its formatting again in each block', () => {
    const tags = Array.from({ length: 3_000 }, (_, i) => `<b id=${i}>`).join('');
    const started = performance.now();
    expect(markdownToDocumentJson(`${tags}${'<p>x'.repeat(1_500)}`)).toBeNull();
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  // jsdom took 12 seconds on the first of these pages.
  it.each([
    ['one tag', (names: string) => `<p ${names}>x</p>`],
    ['repeated body tags', (names: string) => names.replaceAll(/\S+/g, '<body $&>')],
  ])('reads a page with thousands of attributes without delay, on %s', (_, page) => {
    const names = Array.from({ length: 18_000 }, (_, i) => `a${i}`).join(' ');
    const started = performance.now();
    expect(markdownToDocumentJson(page(names))).not.toBeNull();
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  // Each paragraph copies the attributes of the open tag: over 4 GB of memory in jsdom.
  it('does not read a page that copies many attributes into each block', () => {
    const names = Array.from({ length: 1_000 }, (_, i) => `a${i}`).join(' ');
    const started = performance.now();
    expect(markdownToDocumentJson(`<b ${names}>${'<p>x'.repeat(3_000)}`)).toBeNull();
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('does not read a page that copies a long attribute into each block', () => {
    const markdown = `<b title="${'y'.repeat(200_000)}">${'<p>x'.repeat(3_000)}`;
    const started = performance.now();
    expect(markdownToDocumentJson(markdown)).toBeNull();
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('splits a paragraph around each image in it', () => {
    const src = 'https://x.y/a.png';
    const picture = image(src, { alt: '' });
    expect(json(`one![](${src})two![](${src})![](${src})three`)).toEqual({
      type: 'doc',
      content: [p([text('one')]), picture, p([text('two')]), picture, picture, p([text('three')])],
    });
  });

  // Each image rebuilt the rest of its paragraph: over 2 seconds for 4,000 of them.
  it('reads a paragraph of thousands of images in time linear in their number', () => {
    const started = performance.now();
    expect(json('x![](https://x.y/a.png)'.repeat(4_000)).content).toHaveLength(8_000);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('reads [ ] as a task only at the start of the text of an item', () => {
    const type = (markdown: string) => json(markdown).content[0].type;
    expect(type('- [ ] a')).toBe('taskList');
    expect(type('- # [ ] a')).toBe('bulletList');
    expect(type('- > [ ] a')).toBe('bulletList');
    expect(type('- a [ ] b')).toBe('bulletList');
    expect(type('[ ] a')).toBe('paragraph');
  });

  it('keeps only the attributes a page may hold', () => {
    const long = 'a'.repeat(1_001);
    const src = 'https://img.example.com/a.png';
    expect(json(`![2024](${src} "7")`).content).toEqual([image(src, { alt: '2024', title: '7' })]);
    expect(json(`![${long}](${src})`).content[0].attrs.alt).toBe('a'.repeat(1_000));
    expect(json(`[x](/a "2024") [y](/b "${long}")`).content[0].content).toEqual([
      text('x', [link('/a', '2024')]),
      text(' '),
      text('y', [link('/b', 'a'.repeat(1_000))]),
    ]);
    expect(json('<ol start="-1" type="disc"><li>x</li></ol>').content[0].attrs).toMatchObject({
      start: 1,
      type: null,
    });
    expect(json('3. x').content[0].attrs.start).toBe(3);
    const cells = json(
      '<table><colgroup><col width="0"><col width="40"></colgroup><tr><td colspan="0" rowspan="2">x</td><td colspan="999">y</td></tr></table>',
    ).content[0].content[0].content;
    expect(cells.map((item: { attrs: unknown }) => item.attrs)).toEqual([
      { colspan: 1, rowspan: 2, colwidth: null, align: null },
      { colspan: 1, rowspan: 1, colwidth: [40], align: null },
    ]);
    expect(json('```' + long + '\nx\n```').content[0].attrs.language).toBeNull();
    expect(
      json(`<pre><b class="language-${long}">x</b></pre>`).content[0].attrs.language,
    ).toBeNull();
    expect(json('<h2 level="9">x</h2>').content[0].attrs.level).toBe(2);
  });

  it('reads the bold and italic of a font, and skips a style value that is not one', () => {
    const marks = (style: string) =>
      json(`z<span style="${style}">a</span>`)
        .content[0].content.flatMap((node: { marks?: { type: string }[] }) => node.marks ?? [])
        .map((mark: { type: string }) => mark.type)
        .filter((type: string) => type !== 'textStyle');
    expect(marks('font: bold 14px Arial')).toEqual(['bold']);
    expect(marks('font: italic 14px Arial')).toEqual(['italic']);
    expect(marks('font-weight: bold; font: 14px Bold')).toEqual([]);
    expect(marks('font-weight: bold; font-weight: x')).toEqual(['bold']);
    expect(marks('constructor: a; __proto__: b')).toEqual([]);
  });

  it('keeps the spaces and lines of a text that asks for them, up to a run of a thousand', () => {
    const page = (spaces: number) =>
      json(`<p style="white-space: pre">a${' '.repeat(spaces)}b\nc</p>`).content[0].content;
    expect(page(3)).toEqual([text('a   b'), { type: 'hardBreak' }, text('c')]);
    const started = performance.now();
    expect(page(200_000)[0].text).toHaveLength(1_002);
    expect(performance.now() - started).toBeLessThan(1_000);
    const code = `a${' '.repeat(2_000)}b`;
    expect(json('```\n' + code + '\n```').content[0].content[0].text).toBe(code);
  });

  it('does not read a page whose texts are each inside many tags', () => {
    const started = performance.now();
    const spans = '<span style="color: #111; font-weight: bold; font-style: italic">'.repeat(110);
    expect(markdownToDocumentJson(`<div>${spans}${'x<br>'.repeat(20_000)}`)).toBeNull();
    expect(markdownToDocumentJson(`<pre><p>${spans}${'\n'.repeat(900)}</p></pre>`)).not.toBeNull();
    expect(markdownToDocumentJson(`<pre><p>${spans}${'a\n'.repeat(90_000)}`)).toBeNull();
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  // markdown-it stops writing out references at the length of the page, or at 100,000 characters
  // on a shorter one.
  it('reads a page that uses a long reference many times without delay', () => {
    const started = performance.now();
    const page = (use: string) => `[a]: http://a/${'&'.repeat(60_000)}\n\n${use.repeat(20_000)}`;
    expect(JSON.stringify(json(page('[a] '))).length).toBeLessThan(400_000);
    expect(JSON.stringify(json(page('![a] '))).length).toBeLessThan(400_000);
    expect(json(`[a]: /b "t"\n\n${'[a] '.repeat(1_000)}`).content[0].content).toHaveLength(1_999);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('reads tables of thousands of cells without delay', () => {
    const started = performance.now();
    json('<table>' + `<tr>${'<td>x'.repeat(50)}`.repeat(100));
    expect(markdownToDocumentJson('<table><tr>' + '<td>'.repeat(49_000))).toBeNull();
    json('<table>' + '<tr><td><ul><li></li><ul>'.repeat(6_000));
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  // A table cell's rule goes through its whole row: a row of 29,000 cells took 1.8 seconds. An
  // 8 KB table has its short rows filled up to the columns of its header.
  it.each([
    ['an HTML row', '<table><tr>' + '<td>'.repeat(29_000)],
    ['a Markdown header', '|'.repeat(29_001) + '\n' + '|-'.repeat(29_000) + '|'],
    [
      'a short Markdown table',
      '|a'.repeat(2_000) + '|\n' + '|-'.repeat(2_000) + '|\n' + 'x\n'.repeat(20),
    ],
  ])('does not read a page whose table rows are thousands of cells wide, in %s', (_, page) => {
    const started = performance.now();
    expect(markdownToDocumentJson(page)).toBeNull();
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('reads a page only up to the HTML nodes it is given', () => {
    const page = 'x\n\n'.repeat(6_000);
    expect(json(page).content).toHaveLength(6_000);
    expect(markdownToDocumentJson(page, 10_000)).toBeNull();
  });

  // ProseMirror's depth of a node, as the API counts it: the document is at 0.
  const depthOf = (node: { content?: unknown[] }): number =>
    Math.max(0, ...(node.content ?? []).map((child) => 1 + depthOf(child as typeof node)));

  // Each list that sits in a list is moved into the item before it, and takes its own lists
  // deeper: 120 of them made a page 243 deep.
  it('does not read a page whose lists are nested deeper than a page may be', () => {
    for (let lists = 1; lists <= 130; lists += 1) {
      const page = markdownToDocumentJson('<ul><li>a</li>'.repeat(lists));
      if (page) expect(depthOf(page)).toBeLessThanOrEqual(128);
    }
    expect(markdownToDocumentJson('<ul><li>a</li>'.repeat(60))).not.toBeNull();
  });

  it('does not read a page whose JSON would repeat a long link in each text', () => {
    const page = (texts: number) =>
      markdownToDocumentJson(
        `<p><a href="/a" title="${'t'.repeat(1_000)}">${'<i>x</i>y'.repeat(texts)}</a></p>`,
      );
    expect(page(3_000)).not.toBeNull();
    expect(page(5_000)).toBeNull();
    // Each of these characters is six in JSON.
    const control = `<p><a href="/a" title="${'\u0001'.repeat(1_000)}">${'x<br>'.repeat(1_000)}`;
    expect(markdownToDocumentJson(control)).toBeNull();
    const images = `<a href="/${'a'.repeat(2_000)}">\n\n${'![](http://a) '.repeat(5_000)}`;
    expect(markdownToDocumentJson(images)).toBeNull();
  });

  // The task list plugin looked for the list of each item from the item back: 3.7 seconds.
  it('reads a list of thousands of tasks without delay', () => {
    const started = performance.now();
    expect(json('- [ ] a\n'.repeat(8_000)).content[0].content).toHaveLength(8_000);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('does not read a page whose mentions pass the HTML nodes a page may have', () => {
    const started = performance.now();
    expect(markdownToDocumentJson('@a '.repeat(80_000))).toBeNull();
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('reads a page only up to the HTML nodes a page may have', () => {
    expect(json('x\n\n'.repeat(20_000)).content).toHaveLength(20_000);
    expect(markdownToDocumentJson('x\n\n'.repeat(26_000))).toBeNull();
  });

  it('counts the HTML nodes of a page as it is read back', () => {
    // Read back, the tags inside the style element are elements, not text.
    const page = (tags: number) =>
      `<form><math><mtext></form><form><mglyph><style></math>${'<i>x</i>'.repeat(tags)}`;
    expect(markdownToDocumentJson(page(26_000))).toBeNull();
    expect(markdownToDocumentJson(page(1_000))).not.toBeNull();
  });

  it('reads a large page as it reads each of its parts', () => {
    const part = [
      '## Part **one** of *many*',
      'Text with [a link](https://x.y), `code` and @alice.',
      '- a\n- b\n  - c',
      '* [ ] task\n* [x] done',
      '| h | i |\n| :- | -: |\n| 1 | **2** |',
      '> quote\n> > nested',
      '<p style="text-align: center">centered</p>',
      '```ts\nconst a = 1;\n```',
    ].join('\n\n');
    const parts = 100;
    expect(json(Array(parts).fill(part).join('\n\n'))).toEqual({
      type: 'doc',
      content: Array.from({ length: parts }, () => json(part).content).flat(),
    });
  }, 30_000);
});
