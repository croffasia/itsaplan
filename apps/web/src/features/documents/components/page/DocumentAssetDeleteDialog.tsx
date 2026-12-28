'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { DocumentAsset } from '@/lib/api/endpoints/documents';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { emphasis } from '@/utils/emphasis';
import { useDeleteDocumentAsset } from '../../services/documents.service';

export default function DocumentAssetDeleteDialog({
  spaceKey,
  documentId,
  asset,
  onDeleted,
  onClose,
}: {
  spaceKey: string;
  documentId: number;
  asset: DocumentAsset;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('documents');
  const tCommon = useTranslations('common');
  const remove = useDeleteDocumentAsset(spaceKey, documentId);
  return (
    <ConfirmDialog
      title={t('inspector.deleteAssetTitle')}
      confirmLabel={tCommon('delete')}
      onConfirm={async () => {
        await remove.mutateAsync(asset.id);
        onDeleted();
        toast.success(t('inspector.assetDeleted', { name: asset.filename }));
        onClose();
      }}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">
        {t.rich('deleteAssetConfirm', { name: asset.filename, ...emphasis })}
      </p>
    </ConfirmDialog>
  );
}
