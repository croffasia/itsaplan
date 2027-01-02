import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider, useTranslations } from 'next-intl';
import { loadMessages } from '@/i18n/messages';
import type { StorageSettings } from '@/lib/api/endpoints/settings';
import { attachmentError, attachmentLimitHint } from './uploadLimits';

const limits: StorageSettings = {
  maxAttachmentMb: 10,
  maxAvatarMb: 2,
  attachmentMimeTypes: ['image/*', 'application/pdf'],
  projectQuotaMb: 0,
};

function Texts({ files }: { files: File[] }) {
  const t = useTranslations('common.uploadLimits');
  return (
    <>
      <p>{attachmentLimitHint(limits, t)}</p>
      {files.map((file) => (
        <p key={file.name}>{attachmentError(file, limits, t)}</p>
      ))}
    </>
  );
}

describe('upload limits', () => {
  it("states the limit and refuses a file in the reader's language", async () => {
    const big = new File([new Uint8Array(11 * 1024 * 1024)], 'big.png', { type: 'image/png' });
    const zip = new File(['x'], 'notes.zip', { type: 'application/zip' });
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="es-ES" timeZone="UTC" messages={await loadMessages('es-ES')}>
        <Texts files={[big, zip]} />
      </NextIntlClientProvider>,
    );
    for (const text of [
      'Hasta 10 MB por archivo. Se aceptan: imágenes, PDF.',
      '«big.png» supera el límite de 10 MB',
      '«notes.zip» no es un tipo de archivo aceptado',
    ]) {
      assert.ok(html.includes(text), text);
    }
  });
});
