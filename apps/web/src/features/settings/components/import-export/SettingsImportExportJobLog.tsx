import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronRight, CircleAlert, Info, TriangleAlert } from 'lucide-react';
import type { ImportJob, ImportJobLogLine } from '@/lib/api/endpoints/importExport';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dates';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import CopyButton from '@/components/common/CopyButton';
import AgentRunStepTime from '@/components/common/agent-runs/AgentRunStepTime';
import { useImportJobLogQuery } from '../../services/settings.service';

const LEVEL_ICON = { info: Info, warn: TriangleAlert, error: CircleAlert };
const LEVEL_TONE = {
  info: 'text-muted-foreground',
  warn: 'text-warning',
  error: 'text-destructive-text',
};

// A long log opens on its last lines: a job at work writes at its end.
const LAST_LINES = 100;

// The log as text, for a support request: each line with its time and level.
function logText(job: ImportJob, lines: ImportJobLogLine[]): string {
  const title = [`Import job ${job.id}`, job.source, job.sourceProject?.name]
    .filter(Boolean)
    .join(' · ');
  const body = lines.map((line) => {
    const times = line.count > 1 ? ` (x${line.count}, last ${line.lastAt})` : '';
    return `${line.createdAt} ${line.level.toUpperCase().padEnd(5)} ${line.message}${times}`;
  });
  return [title, ...body].join('\n');
}

// What the job did and what it left out, folded until the person opens it.
export default function SettingsImportExportJobLog({ job }: { job: ImportJob }) {
  const t = useTranslations('settings.importExport.log');
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const query = useImportJobLogQuery(job, open);
  const lines = query.data?.lines ?? [];
  const start = Date.parse(job.createdAt);
  const hidden = all ? 0 : Math.max(lines.length - LAST_LINES, 0);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="flex min-h-7 items-center gap-2">
        <CollapsibleTrigger className="-ms-1 flex items-center gap-2 rounded-md px-1 py-0.5 text-[13px] outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <ChevronRight
            aria-hidden
            className={cn('size-3.5 transition-transform rtl:-scale-x-100', open && 'rotate-90')}
          />
          <span className="font-medium">{t('title')}</span>
          <span className="text-muted-foreground">{t('lines', { count: job.log.lines })}</span>
          {job.log.warnings > 0 && (
            <span className="text-warning">{t('warnings', { count: job.log.warnings })}</span>
          )}
          {job.log.errors > 0 && (
            <span className="text-destructive-text">{t('errors', { count: job.log.errors })}</span>
          )}
        </CollapsibleTrigger>
        {open && lines.length > 0 && (
          <div className="ms-auto">
            <CopyButton text={logText(job, lines)} />
          </div>
        )}
      </div>
      <CollapsibleContent className="pt-1">
        {query.isPending ? (
          <div className="space-y-2 py-1">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : (
          <>
            {hidden > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
                {t('showEarlier', { count: hidden })}
              </Button>
            )}
            <ol>
              {lines.slice(hidden).map((line) => {
                const Icon = LEVEL_ICON[line.level];
                return (
                  <li
                    key={line.id}
                    className="grid grid-cols-[3.5rem_1rem_minmax(0,1fr)_auto] items-start gap-3 rounded-lg px-2 py-1"
                  >
                    <span className="pt-0.5">
                      <AgentRunStepTime at={line.createdAt} start={start} />
                    </span>
                    <Icon aria-hidden className={cn('mt-0.5 size-4', LEVEL_TONE[line.level])} />
                    <p
                      dir="auto"
                      className={cn(
                        'text-sm break-words whitespace-pre-wrap',
                        line.level === 'error' && 'text-destructive-text',
                      )}
                    >
                      {line.message}
                    </p>
                    <span
                      className="pt-0.5 text-xs text-muted-foreground tabular-nums"
                      title={
                        line.count > 1
                          ? t('repeated', { count: line.count, time: formatDateTime(line.lastAt) })
                          : undefined
                      }
                    >
                      {line.count > 1 && `×${line.count}`}
                    </span>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
