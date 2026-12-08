import { cn } from '@/lib/utils';

// How much of a limit is spent. The track runs to 100%; a spent limit fills it in red.
export default function BudgetBar({ spent, limit }: { spent: number; limit: number }) {
  const share = limit > 0 ? Math.min(spent / limit, 1) : 1;
  return (
    <div dir="ltr" className="h-2 w-full rounded-full bg-muted">
      <div
        className={cn(
          'h-full rounded-full',
          spent >= limit ? 'bg-destructive' : share >= 0.8 ? 'bg-amber-500' : 'bg-primary',
        )}
        style={{ width: `${share * 100}%` }}
      />
    </div>
  );
}
