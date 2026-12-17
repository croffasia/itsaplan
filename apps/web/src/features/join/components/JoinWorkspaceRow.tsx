'use client';

import type { ReactNode } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import WorkspaceMark from '@/components/common/WorkspaceMark';

// A workspace in the start list. Without onCheckedChange its box only shows a state: the
// workspace's invitations decide it, or the request already went.
export default function JoinWorkspaceRow({
  name,
  color,
  image,
  checked,
  label,
  status,
  disabled,
  onCheckedChange,
  children,
}: {
  name: string;
  color: string | null;
  image: string | null;
  checked: boolean;
  label: string;
  status?: string;
  disabled?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  children?: ReactNode;
}) {
  const content = (
    <>
      <Checkbox
        checked={checked}
        disabled={disabled || !onCheckedChange}
        onCheckedChange={(value) => onCheckedChange?.(value === true)}
        aria-label={label}
      />
      <WorkspaceMark name={name} color={color} image={image} className="size-8 text-[13px]" />
      <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
      {status && <span className="shrink-0 text-[13px] text-muted-foreground">{status}</span>}
    </>
  );

  return (
    <li className="border-t py-2 first:border-t-0">
      {onCheckedChange ? (
        <label className="-mx-2 flex h-10 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-accent/40">
          {content}
        </label>
      ) : (
        <div className="flex h-10 items-center gap-3">{content}</div>
      )}
      {children}
    </li>
  );
}
