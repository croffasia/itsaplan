// Plain-text matching for a "KEY-123"-style cross-reference (Plane's own issue
// identifier shape). Source-independent and dependency-free like canonical.ts and
// plane-adapter.ts's pure functions, so this is unit-tested directly, without a
// database: see import-worker.ts's Rewrite phase for how it resolves what these
// find into itsaplan's own issue ids.

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Skip the whole URL, stopping at a Markdown link's closing parenthesis.
function* crossReferences(text: string, sourceProjectKey: string) {
  const pattern = new RegExp(
    String.raw`(?i:https?)://[^\s<>()]*|(?<!/)\b${escapeRegExp(sourceProjectKey)}-(\d+)\b`,
    'g',
  );
  for (let match; (match = pattern.exec(text));) {
    if (match[1]) {
      yield match;
      continue;
    }
    let depth = 0;
    while (pattern.lastIndex < text.length) {
      const char = text[pattern.lastIndex]!;
      if (/[\s<>]/.test(char) || (char === ')' && !depth)) break;
      if (char === '(') depth++;
      if (char === ')') depth--;
      pattern.lastIndex++;
    }
  }
}

export interface CrossReferenceMatch {
  reference: string; // The whole match, e.g. "ROOMS-524".
  sequenceId: string; // The captured number, e.g. "524".
}

// Every distinct mention of sourceProjectKey in text, first-seen order. Word
// boundaries on both ends mean "XROOMS-524" and "ROOMS-524X" do not match.
export function extractCrossReferences(
  text: string,
  sourceProjectKey: string,
): CrossReferenceMatch[] {
  const seen = new Map<string, CrossReferenceMatch>();
  for (const match of crossReferences(text, sourceProjectKey)) {
    const [reference, sequenceId] = match;
    if (sequenceId && !seen.has(reference)) seen.set(reference, { reference, sequenceId });
  }
  return [...seen.values()];
}

// Substitutes every mention with its resolved replacement; one with no entry in
// `replacements` (unresolved - outside the imported set) is left exactly as-is.
export function applyCrossReferenceReplacements(
  text: string,
  sourceProjectKey: string,
  replacements: Map<string, string>,
): string {
  if (replacements.size === 0) return text;
  let result = '';
  let start = 0;
  for (const match of crossReferences(text, sourceProjectKey)) {
    const next = replacements.get(match[0]);
    if (next === undefined) continue;
    result += text.slice(start, match.index) + next;
    start = match.index + match[0].length;
  }
  return result + text.slice(start);
}
