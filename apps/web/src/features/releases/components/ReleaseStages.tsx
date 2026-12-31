import { useState } from 'react';
import { CheckCircle2, Circle, CircleDot } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { releaseStages, type ReleaseDetail } from '@/lib/api/endpoints/releases';
import { cn } from '@/lib/utils';
import ReleaseModal from './ReleaseModal';
import { Button } from '@/components/ui/button';
import { laterStages, stageBlocked } from '../utils/stages';
import type { ReleaseEditor } from './ReleaseOverview';

export default function ReleaseStages({
  release,
  editor,
}: {
  release: ReleaseDetail;
  editor?: ReleaseEditor;
}) {
  const t = useTranslations('releases');
  const [confirm, setConfirm] = useState(false);
  const next = laterStages(release.stage)[0];
  const blocked = stageBlocked(release);
  const current = releaseStages.indexOf(release.stage);
  const advance = next && t('advance', { stage: t(`stages.${next}`) });
  const hint = next === 'released' ? t('finish') : t('freeze');

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted p-3">
        <ol className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {releaseStages.map((stage, i) => {
            let Icon = Circle;
            if (i < current) Icon = CheckCircle2;
            if (i === current) Icon = CircleDot;
            return (
              <li
                key={stage}
                aria-current={i === current ? 'step' : undefined}
                className={cn(
                  'inline-flex items-center gap-1.5',
                  i === current ? 'font-semibold' : 'text-muted-foreground',
                )}
              >
                <Icon className="size-4" />
                {t(`stages.${stage}`)}
              </li>
            );
          })}
        </ol>
        {editor && next && (
          <Button size="sm" disabled={blocked || editor.pending} onClick={() => setConfirm(true)}>
            {advance}
          </Button>
        )}
      </div>
      {blocked && next && (
        <p className="text-sm text-muted-foreground">
          {t('blocked', { stage: t(`stages.${next}`) })}
        </p>
      )}
      {editor && next && confirm && (
        <ReleaseModal
          title={advance}
          version={release.version}
          pending={editor.pending}
          disabled={blocked}
          onClose={() => setConfirm(false)}
          onSubmit={() => editor.save({ action: 'stage', stage: next }, () => setConfirm(false))}
        >
          <p dir="auto" className="mb-2 font-medium wrap-anywhere">
            {release.name}
          </p>
          {hint}
        </ReleaseModal>
      )}
    </section>
  );
}
