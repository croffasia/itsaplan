import Image from 'next/image';
import { FileIcon } from 'lucide-react';
import { isImage, isVideo, type Embeddable } from '@/components/common/editor/attachmentEmbed';

// An attachment's leading thumbnail: images and videos preview themselves,
// every other type falls back to a generic file glyph.
export default function AttachmentThumb({
  attachment,
  sizes = '40px',
}: {
  attachment: Embeddable;
  // Kept for callers that size the slot; attachment images load unoptimized directly
  // from /media so the browser sends its session cookie.
  sizes?: string;
}) {
  if (isImage(attachment))
    return (
      <Image
        src={attachment.url}
        alt={attachment.filename}
        fill
        sizes={sizes}
        unoptimized
        draggable={false}
        className="object-cover"
      />
    );
  if (isVideo(attachment))
    return (
      <video
        src={attachment.url}
        className="absolute inset-0 size-full object-cover"
        muted
        draggable={false}
      />
    );
  return <FileIcon className="text-muted-foreground" />;
}
