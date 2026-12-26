import type { ComponentProps } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';

// For the list a DialogPlaceButton opens. On a phone a long name takes several lines in it, as the
// header cuts the name there.
export const PLACE_LIST_CLASS =
  'w-96 max-w-(--radix-popover-content-available-width) max-md:[&_[cmdk-item]>span]:whitespace-normal';

// The trigger of a picker in a dialog's header: the place something new is created in. A screen
// reader hears `label`, then the place.
export default function DialogPlaceButton({
  label,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, 'variant' | 'size' | 'className'> & { label: string }) {
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className="-ms-2 min-w-0 shrink gap-2 px-2 font-normal has-[>svg]:px-2"
      {...props}
    >
      <span className="sr-only">{label}</span>
      {children}
      <ChevronDown className="size-3.5 text-muted-foreground" />
    </Button>
  );
}
