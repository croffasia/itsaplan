import type { ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';
import { coverGradient } from '../utils/documentCover';

// A page cover: a gallery gradient, or an image cropped to the part `position` keeps in view.
export default function DocumentCover({
  cover,
  position,
  imageRef,
  className,
  children,
}: {
  cover: string;
  position: number;
  imageRef?: Ref<HTMLImageElement>;
  className?: string;
  children?: ReactNode;
}) {
  const gradient = coverGradient(cover);

  return (
    <div
      className={cn('relative w-full shrink-0 overflow-hidden bg-muted', className)}
      style={gradient ? { backgroundImage: gradient } : undefined}
    >
      {!gradient && (
        // eslint-disable-next-line @next/next/no-img-element -- private media uses the session-gated proxy.
        <img
          ref={imageRef}
          src={cover}
          alt=""
          draggable={false}
          className="size-full object-cover select-none"
          style={{ objectPosition: `50% ${position}%` }}
        />
      )}
      {children}
    </div>
  );
}
