import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';

export function ToolServerAddress({
  origin,
  changed = false,
  previousOrigin,
}: {
  origin: string;
  changed?: boolean;
  previousOrigin?: string;
}) {
  const t = useTranslations('teams.tools');
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">{t('serverAddressLabel')}</p>
        {changed && (
          <Badge variant="secondary" className="text-[10px] font-normal">
            {t('changedBadge')}
          </Badge>
        )}
      </div>
      <p className="font-mono text-xs break-all text-foreground" dir="ltr">
        {origin}
      </p>
      {changed && origin === previousOrigin && (
        <p className="text-xs text-muted-foreground">{t('serverAddressPathChanged')}</p>
      )}
    </div>
  );
}
