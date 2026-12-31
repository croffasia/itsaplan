import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { useWebhookSecret } from '@/services/webhooks.service';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { copyText } from '@/utils/clipboard';

const MASKED_SECRET = `whsec_${'•'.repeat(13)}`;

export function SettingsWebhookSecret({
  webhookId,
  className,
}: {
  webhookId: number;
  className?: string;
}) {
  const t = useTranslations('settings.webhooks');
  const secretQuery = useWebhookSecret(webhookId);
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const shown = revealed && secretQuery.data != null;

  async function loadSecret(): Promise<string | undefined> {
    return secretQuery.data ?? (await secretQuery.refetch()).data;
  }

  async function toggle() {
    if (shown) {
      setRevealed(false);
      return;
    }
    if ((await loadSecret()) != null) setRevealed(true);
  }

  async function copy() {
    const secret = await loadSecret();
    if (secret == null) return;
    if (await copyText(secret)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } else {
      setRevealed(true);
    }
  }

  return (
    <div className={cn('flex min-w-0 items-center gap-1.5 text-muted-foreground', className)}>
      <span className="truncate font-mono" dir="ltr">
        {shown ? secretQuery.data : MASKED_SECRET}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-6 shrink-0"
        title={t(shown ? 'hideSecret' : 'revealSecret')}
        aria-label={t(shown ? 'hideSecret' : 'revealSecret')}
        disabled={secretQuery.isFetching}
        onClick={() => void toggle()}
      >
        {shown ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-6 shrink-0"
        title={t('copySecret')}
        aria-label={t('copySecret')}
        disabled={secretQuery.isFetching}
        onClick={() => void copy()}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </Button>
    </div>
  );
}
