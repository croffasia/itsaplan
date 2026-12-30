import type { ReactNode } from 'react';
import Link from 'next/link';
import type { StateType } from '@/lib/api/endpoints/columns';
import { useAccountPreferences } from '@/services/preferences.service';
import { cn } from '@/lib/utils';
import StateIcon from '@/components/common/StateIcon';

// One issue of a home list: its state, key and title, and what the list says of it, in a
// column `wide` enough for a sentence on the "For you" tab. A click follows the account's
// issue open mode; a modified click keeps the link's own new tab or window.
export default function HomeIssueRow({
  href,
  stateType,
  color,
  identifier,
  title,
  meta,
  danger = false,
  wide = false,
  onOpen,
  onOpenPanel,
}: {
  href: string;
  stateType: StateType;
  color: string;
  identifier: string;
  title: string;
  meta: ReactNode;
  danger?: boolean;
  wide?: boolean;
  onOpen?: () => void;
  onOpenPanel: () => void;
}) {
  const { issueOpenMode } = useAccountPreferences();
  return (
    <Link
      href={href}
      onClick={(e) => {
        onOpen?.();
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || issueOpenMode === 'page') return;
        // Handled here, so the open panel reads it as a switch, not a click outside.
        e.preventDefault();
        onOpenPanel();
      }}
      className="flex h-10 items-center gap-3 rounded-lg px-3 text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
    >
      <StateIcon
        stateType={stateType}
        color={color}
        className="size-3.5 shrink-0 text-muted-foreground"
      />
      <span dir="ltr" className="w-16 shrink-0 truncate font-mono text-xs text-muted-foreground">
        {identifier}
      </span>
      <span dir="auto" className="min-w-0 flex-1 truncate font-medium">
        {title}
      </span>
      <span
        className={cn(
          'shrink-0 truncate text-end text-xs text-muted-foreground',
          wide ? 'w-36' : 'w-18',
          danger && 'text-destructive',
        )}
      >
        {meta}
      </span>
    </Link>
  );
}
