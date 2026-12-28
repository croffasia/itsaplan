import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Maps } from '@/utils/project';
import { cardCoverHeight, ImagePreviewsContext } from '../../context/useImagePreview';
import { IssueCardBody } from '../kanban/IssueCardBody';
import { TableRowBody } from '../table/TableRowBody';

it('shows a lazy attachment on cards and rows only while previews are enabled', () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.org/' });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  const root = createRoot(document.querySelector('#root')!);
  const client = new QueryClient();
  const project = { project: { id: 1, ref: 'SUP' } } as ProjectDetail;
  const maps = { columnById: new Map() } as Maps;
  const images = () => Array.from(document.querySelectorAll('img'));

  function source(image: HTMLImageElement) {
    const path = new URL(image.getAttribute('src')!, 'https://example.org');
    assert.equal(path.pathname, '/_next/image');
    return path.searchParams.get('url');
  }

  function render(enabled: boolean, imagePreviewUrl?: string) {
    const issue = {
      id: 7,
      title: 'Mockup',
      projectId: 1,
      imagePreviewUrl,
      links: [] as BoardIssue['links'],
    } as BoardIssue;
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" timeZone="UTC" messages={{}} onError={() => {}}>
            <ImagePreviewsContext.Provider value={enabled}>
              <IssueCardBody issue={issue} maps={maps} properties={[]} />
              <TableRowBody
                project={project}
                issue={issue}
                maps={maps}
                orderedColumns={[]}
                showSource={false}
                showId={false}
                readOnly
                onOpenIssue={() => {}}
              />
            </ImagePreviewsContext.Provider>
          </NextIntlClientProvider>
        </QueryClientProvider>,
      ),
    );
  }

  try {
    const path = '/attachments/71bcdcea-3680-45a9-9cf8-409b7dc7443d/raw';
    const url = path + '?v=0123456789AaBbCcDdEe_-';
    const replaced = path + '?v=1234567890AaBbCcDdEe_-';
    const card = { imagePreviewUrl: url } as BoardIssue;
    assert.equal(cardCoverHeight(card, true), 160);
    assert.equal(cardCoverHeight(card, false), 0);
    render(false, url);
    assert.equal(images().length, 0);
    for (const invalid of [
      undefined,
      path,
      path + '?v=bad',
      'https://example.com' + url,
      url + '&extra=1',
    ]) {
      assert.equal(cardCoverHeight({ ...card, imagePreviewUrl: invalid }, true), 0);
      render(true, invalid);
      assert.equal(images().length, 0);
    }
    render(true, url);
    assert.equal(images().length, 3);
    const [blur, cover, thumbnail] = images();
    assert.equal(cover.parentElement!.style.height, '160px');
    assert.equal(blur.parentElement, cover.parentElement);
    assert.match(blur.srcset, /&w=32&[^,]+ 1x, .*&w=64&[^,]+ 2x$/);
    assert.ok(blur.classList.contains('blur-lg'));
    assert.equal(cover.sizes, '320px');
    assert.ok(cover.classList.contains('object-contain'));
    assert.equal(thumbnail.sizes, '24px');
    assert.ok(thumbnail.classList.contains('object-cover'));
    for (const image of images()) {
      assert.equal(source(image), '/media' + url);
      assert.equal(image.getAttribute('loading'), 'lazy');
      assert.equal(image.draggable, false);
      assert.equal(image.alt, '');
    }
    act(() => {
      blur.dispatchEvent(new dom.window.Event('error'));
    });
    assert.ok(cover.isConnected);
    for (const image of [cover, thumbnail]) {
      const slot = image.parentElement!;
      act(() => {
        image.dispatchEvent(new dom.window.Event('error'));
      });
      assert.ok(slot.isConnected && slot.querySelector('svg'));
      if (image === cover) assert.equal(slot.style.height, '160px');
    }
    assert.equal(document.body.textContent, 'MockupMockup');
    render(true, url);
    assert.equal(images().length, 0);
    render(true, replaced);
    assert.equal(images().length, 3);
    for (const image of images()) assert.equal(source(image), '/media' + replaced);
    render(false, replaced);
    assert.equal(images().length, 0);
  } finally {
    act(() => root.unmount());
    client.clear();
    dom.window.close();
    for (const name of Object.keys(globals)) {
      if (saved[name]) Object.defineProperty(globalThis, name, saved[name]);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
