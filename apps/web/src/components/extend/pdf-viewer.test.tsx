import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import common from '../../../messages/en/common.json';
import { PDFViewer } from './pdf-viewer';

// A server render never loads the engine, so the viewer shows its frame with the toolbar.
const html = renderToStaticMarkup(
  <NextIntlClientProvider locale="en" messages={{ common }} timeZone="UTC">
    <PDFViewer src="/media/attachments/1/raw" />
  </NextIntlClientProvider>,
);

function iconOf(label: string) {
  const button = new RegExp(`<button[^>]*aria-label="${label}"[^>]*>(.*?)</button>`).exec(html);
  assert.ok(button, label);
  return /<svg[^>]*class="([^"]*)"/.exec(button[1]!)?.[1] ?? '';
}

describe('PDFViewer rotate buttons', () => {
  it('draws each arrow in the direction its button turns the page', () => {
    const counterclockwise = iconOf(common.documentViewer.rotateCounterclockwise);
    const clockwise = iconOf(common.documentViewer.rotateClockwise);
    assert.match(counterclockwise, /\blucide-rotate-ccw\b/);
    assert.match(clockwise, /\blucide-rotate-cw\b/);
    assert.doesNotMatch(`${counterclockwise} ${clockwise}`, /scale-x/);
  });
});
