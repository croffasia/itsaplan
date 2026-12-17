import { Skeleton } from '@/components/ui/skeleton';

const SKELETON_WIDTHS = ['70%', '88%', '62%', '80%', '54%', '74%', '66%'];

export default function DocumentsRailLoading() {
  return (
    <div className="flex flex-col gap-2 p-2" aria-hidden>
      {SKELETON_WIDTHS.map((width) => (
        <Skeleton key={width} className="h-5 rounded-md" style={{ width }} />
      ))}
    </div>
  );
}
