import type { ReactNode } from 'react';

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The text with every occurrence of each search word marked, case-insensitively. A
// server search returns no match positions, so the words are found here again.
export default function MarkedText({ text, words }: { text: string; words: string[] }) {
  const needles = words.filter(Boolean).map(escapeRegExp);
  if (!needles.length) return text;
  const parts = text.split(new RegExp(`(${needles.join('|')})`, 'gi'));
  return parts.map((part, i): ReactNode =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded-[2px] bg-primary/20 text-foreground">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
