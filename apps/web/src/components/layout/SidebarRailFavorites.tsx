import { useState } from 'react';
import { StarIcon } from '@animateicons/react/lucide/star-icon';
import { useTranslations } from 'next-intl';
import { useFavoriteAdded } from '@/hooks/useFavoriteAdded';
import { usePersistedWidth } from '@/hooks/usePersistedWidth';
import { useSidebarFlyoutSide } from '@/hooks/useSidebarSide';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useSidebar } from '@/components/ui/sidebar';
import ResizeGrip from '@/components/common/ResizeGrip';
import SidebarFavoritesClearDialog from '@/components/layout/SidebarFavoritesClearDialog';
import SidebarFavoritesPanel from '@/components/layout/SidebarFavoritesPanel';
import SidebarRailButton from '@/components/layout/SidebarRailButton';

const PANEL_W = { key: 'favorites-panel:width', initial: 288, min: 240, max: 560 };

// The star on the rail: opens the signed-in user's favorites in the workspace the page is in, and
// flashes when one is added. The dialog that confirms a clear sits outside the popover, which
// closes as the dialog opens.
export default function SidebarRailFavorites() {
  const t = useTranslations('nav.favorites');
  const { isMobile } = useSidebar();
  const side = useSidebarFlyoutSide();
  const [open, setOpen] = useState(false);
  const { added, seen } = useFavoriteAdded();
  const panel = usePersistedWidth(PANEL_W.key, PANEL_W.initial, PANEL_W.min, PANEL_W.max);
  const [clearing, setClearing] = useState(false);

  return (
    <>
      <Popover modal={isMobile} open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <SidebarRailButton
            icon={StarIcon}
            label={t('title')}
            active={open}
            hideTooltip={open}
            play={added}
            iconClassName={added ? '[&_svg]:favorite-flash' : undefined}
            onAnimationEnd={seen}
          />
        </PopoverTrigger>
        <PopoverContent
          side={isMobile ? 'bottom' : side}
          align="start"
          collisionPadding={8}
          aria-label={t('title')}
          className="relative flex max-h-[min(36rem,var(--radix-popover-content-available-height))] w-72 max-w-(--radix-popover-content-available-width) flex-col p-0"
          style={isMobile ? undefined : { width: panel.width }}
        >
          <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto p-1">
            <SidebarFavoritesPanel
              onNavigate={() => setOpen(false)}
              onClear={() => {
                setOpen(false);
                setClearing(true);
              }}
            />
          </div>
          {!isMobile && (
            <ResizeGrip
              label={t('resize')}
              className="absolute inset-y-0 end-0 rounded-e-md"
              onDrag={(deltaX) =>
                panel.setWidth(panel.width + (side === 'right' ? deltaX : -deltaX))
              }
              onReset={() => panel.setWidth(PANEL_W.initial)}
            />
          )}
        </PopoverContent>
      </Popover>
      {clearing && <SidebarFavoritesClearDialog onClose={() => setClearing(false)} />}
    </>
  );
}
