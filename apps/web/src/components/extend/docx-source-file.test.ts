import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { loadDocxFile } from './docx-source-file';

// The extension check @extend-ai/react-docx makes in importDocxFile before it reads the file.
const WORD_EXTENSION = /\.(?:doc|dot)[xm]?$/i;

const realFetch = globalThis.fetch;

function serve(type: string) {
  globalThis.fetch = (async () =>
    new Response(new Blob(['PK'], { type }), { status: 200 })) as unknown as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('loadDocxFile', () => {
  it('names an attachment with no Word extension so the viewer accepts it', async () => {
    serve('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const file = await loadDocxFile('/media/attachments/1/raw', 'Quarterly report');
    assert.match(file.name, WORD_EXTENSION);
    assert.equal(file.name, 'Quarterly report.docx');
  });

  it('keeps the name of a file that has one', async () => {
    serve('application/msword');
    const file = await loadDocxFile('/media/attachments/2/raw', 'notes.DOC');
    assert.equal(file.name, 'notes.DOC');
  });
});
