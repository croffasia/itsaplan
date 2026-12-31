export type OnlyOfficeDocumentType = 'word' | 'cell' | 'slide';

const BY_EXTENSION: Record<string, { documentType: OnlyOfficeDocumentType; fileType: string }> = {
  docx: { documentType: 'word', fileType: 'docx' },
  doc: { documentType: 'word', fileType: 'doc' },
  odt: { documentType: 'word', fileType: 'odt' },
  rtf: { documentType: 'word', fileType: 'rtf' },
  txt: { documentType: 'word', fileType: 'txt' },
  xlsx: { documentType: 'cell', fileType: 'xlsx' },
  xls: { documentType: 'cell', fileType: 'xls' },
  xlsm: { documentType: 'cell', fileType: 'xlsm' },
  ods: { documentType: 'cell', fileType: 'ods' },
  csv: { documentType: 'cell', fileType: 'csv' },
  pptx: { documentType: 'slide', fileType: 'pptx' },
  ppt: { documentType: 'slide', fileType: 'ppt' },
  odp: { documentType: 'slide', fileType: 'odp' },
};

export function onlyOfficeDocumentKind(
  filename: string,
): { documentType: OnlyOfficeDocumentType; fileType: string } | null {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return null;
  return BY_EXTENSION[filename.slice(dot + 1).toLowerCase()] ?? null;
}
