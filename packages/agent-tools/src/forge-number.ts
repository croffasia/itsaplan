// A URL also identifies the repository. Check it before using the number with the
// separate destination arguments, even for a read that could inform a later write.
export function forgeNumber(
  raw: unknown,
  target: {
    label: string;
    baseUrl: string;
    path: string[];
    kinds: string[];
    prefix?: '#' | '!';
  },
): number {
  const value = String(raw ?? '').trim();
  const invalid = `The reference is not a ${target.label} number or URL.`;
  const bare = target.prefix === '!' ? /^!?(\d+)$/ : /^#?(\d+)$/;
  let digits = bare.exec(value)?.[1];
  if (!digits) {
    const url = URL.parse(value);
    if (!url || !/^https?:\/\//i.test(value) || url.username || url.password)
      throw new Error(invalid);

    const base = new URL(target.baseUrl);
    const root = base.pathname.replace(/\/+$/, '') + '/';
    const mismatch = `The ${target.label} URL does not match the configured instance or repository. Check the destination before retrying.`;
    if (url.origin !== base.origin || !url.pathname.startsWith(root)) throw new Error(mismatch);

    const parts = url.pathname.slice(root.length).split('/');
    for (const [i, segment] of target.path.entries()) {
      if (!segment || !parts[i] || /[/\\]/.test(segment)) throw new Error(mismatch);
      let actual: string;
      try {
        actual = decodeURIComponent(parts[i]);
      } catch {
        throw new Error(invalid);
      }
      if (actual.toLowerCase() !== segment.toLowerCase()) throw new Error(mismatch);
    }
    const index = target.path.length;
    if (!target.kinds.includes(parts[index])) throw new Error(invalid);
    digits = parts[index + 1];
  }

  const number = Number(digits);
  if (!/^\d+$/.test(digits) || !Number.isSafeInteger(number)) throw new Error(invalid);
  return number;
}
