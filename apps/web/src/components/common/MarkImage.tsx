'use client';

import { useState } from 'react';
import Image from 'next/image';
import { mediaUrl } from '@/lib/api/core/media';

// An uploaded avatar over the mark it fills. The mark keeps its initial beneath, which shows
// while the image loads and when it fails.
export default function MarkImage({ image }: { image: string }) {
  // The url that failed, not a flag: a new upload must be tried again.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === image) return null;
  return (
    <Image
      src={mediaUrl(image)}
      alt=""
      fill
      sizes="64px"
      // A mark remounts with its page, as on a switch of workspace. Lazy, its cached image
      // waits a frame and the initial beneath flashes.
      loading="eager"
      draggable={false}
      className="object-cover"
      onError={() => setFailedSrc(image)}
    />
  );
}
