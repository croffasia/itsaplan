import Image from 'next/image';
import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CARD_COVER_HEIGHT } from '../../context/useImagePreview';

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
      style={thumbnail ? undefined : { height: CARD_COVER_HEIGHT }}
      className={cn(
        'pointer-events-none relative flex shrink-0 items-center justify-center overflow-hidden bg-muted text-subtle-foreground',
        thumbnail ? 'size-6 rounded' : '-mx-3 -mt-3 mb-3 rounded-t-md border-b',
      )}
    >
      {failed ? (
        <ImageOff className="size-4" />
      ) : (
        <>
          {!thumbnail && (
            <Image
              width={32}
              height={32}
              src={src}
              alt=""
              unoptimized
              draggable={false}
              className="absolute inset-0 size-full scale-125 object-cover blur-lg"
            />
          )}
          <Image
            fill
            src={src}
            alt=""
            unoptimized
            draggable={false}
            onError={() => setFailed(true)}
            className={thumbnail ? 'object-cover' : 'object-contain'}
          />
        </>
      )}
    </span>
  );
}
