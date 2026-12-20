import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';
import { JSDOM } from 'jsdom';
import { CodeBlock } from './tiptap-code-block';
import { isDiagram, toggleDiagram } from './toggleDiagram';

let dom: JSDOM;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

beforeEach(() => {
  originalGlobalDescriptors = new Map(
    ['window', 'document', 'navigator', 'DOMParser', 'Node', 'Element', 'HTMLElement'].map(
      (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)],
    ),
  );
  dom = new JSDOM('<!doctype html><div></div>');
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    DOMParser: { configurable: true, value: dom.window.DOMParser },
    Node: { configurable: true, value: dom.window.Node },
    Element: { configurable: true, value: dom.window.Element },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
  });
});

afterEach(() => {
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function codeEditor(content: string): Editor {
  return new Editor({
    element: dom.window.document.querySelector('div')!,
    extensions: [
      StarterKit.configure({ codeBlock: false, link: false }),
      CodeBlock,
      Markdown.configure({ html: true, linkify: true, breaks: true }),
    ],
    content,
  });
}

const blockDom = (editor: Editor) => editor.view.nodeDOM(0) as HTMLElement;

describe('CodeBlock', () => {
  it('draws a block in another language as the schema does', () => {
    const editor = codeEditor('```ts\nconst a = 1;\n```');
    assert.equal(blockDom(editor).nodeName, 'PRE');
    assert.equal(blockDom(editor).querySelector('code')?.className, 'language-ts');
  });

  it('hands a mermaid block to the diagram view', () => {
    const editor = codeEditor('```mermaid\ngraph TD\n  A --> B\n```');
    assert.notEqual(blockDom(editor).nodeName, 'PRE');
  });

  it('redraws a block whose language turns to mermaid', () => {
    const editor = codeEditor('```ts\ngraph TD\n```');
    editor.commands.updateAttributes('codeBlock', { language: 'mermaid' });
    assert.notEqual(blockDom(editor).nodeName, 'PRE');
    editor.commands.updateAttributes('codeBlock', { language: 'ts' });
    assert.equal(blockDom(editor).nodeName, 'PRE');
  });

  it('keeps the mermaid fence in the markdown', () => {
    const source = '```mermaid\ngraph TD\n  A --> B\n```';
    assert.equal(codeEditor(source).storage.markdown.getMarkdown(), source);
  });
});

describe('toggleDiagram', () => {
  const markdown = (editor: Editor) => editor.storage.markdown.getMarkdown();
  // Without focus(): it waits for requestAnimationFrame, which jsdom does not have.

  it('starts an empty line from the sample flowchart', () => {
    const editor = codeEditor('');
    toggleDiagram(editor, editor.chain());
    assert.equal(markdown(editor), '```mermaid\nflowchart LR\n  A[Start] --> B[Finish]\n```');
  });

  it('keeps the text of the line as the source', () => {
    const editor = codeEditor('graph TD');
    toggleDiagram(editor, editor.chain());
    assert.equal(markdown(editor), '```mermaid\ngraph TD\n```');
  });

  it('switches a code block to its diagram and back', () => {
    const editor = codeEditor('```ts\ngraph TD\n```');
    editor.commands.setTextSelection(1);
    toggleDiagram(editor, editor.chain());
    assert.ok(isDiagram(editor));
    assert.equal(markdown(editor), '```mermaid\ngraph TD\n```');
    toggleDiagram(editor, editor.chain());
    assert.ok(!isDiagram(editor));
    assert.equal(markdown(editor), '```\ngraph TD\n```');
  });
});
