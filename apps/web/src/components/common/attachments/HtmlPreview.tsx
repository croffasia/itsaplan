'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CodeXml, Download, Maximize2, Minimize2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { htmlPreviewSource, isPreviewPath } from './htmlPreviewSource';

export function HtmlPreview({ url, filename }: { url: string; filename: string }) {
  const t = useTranslations('common');
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const element = panel.current;
    if (!element || !open) return;
    const update = () => setFullscreen(document.fullscreenElement === element);
    element.addEventListener('fullscreenchange', update);
    return () => element.removeEventListener('fullscreenchange', update);
  }, [open]);
  const { data, isError, isPending } = useQuery({
    queryKey: ['html-preview', url, filename],
    enabled: open,
    queryFn: ({ signal }) => htmlPreviewSource(url, filename, signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (!isPreviewPath(url)) return null;
  const expandLabel = t(fullscreen ? 'exitFullscreen' : 'fullscreen');
  const error = isError ? 'failed' : data?.error;

  return (
    <div
      ref={panel}
      contentEditable={false}
      className="not-prose flex min-w-0 flex-col overflow-hidden rounded-lg border bg-background"
    >
      <div className="flex items-center gap-2 px-3 py-2">
        <CodeXml className="size-4 shrink-0 text-muted-foreground" />
        <span dir="auto" className="min-w-0 flex-1 truncate text-sm font-medium">
          {filename}
        </span>
        {!open && (
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
            {t('editor.previewNamedLink', { name: 'HTML' })}
          </Button>
        )}
        {open && data?.source && document.fullscreenEnabled && (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            title={expandLabel}
            aria-label={expandLabel}
            onClick={() =>
              fullscreen ? document.exitFullscreen() : panel.current?.requestFullscreen()
            }
          >
            {fullscreen ? <Minimize2 /> : <Maximize2 />}
          </Button>
        )}
        <Button asChild size="icon-sm" variant="ghost">
          <a
            href={url}
            download={filename}
            title={t('attachmentPreview.download')}
            aria-label={t('attachmentPreview.download')}
          >
            <Download />
          </a>
        </Button>
        {open && (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t('close')}
            onClick={() => {
              if (fullscreen) void document.exitFullscreen();
              setFullscreen(false);
              setOpen(false);
            }}
          >
            <X />
          </Button>
        )}
      </div>
      <p className="m-0 border-t px-3 py-2 text-sm">{t('attachmentPreview.htmlWarning')}</p>
      {open && (isPending || error) && (
        <p className="border-t p-4 text-sm text-muted-foreground" role="status">
          {error ? t(`attachmentPreview.${error}`) : t('loading')}
        </p>
      )}
      {open && data?.source && (
        <div
          className={
            fullscreen ? 'min-h-0 flex-1' : 'h-[60vh] min-h-56 resize-y overflow-hidden border-t'
          }
        >
          <iframe
            title={filename}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={data.source}
            className="block size-full bg-white"
          />
        </div>
      )}
    </div>
  );
}
