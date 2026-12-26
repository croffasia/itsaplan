export type TextFieldType = 'text' | 'number' | 'url';

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    // Chrome turns a space in the host into %20 instead of refusing the address.
    return /^https?:$/.test(url.protocol) && !url.hostname.includes('%');
  } catch {
    return false;
  }
}

// The value typed text stands for in a custom field: null when it is empty, undefined when
// the field cannot hold it. A link typed without a scheme is read as https, since the API
// accepts only absolute http(s) addresses.
export function parseFieldText(
  type: TextFieldType,
  typed: string,
): string | number | null | undefined {
  const text = typed.trim();
  if (text === '') return null;
  if (type === 'number') return Number.isFinite(Number(text)) ? Number(text) : undefined;
  if (type === 'text') return text;
  if (/^https?:\/\//i.test(text)) return isHttpUrl(text) ? text : undefined;
  // Another scheme, such as slack:// or a mistyped htps://. A host with a port is not one.
  if (/^[a-z][a-z\d+.-]*:\//i.test(text)) return undefined;
  const url = `https://${text}`;
  // An email address reads as a link with a user name in it.
  return isHttpUrl(url) && !new URL(url).username ? url : undefined;
}
