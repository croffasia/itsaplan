'use client';

import { useTranslations } from 'next-intl';
import { useIconHover } from '@animateicons/react';
import { PaletteIcon } from '@animateicons/react/lucide/palette-icon';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { STICKER_PALETTE, stickerColorValue, stickerTint } from '../utils/stickerColors';

// The background-color control in a sticker's toolbar: a palette button that opens
// the sticky-note colors, each drawn as a note of that color looks in the theme.
export default function StickerColorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (hex: string) => void;
}) {
  const t = useTranslations('notes');
  const { ref, triggerProps } = useIconHover();
  return (
    // Modal so an outside click on the React Flow canvas (which captures pointer
    // events) dismisses the picker instead of being swallowed by the canvas.
    <Popover modal>
      <PopoverTrigger
        aria-label={t('backgroundColor')}
        title={t('backgroundColor')}
        {...triggerProps}
        className="nodrag flex size-7 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
      >
        <PaletteIcon ref={ref} size={14} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto">
        <p className="mb-2 text-sm font-medium">{t('backgroundColors')}</p>
        <div role="radiogroup" aria-label={t('backgroundColors')} className="flex gap-2.5">
          {STICKER_PALETTE.map((hex) => {
            const checked = hex === stickerColorValue(value);
            return (
              <button
                key={hex}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={hex}
                style={stickerTint(hex)}
                className={cn(
                  'sticker-tint size-6.5 cursor-pointer rounded-full border border-foreground/10 outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  checked && 'ring-2 ring-ring ring-offset-2 ring-offset-popover',
                )}
                onClick={() => onChange(hex)}
              />
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
