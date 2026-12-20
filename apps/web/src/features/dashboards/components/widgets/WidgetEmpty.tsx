import { useEffect, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useWidgetSettings } from '../../context/widgetSettings';

// What a widget says when it has nothing to show, centred in the room left for it: the
// whole body of the frame, or the part under the widget's caption. `setup` says the widget
// shows nothing until its settings are filled in: in edit mode it then offers them, and opens
// them on a widget just added.
export default function WidgetEmpty({
  children,
  setup = false,
}: {
  children: ReactNode;
  setup?: boolean;
}) {
  const t = useTranslations('dashboards');
  const settings = useWidgetSettings();
  const offer = setup ? settings : null;

  useEffect(() => {
    if (offer?.fresh) offer.open();
  }, [offer]);

  return (
    <div className="flex h-full flex-1 flex-col items-center justify-center gap-3 px-4 py-6 text-center">
      <p className="text-sm text-balance text-muted-foreground">{children}</p>
      {offer && (
        <Button variant="secondary" size="sm" onClick={offer.open}>
          <SlidersHorizontal />
          {t('widgetSettings')}
        </Button>
      )}
    </div>
  );
}
