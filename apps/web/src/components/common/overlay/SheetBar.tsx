import type { ComponentProps } from 'react';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { SheetClose } from '@/components/ui/sheet';
import DialogBar from './DialogBar';

// For the SheetContent around a SheetBar: drops its built-in close button and padding.
export const SHEET_CLASS = 'gap-0 p-0 [&>button]:hidden';

// The header of a side sheet: the bar of a dialog with its own close button.
export default function SheetBar({
  title,
  scope,
  children,
}: Pick<ComponentProps<typeof DialogBar>, 'title' | 'scope' | 'children'>) {
  const t = useTranslations('common');
  return (
    <DialogBar title={title} scope={scope} className="pe-3">
      {children}
      <SheetClose asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="ms-auto text-muted-foreground hover:text-foreground"
          aria-label={t('close')}
          title={t('close')}
        >
          <X />
        </Button>
      </SheetClose>
    </DialogBar>
  );
}
