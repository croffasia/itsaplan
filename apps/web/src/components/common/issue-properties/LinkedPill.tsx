import { type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// One pill in two parts: the pill changes the value, the arrow opens the page of what it
// holds. With no `href` it is the pill alone, in the same wrapper: a pill mounted again on
// its first value would reopen the list it was picked from.
export default function LinkedPill({
  href,
  label,
  children,
}: {
  href: string | null;
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 items-center *:min-w-0',
        href && '[&_button]:rounded-e-none [&_button]:border-e-0 [&_button]:pe-2',
      )}
    >
      {children}
      {href && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              href={href}
              aria-label={label}
              data-pill
              className="flex h-7 shrink-0 items-center rounded-e-full border ps-1.5 pe-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ArrowUpRight className="size-3.5" />
            </Link>
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}
