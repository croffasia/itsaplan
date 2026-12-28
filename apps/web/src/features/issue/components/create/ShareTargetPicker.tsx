import { useTranslations } from 'next-intl';
import { Paperclip } from 'lucide-react';
import type { Project } from '@/lib/api/endpoints/projects';
import type { SharedDraft } from '../../utils/sharedDraft';

export default function ShareTargetPicker({
  draft,
  choices,
  selected,
  loading,
  busy,
  onPick,
}: {
  draft: SharedDraft;
  choices: Project[];
  selected?: string;
  loading: boolean;
  busy: boolean;
  onPick: (ref: string) => void;
}) {
  const t = useTranslations('issue');
  const common = useTranslations('common');
  return (
    <>
      <div className="space-y-1 rounded-lg bg-muted p-3 text-sm">
        <p dir="auto" className="line-clamp-3 font-medium wrap-anywhere">
          {draft.title}
        </p>
        {draft.files.map((file, i) => (
          <div key={i} className="flex items-center gap-2 text-muted-foreground">
            <Paperclip className="size-3.5 shrink-0" />
            <span dir="auto" className="truncate">
              {file.name}
            </span>
          </div>
        ))}
      </div>
      {loading ? (
        <p role="status">{common('loading')}</p>
      ) : (
        choices.length > 0 && (
          <label className="grid gap-2 text-sm font-medium">
            {t('actions.moveChooseProject')}
            <select
              className="h-11 w-full min-w-0 rounded-md border bg-background px-2 text-base"
              value={selected ?? ''}
              disabled={busy}
              onChange={(e) => onPick(e.target.value)}
            >
              {!selected && (
                <option value="" disabled>
                  {t('actions.moveChooseProject')}
                </option>
              )}
              {choices.map((p) => (
                <option key={p.id} value={p.ref}>
                  {p.name} · {p.workspaceSlug} / {p.ref}
                </option>
              ))}
            </select>
          </label>
        )
      )}
    </>
  );
}
