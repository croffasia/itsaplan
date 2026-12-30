import { fileExtension } from '@/components/common/attachments/attachmentPreviewKind';
import type { Embeddable } from '@/components/common/editor/attachmentEmbed';

// Extensions OnlyOffice Document Server can open for edit. Keep in sync with
// apps/api/src/modules/onlyoffice/document-type.ts.
const ONLYOFFICE_EXTENSIONS = new Set([
  'docx',
  'doc',
  'odt',
  'rtf',
  'txt',
  'xlsx',
  'xls',
  'xlsm',
  'ods',
  'csv',
  'pptx',
  'ppt',
  'odp',
]);

export function isOnlyOfficeEditable(attachment: Embeddable): boolean {
  return ONLYOFFICE_EXTENSIONS.has(fileExtension(attachment.filename));
}
