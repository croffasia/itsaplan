import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { useClearFavorites } from '@/services/favorites.service';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';

// Asks before the favorites list is emptied, folders too, then empties it.
export default function SidebarFavoritesClearDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations('nav.favorites');
  const clear = useClearFavorites();

  return (
    <ConfirmDialog
      title={t('clearTitle')}
      confirmLabel={t('clearConfirm')}
      onConfirm={async () => {
        await clear.mutateAsync();
        onClose();
        toast.success(t('cleared'));
      }}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">{t('clearMessage')}</p>
    </ConfirmDialog>
  );
}
