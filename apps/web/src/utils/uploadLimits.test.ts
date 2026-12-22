import assert from 'node:assert/strict';
import { it } from 'node:test';
import { attachmentError, isHtmlAttachment } from './uploadLimits';

it('checks the HTML media type against the instance limits independently of charset', () => {
  const file = new File(['<p>Preview</p>'], 'demo.html', { type: 'text/html;charset=utf-8' });
  const limits = {
    maxAttachmentMb: 10,
    maxAvatarMb: 1,
    projectQuotaMb: 0,
    attachmentMimeTypes: ['text/html'],
  };
  assert.equal(attachmentError(file, limits), null);
  assert.ok(attachmentError(file, { ...limits, attachmentMimeTypes: ['text/plain'] }));
});

it('offers an interactive preview only for HTML attachments with matching names', () => {
  const file = { filename: 'demo.HTM', contentType: 'text/html; charset=UTF-8' };
  assert.ok(isHtmlAttachment(file));
  assert.ok(!isHtmlAttachment({ ...file, filename: 'demo.html.txt' }));
  assert.ok(!isHtmlAttachment({ ...file, contentType: 'text/plain' }));
});
