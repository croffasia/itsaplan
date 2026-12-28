import { forwardRef, useImperativeHandle } from 'react';
import type { IconHandle } from '@animateicons/react';
import type { LucideIcon } from 'lucide-react';
import type { AnimatedIcon } from '@/lib/animatedIcon';

const still = new WeakMap<LucideIcon, AnimatedIcon>();

// A lucide icon in a menu row, for a section that has no animated icon. It does not move.
// One wrapper per icon, so a row keeps the same component between renders.
export function stillMenuIcon(Icon: LucideIcon): AnimatedIcon {
  let wrapped = still.get(Icon);
  if (!wrapped) {
    wrapped = forwardRef<IconHandle, { className?: string; size?: number }>(function StillMenuIcon(
      { className, size },
      ref,
    ) {
      useImperativeHandle(ref, () => ({ startAnimation() {}, stopAnimation() {} }), []);
      return <Icon className={className} size={size} />;
    });
    still.set(Icon, wrapped);
  }
  return wrapped;
}
