import { useState } from 'react';
import { FolderPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCreateFavoriteFolder, useFavoritesQuery } from '@/services/favorites.service';
import { Button } from '@/components/ui/button';
import SidebarFavoritesList from '@/components/layout/SidebarFavoritesList';

// What the rail's star opens: the favorites with their folders, and the button that adds a
// folder. A new folder opens with its name ready to type.
export default function SidebarFavoritesPanel({ onNavigate }: { onNavigate: () => void }) {
  const t = useTranslations('nav.favorites');
  const favorites = useFavoritesQuery();
  const entries = favorites.data ?? [];
  const createFolder = useCreateFavoriteFolder();
  const [renaming, setRenaming] = useState<number | null>(null);

  return (
    <>
      <div className="flex h-7 shrink-0 items-center ps-2 pe-0.5 text-xs text-muted-foreground">
        {t('title')}
        <Button
          variant="ghost"
          size="icon-xs"
          className="ms-auto text-muted-foreground"
          aria-label={t('newFolder')}
          title={t('newFolder')}
          disabled={createFolder.isPending}
          onClick={() =>
            createFolder.mutate(t('newFolder'), { onSuccess: (folder) => setRenaming(folder.id) })
          }
        >
          <FolderPlus />
        </Button>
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
