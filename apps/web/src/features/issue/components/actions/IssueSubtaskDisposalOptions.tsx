import type { SubtaskMode } from '@/lib/api/endpoints/issues';
import { Button } from '@/components/ui/button';
import RadioOptions from '@/components/common/inputs/RadioOptions';
import { useTranslations } from 'next-intl';

export interface SubtaskDisposalOption {
  mode: SubtaskMode;
  label: string;
  hint: string;
}

// The subtask choice as radio options. The picked new parent is shown inside the
// reassign option, with a way to pick another.
export default function IssueSubtaskDisposalOptions({
  name,
  legend,
  options,
  mode,
  newParent,
  onSelect,
}: {
  name: string;
  legend: string;
  options: SubtaskDisposalOption[];
  mode: SubtaskMode | null;
  newParent: { identifier: string; title: string } | null;
  // 'reassign' is selected again to change the new parent.
  onSelect: (mode: SubtaskMode) => void;
}) {
  const t = useTranslations('issue.subtaskDisposal');
  const newParentDetail = newParent && (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <span className="shrink-0 whitespace-nowrap text-muted-foreground">{t('newParent')}</span>
      <span className="flex min-w-0 items-center gap-1.5 rounded-md bg-background px-2 py-0.5">
        <span dir="ltr" className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {newParent.identifier}
        </span>
        <span dir="auto" className="truncate">
          {newParent.title}
        </span>
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="h-6 shrink-0 px-2"
        onClick={() => onSelect('reassign')}
      >
        {t('change')}
      </Button>
    </div>
  );
  return (
    <RadioOptions
      name={name}
      legend={legend}
      options={options.map((option) => ({
        value: option.mode,
        label: option.label,
        hint: option.hint,
        detail: option.mode === 'reassign' ? newParentDetail : undefined,
      }))}
      value={mode}
      onSelect={onSelect}
    />
  );
}
