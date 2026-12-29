import { useState, type ComponentProps, type ReactNode } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import DialogBar from './DialogBar';

// Thin wrapper over shadcn Dialog that keeps the mount/unmount call style used
// across the app: callers render `{show && <Modal .../>}`, so the dialog is
// always open while mounted and onClose fires when Radix requests a close
// (overlay click or Escape).
// Width step: default, wide, "xl" for a two-column body, or "2xl" for a page of text.
const MAX_WIDTH = {
  false: 'sm:max-w-[560px]',
  true: 'sm:max-w-[640px]',
  xl: 'sm:max-w-[860px]',
  '2xl': 'sm:max-w-[1000px]',
} as const;

const CONTROL_CLASS = 'text-muted-foreground hover:text-foreground';

// The room the bar leaves at its end for none to three icon buttons.
const BAR_END = ['pe-6', 'pe-13', 'pe-22', 'pe-31'];

// The fullscreen props of a dialog whose body adapts to fullscreen. On a phone
// there is no room for anything else, so it is always fullscreen and the toggle
// is dropped.
export function useModalFullscreen() {
  const isMobile = useIsMobile();
  const [expanded, setExpanded] = useState(false);
  return {
    fullscreen: isMobile || expanded,
    onToggleFullscreen: isMobile ? undefined : () => setExpanded((v) => !v),
  };
}

export default function Modal({
  title,
  bar,
  headerAction,
  controls,
  description,
  scope,
  footer,
  onClose,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onPointerDownOutside,
  children,
  wide = false,
  flush = false,
  fullscreen = false,
  onToggleFullscreen,
  hideClose = false,
  hideTitle = false,
  className,
}: {
  // What the dialog does, in a few words. The object it acts on is named in the body.
  title: string;
  // Stands in for the whole header, with its own title and close button.
  bar?: ReactNode;
  // A control shown after the title. It comes before the body in the DOM, so a
  // caller that passes one has to focus its own first field through
  // onOpenAutoFocus.
  headerAction?: ReactNode;
  // An icon button shown before the fullscreen and close buttons.
  controls?: ReactNode;
  description?: ReactNode;
  // What the header names before the title. By default it is the team and project of the page
  // (DialogPlaceProvider); pass a picker, another place, or null for a dialog that has none.
  scope?: ReactNode;
  // A strip under the body that stays in place while the body scrolls.
  footer?: ReactNode;
  onClose: () => void;
  // Radix focuses the first tabbable node when the dialog opens. Prevent it here
  // and focus the field the dialog is really for.
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
  // Prevent it to keep the dialog open.
  onPointerDownOutside?: ComponentProps<typeof DialogContent>['onPointerDownOutside'];
  children: ReactNode;
  wide?: boolean | 'xl' | '2xl';
  // The body runs edge to edge, so dividers between its parts span the dialog. The
  // caller pads its own parts.
  flush?: boolean;
  // On the dialog itself, for a caller that needs another width.
  className?: string;
  // Controlled by the caller: in fullscreen the content is a flex column, so the
  // caller's body has to claim the leftover space itself.
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  // Drops only the button: Escape and the overlay still call onClose.
  hideClose?: boolean;
  // The title is read by screen readers only, for a body that shows its own heading.
  hideTitle?: boolean;
}) {
  const t = useTranslations('common');
  const FullscreenIcon = fullscreen ? Minimize2 : Maximize2;
  const fullscreenLabel = fullscreen ? t('exitFullscreen') : t('fullscreen');
  const buttons = [controls, onToggleFullscreen, !hideClose].filter(Boolean).length;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
        onPointerDownOutside={onPointerDownOutside}
        // Radix sees Escape before the focused field does. A field that cancels its own
        // edit on Escape carries data-own-escape, and the dialog stays open.
        onEscapeKeyDown={(e) => {
          if (e.target instanceof Element && e.target.closest('[data-own-escape]')) {
            e.preventDefault();
          }
        }}
        className={cn(
          // DialogContent sets only transition-duration, so every property
          // transitions (transition-property defaults to `all`). Toggling
          // fullscreen would then slide the dialog, unevenly: height and
          // max-width switch to/from `auto`/`none` and do not interpolate.
          // A flex column, not the grid DialogContent defaults to: an auto grid
          // row keeps its content height under a capped container, so the body
          // never shrinks and never scrolls.
          'flex flex-col gap-0 overflow-hidden p-0 transition-none',
          fullscreen
            ? 'top-0 left-0 h-dvh w-screen max-w-none translate-x-0 translate-y-0 rounded-none border-0 sm:max-w-none'
            : cn('max-h-[85vh]', MAX_WIDTH[`${wide}`]),
          className,
        )}
      >
        {hideTitle ? (
          <DialogTitle className="sr-only">{title}</DialogTitle>
        ) : (
          (bar ?? (
            <DialogBar title={title} scope={scope} className={BAR_END[buttons]}>
              {headerAction}
            </DialogBar>
          ))
        )}
        {/* The body scrolls, not the dialog: the dialog stays the positioned
            ancestor a body-wide overlay can cover without scrolling away. A flex
            column either way, so a caller can hand the leftover height to one of
            its parts. */}
        <div
          className={cn(
            'flex min-h-0 flex-col',
            fullscreen ? 'flex-1 overflow-hidden' : 'overflow-y-auto',
            !flush && (fullscreen ? 'px-4 py-5 md:p-6' : 'p-6'),
          )}
        >
          {description && (
            <DialogDescription className={flush ? 'px-6 pt-6 pb-4' : 'mb-6'}>
              {description}
            </DialogDescription>
          )}
          {children}
        </div>
        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t px-6 py-3">
            {footer}
          </div>
        )}
        {/* After the body: Radix focuses the first tabbable node on open, which
            should be a field of the body, not a control. */}
        {!bar && (
          <div className="absolute end-3 top-3 flex items-center gap-1">
            {controls}
            {onToggleFullscreen && (
              <Button
                variant="ghost"
                size="icon-sm"
                className={CONTROL_CLASS}
                aria-label={fullscreenLabel}
                title={fullscreenLabel}
                // Toggling only swaps classes, so keeping the click from moving
                // focus leaves the caret in the field the user was editing.
                onMouseDown={(e) => e.preventDefault()}
                onClick={onToggleFullscreen}
              >
                <FullscreenIcon />
              </Button>
            )}
            {!hideClose && (
              <Button
                variant="ghost"
                size="icon-sm"
                className={CONTROL_CLASS}
                aria-label={t('close')}
                title={t('close')}
                onClick={onClose}
              >
                <X />
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
