import { FileText, GitCompare, Loader2, RotateCcw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRelativeTime } from '@/context/relativeTimeContext';
import type { ProjectDocumentRevision } from '@/lib/api/endpoints/documents';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// The version a history preview shows, with switching between that version and what it
// changed, and restoring it.
export default function DocumentHistoryPreviewHeader({
  selected,
  version,
  authorNames,
  canCompare,
  comparing,
  canRestore,
  restoring,
  disabled,
  onCompare,
  onRestore,
}: {
  selected: ProjectDocumentRevision;
  version: number;
  authorNames: Record<string, string>;
  canCompare: boolean;
  comparing: boolean;
  canRestore: boolean;
  restoring: boolean;
  disabled: boolean;
  onCompare: (comparing: boolean) => void;
  onRestore: () => void;
}) {
  const t = useTranslations('documents');
  const relativeTime = useRelativeTime();
  const current = selected.version === version;
  const author = selected.createdByUserId
    ? (authorNames[selected.createdByUserId] ?? t('unknownAuthor'))
    : t('unknownAuthor');

  return (
    <header
      className={cn(
        'sticky top-0 z-20 flex justify-between gap-4 bg-background px-8',
        comparing ? 'h-10 items-end' : 'h-14 items-center',
      )}
    >
      <p className="flex min-w-0 items-center gap-2 text-[13px] font-semibold">
        {t('savedVersion', { version: selected.version })}
        <span className="truncate font-normal text-muted-foreground">
          {current
            ? t('currentVersion')
            : t('versionBy', { name: author, time: relativeTime(selected.createdAt) })}
        </span>
      </p>
      <div className="flex shrink-0 items-center gap-1">
        {canCompare && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={comparing}
            onClick={() => onCompare(!comparing)}
          >
            {comparing ? <FileText /> : <GitCompare />}
            {comparing ? t('changes.hide') : t('changes.show')}
          </Button>
        )}
        {canRestore && !current && (
          <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={onRestore}>
            {restoring ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            {t('restoreVersion')}
          </Button>
        )}
      </div>
    </header>
  );
}
