import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { JSDOM } from 'jsdom';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

describe('text direction in the editors', () => {
  it('lays out every written block by its own script, except in a list item or a quote', () => {
    const rule = /^(\.md-content[^{}]+) \{\n\s+unicode-bidi: plaintext;/m.exec(css)![1]!;
    // Prettier splits a long selector over several lines.
    const selector = rule.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')');
    // The content sits in a list item, as an issue comment does.
    const { document } = new JSDOM(`<ul><li><div class="md-content">
      <p>a</p><h4>b</h4><h6>c</h6>
      <blockquote><p>e</p></blockquote>
      <table><tbody><tr><th><p>f</p></th><td>g</td></tr></tbody></table>
      <ul><li><p>d</p></li></ul>
      <ul data-type="taskList"><li><label></label><div><p>t</p></div></li></ul>
      <p class="is-editor-empty"></p>
    </div></li></ul>`).window;

    const content = document.querySelector('.md-content')!;
    for (const block of content.querySelectorAll('p, h4, h6, li, blockquote, th, td'))
      assert.equal(
        block.matches(selector),
        !block.classList.contains('is-editor-empty') &&
          !block.closest('.md-content li, .md-content blockquote'),
        block.outerHTML,
      );
  });
});
