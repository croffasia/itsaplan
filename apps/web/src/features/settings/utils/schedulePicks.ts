// What a new schedule has picked among `items`, or the first of them while it has picked none of
// them, as before its project's arrive or once another project is picked. An edited schedule keeps
// its own.
export function ownOrFirst(picked: string, items: { id: number }[], editing: boolean): string {
  if (editing || items.some((item) => String(item.id) === picked)) return picked;
  return String(items[0]?.id ?? '');
}
