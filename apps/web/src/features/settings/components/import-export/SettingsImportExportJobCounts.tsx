import { useTranslations } from 'next-intl';
import type { ImportEntityType, ImportJob } from '@/lib/api/endpoints/importExport';
import { Progress } from '@/components/ui/progress';

const ENTITY_ORDER: ImportEntityType[] = [
  'issue',
  'comment',
  'label',
  'state',
  'cycle',
  'attachment',
  'checklist',
  'custom_field',
  'issue_type',
  'initiative',
  'worklog',
];

// Only some sources bring these, so they show once a job has found any.
const SOURCE_SPECIFIC = new Set<ImportEntityType>(['issue_type', 'initiative', 'worklog']);

// Per-entity progress: how many the discover phase found in the source against how many
// exist here so far. Attachments are listed during create; their count here is the
// files the attachments phase downloaded and stored.
export default function SettingsImportExportJobCounts({ counts }: { counts: ImportJob['counts'] }) {
  const t = useTranslations('settings.importExport');
  return (
    <div>
      <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
        {ENTITY_ORDER.map((type) => {
          const { created, discovered } = counts[type];
          if (SOURCE_SPECIFIC.has(type) && discovered === 0) return null;
          const pct = discovered > 0 ? Math.round((created / discovered) * 100) : 0;
          return (
            <div key={type} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{t(`entities.${type}`)}</span>
                <span className="font-medium">
                  {discovered > 0 ? `${created}/${discovered}` : t('countsNotDiscovered')}
                </span>
              </div>
              <Progress value={pct} className="h-1.5" />
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[10px] text-muted-foreground">{t('countsLegend')}</p>
    </div>
  );
}
