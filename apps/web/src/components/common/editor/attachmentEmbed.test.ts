import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attachmentHtml, canEmbed, resolvePendingEmbeds } from './attachmentEmbed';

test('a shared file name stays literal when inserted in the description', () => {
  const file = {
    url: 'blob:file',
    filename: 'May & June <final> "A".pdf',
    contentType: 'application/pdf',
  };
  assert.equal(
    attachmentHtml(file),
    '<a href="blob:file">May &amp; June &lt;final&gt; &quot;A&quot;.pdf</a>',
  );
  assert.equal(
    attachmentHtml({ ...file, filename: '3" print.jpg', contentType: 'image/jpeg' }),
    '<img src="blob:file" alt="3&quot; print.jpg">',
  );
});

test('a file without its stored address goes into the text only as an image or a video', () => {
  const file = { url: 'blob:file', filename: 'a', contentType: 'application/pdf' };
  assert.equal(canEmbed(file), false);
  assert.equal(canEmbed({ ...file, url: '/media/1/raw' }), true);
  assert.equal(canEmbed({ ...file, contentType: 'image/png' }), true);
  assert.equal(canEmbed({ ...file, contentType: 'video/mp4' }), true);
});

test('the create request omits pending embeds but retains text and stored attachments', () => {
  const draft = `Read [report](blob:file).
<img src="blob:photo" width="200"><video src="blob:clip" controls></video>
![stored](/media/1/raw)`;
  assert.equal(
    resolvePendingEmbeds(draft, ['blob:photo', 'blob:file', 'blob:clip']),
    'Read .\n\n![stored](/media/1/raw)',
  );
});

test('stripping a failed embed respects escaped brackets and adjacent text', () => {
  const draft = String.raw`Notes [open ![shot\[1\].png](blob:photo "image")![other](blob:photo).`;
  assert.equal(resolvePendingEmbeds(draft, ['blob:photo'], new Map()), 'Notes [open .');
});

test('only successful uploads restore embeds from the original draft', () => {
  const draft = String.raw`![shot\[1\].png](blob:photo)[report](blob:file)
![old](blob:removed)<img src="blob:photo" width="200">`;
  const uploaded = new Map([['blob:photo', '/media/2/raw']]);
  assert.equal(
    resolvePendingEmbeds(draft, ['blob:photo', 'blob:file', 'blob:removed'], uploaded),
    String.raw`![shot\[1\].png](/media/2/raw)
<img src="/media/2/raw" width="200">`,
  );
});

test('removes a sized image even when the file name contains a greater-than sign', () => {
  const draft = 'A<img src="blob:photo" alt="a>b.png" width="200">B';
  assert.equal(resolvePendingEmbeds(draft, ['blob:photo']), 'AB');
});
