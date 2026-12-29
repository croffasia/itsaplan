'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import { PanelLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSidebarSide } from '@/hooks/useSidebarSide';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import TeamsMenuBody from './TeamsMenuBody';

// The `lg` breakpoint, from which TeamsPageView shows the rails.
const WIDE = '(min-width: 64rem)';

// The rails of the teams page as a panel over the page, for a screen too narrow for them.
export default function TeamsMenu(props: Omit<ComponentProps<typeof TeamsMenuBody>, 'onClose'>) {
  const t = useTranslations('common');
  const tManage = useTranslations('teams.manage');
  const side = useSidebarSide();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const close = () => setOpen(false);
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, []);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 text-muted-foreground"
          aria-label={t('toggleSidebar')}
        >
          <PanelLeft />
        </Button>
      </SheetTrigger>
      <SheetContent
        side={side}
        aria-describedby={undefined}
        // Focus on the first workspace would open its tooltip over the menu.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        className="w-75 bg-sidebar p-0 outline-none [&>button]:hidden"
      >
        <SheetTitle className="sr-only">{tManage('label')}</SheetTitle>
        <TeamsMenuBody {...props} onClose={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
