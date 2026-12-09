'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import type { DocumentFileAttributes } from '@repo/editor';
import { Download, Eye, FileIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import AttachmentViewer from '@/components/common/attachments/AttachmentViewer';
import { attachmentPreviewKind } from '@/components/common/attachments/attachmentPreviewKind';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatSize } from '@/utils/fileSize';

const PdfViewer = dynamic(() => import('@/components/extend/pdf-viewer').then((m) => m.PDFViewer), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

// A file on the page. A PDF, a video or an audio file plays in the page; any other file
// the attachment viewer can open is previewed in a dialog, the rest downloads.
export default function DocumentFileBlock({ node, selected }: NodeViewProps) {
  const t = useTranslations('documents.file');
  const [viewing, setViewing] = useState(false);
  const { src, name, size, contentType } = node.attrs as DocumentFileAttributes;
  const filename = name || src;
  const attachment = {
    id: src,
    url: src,
    filename,
    contentType: contentType ?? '',
    sizeBytes: size ?? 0,
    createdAt: '',
  };
  const kind = attachmentPreviewKind(attachment);
  const audio = attachment.contentType.startsWith('audio/');
  // Only the page's own files take the flag; an outside URL is linked as written.
  const downloadHref = src.startsWith('/') ? `${src}?download=1` : src;

  return (
    <NodeViewWrapper
      className={cn(
        'my-3 overflow-hidden rounded-lg border bg-card text-[13px] leading-normal',
        selected && 'ring-2 ring-ring',
      )}
      data-drag-handle
    >
      <div contentEditable={false} className="flex items-center gap-2.5 p-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
          <FileIcon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium" dir="auto">
            {filename}
          </span>
          {size != null && (
            <span className="block text-xs text-muted-foreground tabular-nums">
              {formatSize(size)}
            </span>
          )}
        </span>
        {kind && kind !== 'video' && kind !== 'pdf' && (
          <button
            type="button"
            className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label={t('preview')}
            title={t('preview')}
            onClick={() => setViewing(true)}
          >
            <Eye className="size-4" />
          </button>
        )}
        <a
          href={downloadHref}
          download={filename}
          className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label={t('download')}
          title={t('download')}
        >
          <Download className="size-4" />
        </a>
      </div>
      {kind === 'pdf' && (
        <div contentEditable={false} dir="ltr" data-file-control className="h-[480px] border-t">
          <PdfViewer src={src} fileName={filename} showUpload={false} className="h-full w-full" />
        </div>
      )}
      {kind === 'video' && (
        <video
          contentEditable={false}
          src={src}
          controls
          preload="metadata"
          className="block max-h-[480px] w-full border-t bg-black"
        />
      )}
      {audio && (
        <audio
          contentEditable={false}
          src={src}
          controls
          preload="metadata"
          className="block w-full border-t p-2"
        />
      )}
      {viewing && <AttachmentViewer attachment={attachment} onClose={() => setViewing(false)} />}
    </NodeViewWrapper>
  );
}
