import type { ComponentProps } from 'react';
import { useIconHover } from '@animateicons/react';
import type { AnimatedIcon } from '@/lib/animatedIcon';
import { Button } from '@/components/ui/button';

// A button of the Notes pages led by its icon, which plays while the button is hovered.
export default function NotesActionButton({
  icon: Icon,
  children,
  ...props
}: { icon: AnimatedIcon } & ComponentProps<typeof Button>) {
  const { ref, triggerProps } = useIconHover();
  return (
    <Button {...props} {...triggerProps}>
      <Icon ref={ref} size={16} />
      {children}
    </Button>
  );
}
