import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useSidebarSide } from '@/hooks/useSidebarSide';
import ResizeGrip from '@/components/common/ResizeGrip';

// The grip on the sidebar's outer edge. The sidebar sits on a physical side, so the edge and the
// direction that widens it are physical too.
export default function SidebarResizeGrip({
  width,
  onResize,
  onResizing,
  onReset,
}: {
  width: number;
  onResize: (width: number) => void;
  onResizing: (resizing: boolean) => void;
  onReset: () => void;
}) {
  const t = useTranslations('nav');
  const side = useSidebarSide();

  return (
    <ResizeGrip
      label={t('resizeSidebar')}
      className={cn('absolute inset-y-0 z-20', side === 'left' ? 'right-0' : 'left-0')}
      onDrag={(deltaX) => {
        onResizing(true);
        onResize(width + (side === 'left' ? deltaX : -deltaX));
      }}
      onDragEnd={() => onResizing(false)}
      onReset={onReset}
    />
  );
}
