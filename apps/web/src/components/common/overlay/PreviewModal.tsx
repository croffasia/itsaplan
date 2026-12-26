import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { isTypingTarget } from '@/utils/hotkeys';
import Modal from './Modal';

// Shows one item of a list, such as a file or a Docs page, in a dialog of a fixed height,
// so stepping between items of different sizes does not move its controls. With onStep the
// step buttons and the left and right arrow keys move to the previous or next item.
export default function PreviewModal({
  title,
  caption,
  wide = 'xl',
  controls,
  onStep,
  onClose,
  children,
}: {
  // For screen readers. An item whose body has no heading of its own repeats it as caption.
  title: string;
  caption?: string;
  wide?: 'xl' | '2xl';
  // An icon button shown before the fullscreen and close buttons.
  controls?: ReactNode;
  onStep?: (direction: 1 | -1) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('common');
  const [fullscreen, setFullscreen] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!onStep) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      // A text field moves its caret and a video seeks on these keys.
      if (isTypingTarget(e.target) || e.target instanceof HTMLMediaElement) return;
      e.preventDefault();
      // The next button is on the left in a right-to-left layout.
      const nextKey = document.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
      onStep(e.key === nextKey ? 1 : -1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStep]);

  const stepButton = (direction: 1 | -1) => {
    const label = t(direction === 1 ? 'next' : 'previous');
    const Icon = direction === 1 ? ChevronRight : ChevronLeft;
    return (
      <Button
        variant="ghost"
        size="icon"
        className="size-7 text-muted-foreground hover:text-foreground"
        aria-label={label}
        title={label}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onStep?.(direction)}
      >
        <Icon className="rtl:rotate-180" />
      </Button>
    );
  };

  return (
    <Modal
      title={title}
      hideTitle
      flush
      wide={wide}
      fullscreen={fullscreen}
      onToggleFullscreen={() => setFullscreen((v) => !v)}
      onClose={onClose}
      // The item holds the focus, here and on a click of a step button: the arrow keys then
      // show no focus ring on a button, and the up and down keys scroll the item.
      onOpenAutoFocus={(e) => {
        e.preventDefault();
        stage.current?.focus();
      }}
      controls={controls}
    >
      <div className={cn('flex flex-col', fullscreen ? 'min-h-0 flex-1' : 'h-[80vh]')}>
        <div className="flex h-14 shrink-0 items-center gap-1 ps-3 pe-31">
          {onStep && stepButton(-1)}
          {onStep && stepButton(1)}
          {caption && (
            <span className="truncate px-2 text-sm font-medium" dir="auto">
              {caption}
            </span>
          )}
        </div>
        <div ref={stage} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto outline-none">
          {children}
        </div>
      </div>
    </Modal>
  );
}
