import { useTranslations } from 'next-intl';

// The "Archived" marker shown next to an archived issue, Docs page or project wherever
// one can still be listed (search results, an issue's links, a member's projects).
export default function ArchivedBadge() {
  const t = useTranslations('common');
  return (
    <span className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground uppercase">
      {t('archived')}
    </span>
  );
}
