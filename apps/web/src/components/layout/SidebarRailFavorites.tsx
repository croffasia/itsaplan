import { useState } from 'react';
import { StarIcon } from '@animateicons/react/lucide/star-icon';
import { useTranslations } from 'next-intl';
import { useSidebarFlyoutSide } from '@/hooks/useSidebarSide';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useSidebar } from '@/components/ui/sidebar';
import SidebarFavoritesPanel from '@/components/layout/SidebarFavoritesPanel';
import SidebarRailButton from '@/components/layout/SidebarRailButton';

// The star on the rail: opens the signed-in user's favorites in the workspace the page is in.
export default function SidebarRailFavorites() {
  const t = useTranslations('nav.favorites');
  const { isMobile } = useSidebar();
  const side = useSidebarFlyoutSide();
  const [open, setOpen] = useState(false);

  return (
    <Popover modal={isMobile} open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SidebarRailButton icon={StarIcon} label={t('title')} active={open} hideTooltip={open} />
      </PopoverTrigger>
      <PopoverContent
        side={isMobile ? 'bottom' : side}
        align="start"
        collisionPadding={8}
        aria-label={t('title')}
        className="flex max-h-[min(36rem,var(--radix-popover-content-available-height))] w-72 flex-col gap-0.5 overflow-y-auto p-1"
      >
        <SidebarFavoritesPanel onNavigate={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}
