// The issue_status rows an imported issue gets. Pure, so the Linear adapter's tests and
// import-store.ts share one reading of a source's history.

export interface ImportedStatusChange {
  // A missing column still marks when the previous stretch ended.
  columnId: number | null;
  enteredAt: string;
}

export interface StatusStretch {
  columnId: number | null;
  enteredAt: Date;
  // Null for the last stretch, which is still open.
  leftAt: Date | null;
}

// The stretches run from the issue's creation to now, never backwards in time. The last
// one is always the issue's current column, so the history ends where the issue is. With
// no usable history the issue spent its whole life in that one column.
export function statusStretches(
  createdAt: Date,
  currentColumnId: number,
  history: ImportedStatusChange[],
): StatusStretch[] {
  const entered: { columnId: number | null; enteredAt: Date }[] = [];
  let previous = createdAt;
  for (const change of history) {
    const at = new Date(change.enteredAt);
    if (Number.isNaN(at.getTime())) continue;
    // The first stretch starts at creation whatever the source says.
    const enteredAt = entered.length === 0 || at < previous ? previous : at;
    entered.push({ columnId: change.columnId, enteredAt });
    previous = enteredAt;
  }
  if (entered.length === 0)
    return [{ columnId: currentColumnId, enteredAt: createdAt, leftAt: null }];
  entered[entered.length - 1]!.columnId = currentColumnId;
  return entered.map((row, i) => ({ ...row, leftAt: entered[i + 1]?.enteredAt ?? null }));
}
