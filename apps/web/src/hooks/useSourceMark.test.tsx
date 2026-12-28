import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import common from '../../messages/en/common.json';
import { useSourceMarks } from './useSourceMark';

// As an edition names its sources: the core's messages name none.
const editionCommon = {
  ...common,
  actorSource: { portal: 'From the requests portal' },
} as typeof common;

function Marks({ sources }: { sources: string[] }) {
  const sourceMark = useSourceMarks();
  return (
    <ul>
      {sources.map((source) => {
        const { label, mark } = sourceMark(source);
        return (
          <li key={source}>
            {mark}
            {label}
          </li>
        );
      })}
    </ul>
  );
}

it('names a source a saved filter holds by its key when no host or edition has it', () => {
  const sources = ['github', 'constructor', '__proto__', 'hasOwnProperty'];
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ common: editionCommon }} timeZone="UTC">
      <Marks sources={sources} />
    </NextIntlClientProvider>,
  );
  const dom = new JSDOM(html);
  try {
    const items = [...dom.window.document.querySelectorAll('li')];
    assert.deepEqual(
      items.map((item) => item.textContent),
      ['From GitHub', 'constructor', '__proto__', 'hasOwnProperty'],
    );
    assert.deepEqual(
      items.map((item) => item.querySelector('[role="img"]') !== null),
      [true, false, false, false],
    );
  } finally {
    dom.window.close();
  }
});
