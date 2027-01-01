import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { JSDOM } from 'jsdom';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

describe('text direction in the editors', () => {
  it('lays out every written block by its own script', () => {
    const selector = /\n([^\n{}]+) \{\n\s+unicode-bidi: plaintext;/.exec(css)![1]!;
    const { document } = new JSDOM(`<div class="md-content">
      <p>a</p><h4>b</h4><h6>c</h6>
      <ul><li><p>d</p></li></ul>
      <blockquote><p>e</p></blockquote>
      <table><tbody><tr><th><p>f</p></th><td>g</td></tr></tbody></table>
      <p class="is-editor-empty"></p>
    </div>`).window;

    for (const block of document.querySelectorAll('p, h4, h6, li, blockquote, th, td'))
      assert.equal(
        block.matches(selector),
        !block.classList.contains('is-editor-empty'),
        block.outerHTML,
      );
  });
});
