import { CheckCircle2, Circle, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReleaseDetail } from '@/lib/api/endpoints/releases';
import { cn } from '@/lib/utils';
import { formatDate } from '@/utils/dates';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import type { ReleaseEditor } from './ReleaseOverview';

export default function ReleaseStepRow({
  step,
  today,
  editor,
  owner,
  remove,
}: {
  step: ReleaseDetail['steps'][number];
  today?: string;
  editor?: ReleaseEditor;
  owner?: string;
  remove: () => void;
}) {
  const t = useTranslations('releases');
  const Icon = step.done ? CheckCircle2 : Circle;
  return (
    <li className="flex items-start gap-2 py-2 text-sm">
      {editor ? (
        <Checkbox
          className="mt-1"
          checked={step.done}
          aria-label={step.title}
          disabled={editor.pending}
          onCheckedChange={(value) =>
            editor.save({ action: 'check', stepId: step.id, done: value === true })
          }
        />
      ) : (
        <span role="checkbox" aria-readonly aria-checked={step.done} aria-label={step.title}>
          <Icon className="mt-1 size-4 text-muted-foreground" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p
          dir="auto"
          className={cn('wrap-anywhere', step.done && 'text-muted-foreground line-through')}
        >
          {step.title}
        </p>
        <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
          {owner && <bdi className="wrap-anywhere">{owner}</bdi>}
          {step.dueDate && (
            <time
              className={cn(!step.done && today && step.dueDate < today && 'text-destructive-text')}
              dateTime={step.dueDate}
            >
              {formatDate(step.dueDate)}
            </time>
          )}
          {step.requiredBefore && (
            <span>{t('before', { stage: t(`stages.${step.requiredBefore}`) })}</span>
          )}
        </div>
      </div>
      {editor && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('deleteStep')}
          disabled={editor.pending}
          onClick={remove}
        >
          <Trash2 />
        </Button>
      )}
    </li>
  );
}
