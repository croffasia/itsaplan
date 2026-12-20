// The paths where the example of a webhook event and a body it was sent differ in keys, nested
// objects and the first item of arrays included. A null or empty array on either side is not
// compared: the example may fill a field the sent body left empty, or the reverse.
export function exampleDrift(example: unknown, sent: unknown, path = ''): string[] {
  if (Array.isArray(example) && Array.isArray(sent)) {
    if (example.length === 0 || sent.length === 0) return [];
    return exampleDrift(example[0], sent[0], `${path}[0]`);
  }
  if (!isRecord(example) || !isRecord(sent)) return [];
  const keys = new Set([...Object.keys(example), ...Object.keys(sent)]);
  return [...keys].flatMap((key) => {
    const at = path ? `${path}.${key}` : key;
    if (!(key in example) || !(key in sent)) return [at];
    return exampleDrift(example[key], sent[key], at);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
