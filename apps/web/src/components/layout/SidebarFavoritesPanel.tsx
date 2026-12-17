import { useState } from 'react';
import { FolderPlusIcon } from '@animateicons/react/lucide/folder-plus-icon';
import { ListXIcon } from '@animateicons/react/lucide/list-x-icon';
import { useTranslations } from 'next-intl';
import { useCreateFavoriteFolder, useFavoritesQuery } from '@/services/favorites.service';
import IconActionButton from '@/components/common/IconActionButton';
import SidebarFavoritesList from '@/components/layout/SidebarFavoritesList';

// What the rail's star opens: the favorites with their folders. A new folder opens with its name
// ready to type.
export default function SidebarFavoritesPanel({
  onNavigate,
  onClear,
}: {
  onNavigate: () => void;
  onClear: () => void;
}) {
  const t = useTranslations('nav.favorites');
  const favorites = useFavoritesQuery();
  const entries = favorites.data ?? [];
  const createFolder = useCreateFavoriteFolder();
  const [renaming, setRenaming] = useState<number | null>(null);

  return (
    <>
      <div className="flex h-7 shrink-0 items-center ps-2 pe-0.5 text-xs text-muted-foreground">
        {t('title')}
        <div className="ms-auto flex">
          {entries.length > 0 && (
            <IconActionButton
              icon={ListXIcon}
              variant="ghost"
              size="icon-xs"
              aria-label={t('clearAll')}
              title={t('clearAll')}
              onClick={onClear}
            />
          )}
          <IconActionButton
            icon={FolderPlusIcon}
            variant="ghost"
            size="icon-xs"
            aria-label={t('newFolder')}
            title={t('newFolder')}
            disabled={createFolder.isPending}
            onClick={() =>
              createFolder.mutate(t('newFolder'), {
                onSuccess: (folder) => setRenaming(folder.id),
              })
            }
          />
        </div>
      </div>
      {entries.length === 0 && !favorites.isPending && (
        <p className="px-2 py-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
      )}
      {entries.length > 0 && (
        <SidebarFavoritesList
          entries={entries}
          renaming={renaming}
          onRename={setRenaming}
          onNavigate={onNavigate}
        />
      )}
    </>
  );
}
