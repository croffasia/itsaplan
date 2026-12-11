import { cn } from '@/lib/utils';

// The text a thread is about, marked with the colour of its highlight on the page.
export default function DocumentCommentQuote({
  quote,
  orphaned = false,
}: {
  quote: string;
  orphaned?: boolean;
}) {
  return (
    <span className="flex gap-2.5">
      <span
        aria-hidden
        className={cn(
          'w-[3px] shrink-0 rounded-full',
          orphaned ? 'bg-muted-foreground/40' : 'bg-warning',
        )}
      />
      <span
        dir="auto"
        className={cn(
          'line-clamp-2 min-w-0 text-start text-[13px] leading-5 text-muted-foreground',
          orphaned && 'line-through decoration-input',
        )}
      >
        {quote}
      </span>
    </span>
  );
}
