import { Badge } from '@/components/ui/badge';

// How many issues a drag carries, on the corner of its overlay. Nothing for a
// single issue. Needs a positioned ancestor.
export function DragCountBadge({ count }: { count: number }) {
  if (count < 2) return null;
  return <Badge className="absolute -end-2 -top-2 rounded-full shadow">{count}</Badge>;
}
