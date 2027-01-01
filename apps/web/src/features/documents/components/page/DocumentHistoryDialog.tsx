'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { type ProjectDocument, getDocumentRevision } from '@/lib/api/endpoints/documents';
import Modal from '@/components/common/overlay/Modal';
import { useTranslations } from 'next-intl';
import {
  useDocumentRevisionsQuery,
  useRestoreDocumentRevision,
} from '../../services/documents.service';
import DocumentHistoryList from './DocumentHistoryList';
import DocumentHistoryPreview from './DocumentHistoryPreview';

export default function DocumentHistoryDialog({
  open,
  spaceKey,
  documentId,
  title,
  version,
  initialRevisionId,
  authorNames,
  canRestore,
  onOpenChange,
  onRestored,
}: {
  open: boolean;
  spaceKey: string;
  documentId: number;
  title: string;
  version: number;
  initialRevisionId: number | null;
  authorNames: Record<string, string>;
  canRestore: boolean;
  onOpenChange: (open: boolean) => void;
  onRestored: (document: ProjectDocument) => void;
}) {
  const t = useTranslations('documents');
  const revisions = useDocumentRevisionsQuery(spaceKey, documentId, open);
  const restore = useRestoreDocumentRevision(spaceKey);
  const [selectedRevisionId, setSelectedRevisionId] = useState<number | null>(null);
  const [restoringRevisionId, setRestoringRevisionId] = useState<number | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const mountedRef = useRef(false);
  const openRef = useRef(open);
  const restoreLockRef = useRef(false);
  const restoreAttemptRef = useRef(0);
  openRef.current = open;

  const canInteract = canInteractWithDocumentHistory(restoringRevisionId);
  const selectedAt = revisions.data?.findIndex((item) => item.id === selectedRevisionId) ?? -1;
  const previousVersion =
    selectedAt < 0 ? null : (revisions.data?.[selectedAt + 1]?.version ?? null);
  const selectedRevision = useQuery({
    queryKey: ['documents', spaceKey, 'document', documentId, 'revision', selectedRevisionId],
    queryFn: () => getDocumentRevision(documentId, selectedRevisionId!),
    enabled: open && selectedRevisionId !== null,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      restoreAttemptRef.current += 1;
    };
  }, []);

  useEffect(() => {
    restoreAttemptRef.current += 1;
    setSelectedRevisionId(null);
    setRestoreError(null);
  }, [documentId]);

  useEffect(() => {
    if (!open) {
      restoreAttemptRef.current += 1;
      setSelectedRevisionId(null);
      setRestoreError(null);
      setComparing(false);
      return;
    }

    const selectionExists = revisions.data?.some((item) => item.id === selectedRevisionId);
    if (!selectionExists) {
      const initial = revisions.data?.find((item) => item.id === initialRevisionId);
      setSelectedRevisionId(initial?.id ?? revisions.data?.[0]?.id ?? null);
    }
  }, [open, revisions.data, selectedRevisionId, initialRevisionId]);

  const restoreRevision = async (revisionId: number) => {
    if (restoreLockRef.current) return;
    restoreLockRef.current = true;
    const attempt = ++restoreAttemptRef.current;
    const stillCurrent = () =>
      canApplyDocumentHistoryRestore({
        attempt,
        currentAttempt: restoreAttemptRef.current,
        open: openRef.current,
        mounted: mountedRef.current,
      });
    setRestoringRevisionId(revisionId);
    setRestoreError(null);

    try {
      const updated = await restore.mutateAsync({ documentId, revisionId, version });
      if (stillCurrent()) {
        onRestored(updated);
        onOpenChange(false);
      }
    } catch (error) {
      if (stillCurrent())
        setRestoreError(error instanceof Error && error.message ? error.message : t('saveFailed'));
    } finally {
      restoreLockRef.current = false;
      if (mountedRef.current) setRestoringRevisionId(null);
    }
  };

  const close = () => {
    if (canInteract) onOpenChange(false);
  };

  if (!open) return null;

  return (
    <Modal
      title={t('versionHistory')}
      description={
        <span dir="auto" className="block truncate">
          {title.trim() || t('untitled')}
        </span>
      }
      onClose={close}
      hideClose={!canInteract}
      wide="2xl"
      flush
    >
      <div className="grid min-h-72 border-t md:grid-cols-[16rem_minmax(0,1fr)]">
        <aside className="max-h-[min(60vh,640px)] overflow-y-auto bg-muted/40 p-2">
          <DocumentHistoryList
            revisions={revisions}
            version={version}
            selectedId={selectedRevisionId}
            authorNames={authorNames}
            disabled={!canInteract}
            onSelect={(revisionId) => {
              setRestoreError(null);
              setSelectedRevisionId(revisionId);
            }}
          />
        </aside>

        <section className="max-h-[min(60vh,640px)] overflow-y-auto">
          <DocumentHistoryPreview
            revision={selectedRevision}
            version={version}
            previousVersion={previousVersion}
            comparing={comparing}
            onCompare={setComparing}
            authorNames={authorNames}
            canRestore={canRestore}
            restoringRevisionId={restoringRevisionId}
            restoreError={restoreError}
            disabled={!canInteract}
            onRestore={(revisionId) => void restoreRevision(revisionId)}
          />
        </section>
      </div>
    </Modal>
  );
}

export function canInteractWithDocumentHistory(restoringRevisionId: number | null): boolean {
  return restoringRevisionId === null;
}

export function canApplyDocumentHistoryRestore({
  attempt,
  currentAttempt,
  open,
  mounted,
}: {
  attempt: number;
  currentAttempt: number;
  open: boolean;
  mounted: boolean;
}): boolean {
  return mounted && open && attempt === currentAttempt;
}
