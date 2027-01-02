import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import AttachmentThumb from './AttachmentThumb';

const imgSrc = (contentType: string) =>
  renderToStaticMarkup(
    <AttachmentThumb
      attachment={{ url: '/media/attachments/abc/raw', contentType, filename: 'logo' }}
    />,
  ).match(/<img[^>]* src="([^"]+)"/)?.[1];

describe('AttachmentThumb', () => {
  // Attachments can require the browser's session cookie, which the image optimizer
  // does not forward (and the optimizer refuses SVG too).
  it('loads attachment thumbnails directly from their URL rather than through the image optimizer', () => {
    assert.equal(imgSrc('image/svg+xml'), '/media/attachments/abc/raw');
    assert.equal(imgSrc('image/svg+xml; charset=utf-8'), '/media/attachments/abc/raw');
    assert.equal(imgSrc('image/png'), '/media/attachments/abc/raw');
  });
});
