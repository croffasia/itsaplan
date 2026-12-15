import type { ElementType } from 'react';
import { ArrowDown, ArrowUp, StarOff } from 'lucide-react';
import { useTranslations } from 'next-intl';

// The menu primitives to render with. DropdownMenu and ContextMenu expose the same item
// API, so the same actions back the row's "…" button and its right-click menu.
interface MenuComponents {
  Item: ElementType;
  Separator: ElementType;
}

// What a favorite in the sidebar offers: moving it up or down, the keyboard's way to
// reorder the list a pointer drags, and removing it from the favorites. A move is null at
// that end of the list; a favorite with no order of its own has neither.
export default function SidebarFavoriteActions({
  menu: { Item, Separator },
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  menu: MenuComponents;
  onMoveUp?: (() => void) | null;
  onMoveDown?: (() => void) | null;
  onRemove: () => void;
}) {
  const t = useTranslations('nav.favorites');
  const ordered = onMoveUp !== undefined || onMoveDown !== undefined;
  return (
    <>
      {ordered && (
        <>
          <Item disabled={!onMoveUp} onSelect={onMoveUp ?? undefined}>
            <ArrowUp />
            {t('moveUp')}
          </Item>
          <Item disabled={!onMoveDown} onSelect={onMoveDown ?? undefined}>
            <ArrowDown />
            {t('moveDown')}
          </Item>
          <Separator />
        </>
      )}
      <Item onSelect={onRemove}>
        <StarOff />
        {t('remove')}
      </Item>
    </>
  );
}
