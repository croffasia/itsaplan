import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useRenameFavoriteFolder } from '@/services/favorites.service';

// The name of a favorites folder as a field: Enter or leaving it saves, Escape keeps the name.
export default function SidebarFavoriteFolderName({
  folder,
  onDone,
}: {
  folder: { id: number; name: string };
  onDone: () => void;
}) {
  const t = useTranslations('nav.favorites');
  const rename = useRenameFavoriteFolder();
  // A field that leaves the page while focused can still report a blur: the first end counts.
  const ended = useRef(false);

  function end(name: string | null) {
    if (ended.current) return;
    ended.current = true;
    if (name && name !== folder.name) rename.mutate({ id: folder.id, name });
    onDone();
  }

  return (
    <input
      autoFocus
      defaultValue={folder.name}
      maxLength={100}
      aria-label={t('folderName')}
      dir="auto"
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => end(e.currentTarget.value.trim())}
      onKeyDown={(e) => {
        // The popover would close on Escape, and its list's keys would move the focus.
        e.stopPropagation();
        if (e.key === 'Enter') end(e.currentTarget.value.trim());
        if (e.key === 'Escape') end(null);
      }}
      className="mx-1 h-6 min-w-0 flex-1 rounded-sm border border-input bg-background px-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
    />
  );
}
