import { useTranslations } from 'next-intl';
import { Braces } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useWebhookEventText } from '../../hooks/useWebhookEventText';
import { JsonViewer } from './JsonViewer';

export function SettingsWebhookEventExample({
  event,
  example,
}: {
  event: string;
  example: unknown;
}) {
  const t = useTranslations('settings.webhooks');
  const text = useWebhookEventText();
  const hint = text.hint(event);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground opacity-0 group-hover/event:opacity-100 hover:text-foreground focus-visible:opacity-100 data-[state=open]:bg-accent data-[state=open]:text-foreground data-[state=open]:opacity-100 sm:size-7 [@media(hover:none)]:opacity-100"
          title={t('showExample', { event })}
          aria-label={t('showExample', { event })}
        >
          <Braces className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[26rem] max-w-[calc(100vw-2rem)] p-0">
        <div className="space-y-0.5 px-3 pt-3 pb-2">
          <p className="font-mono text-xs font-semibold" dir="ltr">
            {event}
          </p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        <div className="px-3 pb-3" dir="ltr">
          <JsonViewer value={example} />
        </div>
        <p className="border-t px-3 py-2 text-xs text-muted-foreground">
          {t.rich('exampleSignature', {
            c: (chunks) => (
              <code className="font-mono" dir="ltr">
                {chunks}
              </code>
            ),
          })}
        </p>
      </PopoverContent>
    </Popover>
  );
}
