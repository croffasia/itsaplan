// How many rows a tab of the home page holds, beside its label. Nothing for none.
export default function HomeTabCount({ count }: { count: number | undefined }) {
  if (!count) return null;
  return <span className="text-xs font-normal text-muted-foreground tabular-nums">{count}</span>;
}
