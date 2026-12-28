// A row that heads the rows after it and stays at the top while they scroll: a group's header, or
// at level 1 a sub-group's, which stays under its group's. `gap` is the empty room at its top,
// which scrolls away.
export interface PinnedRow {
  level: 0 | 1;
  gap: number;
}

type Rows = readonly (PinnedRow | null)[];

// The headers over the row at `index`, itself included, the group's first.
export function headersOver(rows: Rows, index: number): number[] {
  const found: number[] = [];
  for (let i = index; i >= 0; i--) {
    const level = rows[i]?.level;
    if (level === undefined || (level === 1 && found.length > 0)) continue;
    found.unshift(i);
    if (level === 0) break;
  }
  return found;
}

// The index after the last row under the header at `index`.
export function sectionEnd(rows: Rows, index: number): number {
  const level = rows[index]!.level;
  for (let i = index + 1; i < rows.length; i++) {
    const next = rows[i];
    if (next && next.level <= level) return i;
  }
  return rows.length;
}
