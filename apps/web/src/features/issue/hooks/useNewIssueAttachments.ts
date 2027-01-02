import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useStorageSettingsQuery } from '@/services/storage.service';
import { attachmentError } from '@/utils/uploadLimits';
import { useUploadAttachment } from '../services/attachments.service';
import { resolvePendingEmbeds, type Embeddable } from '@/components/common/editor/attachmentEmbed';

export type PendingAttachment = Embeddable & { id: number; file: File };

// Files attached to an issue that does not exist yet. An upload needs an issue
// id, so every file waits here until the issue is created and is uploaded then.
// Until that happens a file is served from a local blob: URL, which is what the
// list previews and what an embed in the description points at; uploadAll
// returns the stored URL to rewrite each embed to.
export function useNewIssueAttachments(initialFiles?: File[]) {
  const t = useTranslations('common.attachmentPreview');
  const tUpload = useTranslations('common.uploadLimits');
  const { data: limits, isPending: limitsPending } = useStorageSettingsQuery();
  const [shared] = useState(initialFiles);
  const [preparing, setPreparing] = useState(!!shared?.length);
  const uploadAttachment = useUploadAttachment();
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const nextId = useRef(0);
  const blobUrls = useRef<string[]>([]);

  function prepare(file: File, contentType = file.type): PendingAttachment {
    const url = URL.createObjectURL(file.slice(0, file.size, contentType));
    blobUrls.current.push(url);
    return { id: nextId.current++, file, url, contentType, filename: file.name };
  }

  // Another site can send a share. An SVG opened in a tab of its own runs its script as the
  // app, so a shared one gets no preview to open.
  function prepareShared(file: File) {
    return prepare(file, /xml/i.test(file.type) ? 'application/octet-stream' : file.type);
  }

  useEffect(() => {
    const urls = blobUrls.current;
    if (shared?.length) {
      setPending(shared.map(prepareShared));
      setPreparing(false);
    }
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [shared]);

  function rejection(file: File) {
    return file.size === 0
      ? `${file.name} - ${t('empty')}`
      : attachmentError(file, limits, tUpload);
  }

  // A share can arrive before the upload limits. Keep rejected files visible until removed.
  const refused = pending.map(({ file }) => rejection(file)).find(Boolean);
  const blocked = preparing || !!refused || (pending.length > 0 && limitsPending);

  // Null when the file is refused; the reason is then in `error`.
  function add(file: File): PendingAttachment | null {
    // The api enforces the same limits; checking here avoids holding a file
    // that is going to be refused on submit.
    const reason = rejection(file);
    if (reason) {
      setError(reason);
      return null;
    }
    setError(null);
    const item = prepare(file);
    setPending((prev) => [...prev, item]);
    return item;
  }

  function attach(files: FileList | null) {
    if (!files) return;
    for (const file of Array.from(files)) add(file);
  }

  // Handed to the markdown editors as their uploadFile: the file is attached and
  // the editor embeds the returned blob: URL at the cursor.
  async function uploadFile(file: File): Promise<Embeddable> {
    const item = add(file);
    if (!item) throw new Error('File refused');
    return item;
  }

  // Swaps a pending file for another one, keeping its place in the list. The new
  // file gets its own blob: URL, so the caller has to point the embeds of the old
  // one at it; the old URL is also queued for stripping in case one is missed.
  // Returns the old and the new URL, or null when the file is refused.
  function replace(id: number, file: File): { from: string; to: string } | null {
    const previous = pending.find((p) => p.id === id);
    if (!previous) return null;
    const reason = rejection(file);
    if (reason) {
      setError(reason);
      return null;
    }
    setError(null);
    const url = URL.createObjectURL(file);
    blobUrls.current.push(url);
    setPending((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, file, url, contentType: file.type, filename: file.name } : p,
      ),
    );
    return { from: previous.url, to: url };
  }

  // Returns the removed attachment, so the caller can drop its embeds too.
  function remove(id: number): PendingAttachment | null {
    const item = pending.find((p) => p.id === id);
    if (!item) return null;
    setPending((prev) => prev.filter((p) => p.id !== id));
    return item;
  }

  // Include removed and replaced URLs so undo cannot bring back a stale embed.
  function resolveEmbeds(markdown: string, storedUrls?: ReadonlyMap<string, string>) {
    return resolvePendingEmbeds(markdown, blobUrls.current, storedUrls);
  }

  async function uploadAll(issueId: number): Promise<Map<string, string>> {
    const urls = new Map<string, string>();
    for (const item of pending) {
      const uploaded = await uploadAttachment
        .mutateAsync({ issueId, file: item.file })
        .catch(() => null);
      if (uploaded) urls.set(item.url, uploaded.url);
    }
    return urls;
  }

  return {
    pending,
    blocked,
    error: refused ?? error,
    attach,
    uploadFile,
    replace,
    remove,
    resolveEmbeds,
    uploadAll,
  };
}
