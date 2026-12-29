// How many rows a tab holds, beside its label. Nothing for none.
export default function TabCount({ count }: { count: number | undefined }) {
  if (!count) return null;
  return <span className="text-xs font-normal text-muted-foreground tabular-nums">{count}</span>;
}
