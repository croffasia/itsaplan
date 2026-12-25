import type { LucideIcon } from 'lucide-react';

// The tile before a channel's name: what sends requests to it.
export default function SettingsFormsMark({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
      <Icon className="size-4" />
    </span>
  );
}
