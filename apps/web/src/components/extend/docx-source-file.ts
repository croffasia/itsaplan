export const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function ensureDocxExtension(fileName: string) {
  return /\.docx?$/i.test(fileName) ? fileName : `${fileName}.docx`;
}

// The viewer refuses a file whose name has no Word extension before it reads a byte, and an
// attachment whose name has no known extension opens here by its content type.
export async function loadDocxFile(url: string, displayFileName: string): Promise<File> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch DOCX (${response.status})`);
  }
  const blob = await response.blob();
  return new File([blob], ensureDocxExtension(displayFileName), {
    type: blob.type || DOCX_MIME_TYPE,
  });
}
