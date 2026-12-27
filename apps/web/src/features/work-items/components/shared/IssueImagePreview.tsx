import Image from 'next/image';
import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export function IssueImagePreview({
  src,
  thumbnail = false,
}: {
  src: string;
  thumbnail?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none relative flex shrink-0 items-center justify-center overflow-hidden bg-muted text-subtle-foreground',
        thumbnail ? 'size-6 rounded' : 'mb-2.5 h-24 w-full rounded-md',
      )}
    >
      {failed ? (
        <ImageOff className="size-4" />
      ) : (
        <Image
          fill
          sizes={thumbnail ? '24px' : '320px'}
          src={src}
          alt=""
          draggable={false}
          onError={() => setFailed(true)}
          className="object-cover"
        />
      )}
    </span>
  );
}
