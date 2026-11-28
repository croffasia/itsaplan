import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function SettingsWebhookSecret({
  secret,
  className,
}: {
  secret: string;
  className?: string;
}) {
  const t = useTranslations('settings.webhooks');
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable (insecure context / denied); leave the secret visible to copy manually.
    }
  }

  return (
    <div className={cn('flex min-w-0 items-center gap-1.5 text-muted-foreground', className)}>
      <span className="truncate font-mono" dir="ltr">
        {revealed ? secret : maskSecret(secret)}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-6 shrink-0"
        title={t(revealed ? 'hideSecret' : 'revealSecret')}
        aria-label={t(revealed ? 'hideSecret' : 'revealSecret')}
        onClick={() => setRevealed((r) => !r)}
      >
        {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-6 shrink-0"
        title={t('copySecret')}
        aria-label={t('copySecret')}
        onClick={copy}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </Button>
    </div>
  );
}

// Keeps only the leading characters visible; the rest of the secret is replaced by
// a fixed number of dots so its real length is not exposed.
function maskSecret(secret: string): string {
  return `${secret.slice(0, 11)}${'•'.repeat(8)}`;
}
