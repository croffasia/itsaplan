import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import type { Editor } from '@tiptap/core';
import { useDescriptionEmbeds } from './useDescriptionEmbeds';
import { useEditorKey } from './useEditorKey';

const replacedGlobals = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'] as const;
let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let editorKey: ReturnType<typeof useEditorKey>;

function Probe({ stored }: { stored: string | undefined }) {
  editorKey = useEditorKey(stored);
  return null;
}

const render = (stored: string | undefined) => act(() => root.render(<Probe stored={stored} />));

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>');
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  const { createRoot } = await import('react-dom/client');
  const element = document.querySelector('#root');
  assert.ok(element);
  root = createRoot(element);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('useEditorKey', () => {
  it('keeps the key for text the editor saved and changes it for text from elsewhere', () => {
    render('first');
    const mounted = editorKey.key;

    act(() => editorKey.saved('typed'));
    render('typed');
    assert.equal(editorKey.key, mounted);

    render('from someone else');
    assert.notEqual(editorKey.key, mounted);
  });
});

describe('description attachments', () => {
  let embeds: ReturnType<typeof useDescriptionEmbeds>;
  const patches: unknown[] = [];

  function Issue({ id, description }: { id: number; description: string }) {
    embeds = useDescriptionEmbeds({ id, description }, (patch) => patches.push(patch));
    return null;
  }

  const editor = (text: string) =>
    ({ storage: { markdown: { getMarkdown: () => text } } }) as Editor;

  beforeEach(() => {
    patches.length = 0;
    act(() => root.render(<Issue id={1} description="original" />));
    act(() => embeds.setDescEditor(editor('original')));
  });

  it('appends a delayed upload to the replacement editor after a live refresh', () => {
    const finish = embeds.appendToDescription;
    act(() => root.render(<Issue id={1} description="remote edit" />));
    act(() => embeds.setDescEditor(editor('remote edit and unsaved typing')));
    finish('![a](/media/a)');
    assert.deepEqual(patches, [
      { description: 'remote edit and unsaved typing\n\n![a](/media/a)' },
    ]);
  });

  it('uses the refreshed description while the replacement editor is mounting', () => {
    const finish = embeds.appendToDescription;
    act(() => root.render(<Issue id={1} description="remote edit" />));
    finish('![a](/media/a)');
    assert.deepEqual(patches, [{ description: 'remote edit\n\n![a](/media/a)' }]);
  });

  it('never reads the previous issue editor while opening another issue', () => {
    act(() => root.render(<Issue id={2} description="second" />));
    embeds.appendToDescription('![a](/media/a)');
    assert.deepEqual(patches, [{ description: 'second\n\n![a](/media/a)' }]);
  });

  it('keeps reading unsaved typing when the editor receives its own save', () => {
    const finish = embeds.appendToDescription;
    act(() => embeds.descriptionSaved('my edit'));
    act(() => embeds.setDescEditor(editor('my edit and more')));
    act(() => root.render(<Issue id={1} description="my edit" />));
    finish('![a](/media/a)');
    assert.deepEqual(patches, [{ description: 'my edit and more\n\n![a](/media/a)' }]);
  });

  it('does not save a stale description after its editor is destroyed', () => {
    const finish = embeds.appendToDescription;
    act(() => embeds.setDescEditor({ isDestroyed: true } as Editor));
    finish('![a](/media/a)');
    assert.deepEqual(patches, []);
  });

  it('does not patch the old description after leaving the issue', () => {
    const finish = embeds.appendToDescription;
    act(() => root.render(null));
    finish('![a](/media/a)');
    assert.deepEqual(patches, []);
  });

  it('does not append a delayed upload to a different issue', () => {
    const finish = embeds.appendToDescription;
    act(() => root.render(<Issue id={2} description="different issue" />));
    act(() => embeds.setDescEditor(editor('different issue')));
    finish('![a](/media/a)');
    assert.deepEqual(patches, []);
  });
});
