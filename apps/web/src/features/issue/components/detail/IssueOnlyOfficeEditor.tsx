'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { openAttachmentOnlyOffice } from '@/lib/api/endpoints/attachments';
import Modal from '@/components/common/overlay/Modal';
import { useMediaVersions } from '@/context/mediaVersions';
import { cn } from '@/lib/utils';
import { qk } from '@/services/queryKeys';

declare global {
  interface Window {
    DocsAPI?: {
      DocEditor: new (
        id: string,
        config: Record<string, unknown>,
      ) => { destroyEditor?: () => void };
    };
  }
}

function loadOnlyOfficeScript(src: string): Promise<void> {
  const existing = document.querySelector<HTMLScriptElement>(
    `script[data-onlyoffice-api="${src}"]`,
  );
  if (existing) {
    if (window.DocsAPI) return Promise.resolve();
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('script')), { once: true });
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.onlyofficeApi = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('script'));
    document.head.appendChild(script);
  });
}

// Fullscreen OnlyOffice Document Server editor for one issue attachment. Saves go
// through the api callback; closing only destroys the client editor.
export default function IssueOnlyOfficeEditor({
  issueId,
  publicId,
  filename,
  attachmentUrl,
  onClose,
}: {
  issueId: number;
  publicId: string;
  filename: string;
  // Same attachment URL as the list/preview; markReplaced busts the media cache
  // because saves keep publicId and path unchanged.
  attachmentUrl: string;
  onClose: () => void;
}) {
  const t = useTranslations('common.onlyOffice');
  const locale = useLocale();
  const qc = useQueryClient();
  const { markReplaced } = useMediaVersions();
  const editorId = useId().replace(/:/g, '');
  const editorRef = useRef<{ destroyEditor?: () => void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fullscreen, setFullscreen] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const session = await openAttachmentOnlyOffice(publicId, {
          mode: 'edit',
          lang: locale,
        });
        if (cancelled) return;
        await loadOnlyOfficeScript(session.apiScriptUrl);
        if (cancelled) return;
        if (!window.DocsAPI) throw new Error('DocsAPI missing');
        editorRef.current = new window.DocsAPI.DocEditor(editorId, {
          ...session.config,
          width: '100%',
          height: '100%',
          events: {
            onError: () => {
              if (!cancelled) setError(t('failed'));
            },
          },
        });
        setLoading(false);
      } catch {
        if (!cancelled) {
          setError(t('failed'));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      editorRef.current?.destroyEditor?.();
      editorRef.current = null;
      markReplaced(attachmentUrl);
      void qc.invalidateQueries({ queryKey: qk.attachments(issueId) });
    };
  }, [attachmentUrl, editorId, issueId, locale, markReplaced, publicId, qc, t]);

  return (
    <Modal
      title={filename}
      onClose={onClose}
      wide="2xl"
      scope={null}
      fullscreen={fullscreen}
      onToggleFullscreen={() => setFullscreen((value) => !value)}
    >
      <div
        className={cn(
          'relative w-full overflow-hidden bg-background',
          fullscreen ? 'min-h-0 flex-1' : 'h-[min(80vh,720px)]',
        )}
      >
        {loading && !error && (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            {t('loading')}
          </p>
        )}
        {error && (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-destructive">
            {error}
          </p>
        )}
        <div id={editorId} className="h-full w-full" />
      </div>
    </Modal>
  );
}
