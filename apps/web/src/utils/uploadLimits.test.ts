import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { uploadEach } from './uploadLimits';

const asList = (files: File[]) => files as unknown as FileList;

describe('uploadEach', () => {
  it('sends the files after one the server refuses and returns its reason', async () => {
    const sent: string[] = [];
    const files = ['a.txt', 'b.txt', 'c.txt'].map((name) => new File(['x'], name));
    const error = await uploadEach(
      asList(files),
      undefined,
      async (file) => {
        sent.push(file.name);
        if (file.name === 'b.txt') throw new Error('Storage quota exceeded');
      },
      'Upload failed',
    );
    assert.deepEqual(sent, ['a.txt', 'b.txt', 'c.txt']);
    assert.equal(error, 'Storage quota exceeded');
  });

  it('skips a file over the size limit without sending it', async () => {
    const sent: string[] = [];
    const big = new File([new Uint8Array(2 * 1024 * 1024)], 'big.bin');
    const small = new File(['x'], 'small.txt');
    const error = await uploadEach(
      asList([big, small]),
      { maxAttachmentMb: 1, maxAvatarMb: 1, attachmentMimeTypes: [], projectQuotaMb: 0 },
      async (file) => void sent.push(file.name),
      'Upload failed',
    );
    assert.deepEqual(sent, ['small.txt']);
    assert.equal(error, '"big.bin" exceeds the 1 MB limit');
  });
});
