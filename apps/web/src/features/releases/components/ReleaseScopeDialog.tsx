import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ReleaseIssue, ReleaseDetail } from '@/lib/api/endpoints/releases';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import ReleaseModal from './ReleaseModal';
import type { ReleaseEditor } from './ReleaseOverview';
import ReleaseIssuePicker from './ReleaseIssuePicker';

export default function ReleaseScopeDialog({
  teamId,
  release,
  editor,
  removing,
  onClose,
}: {
  teamId: number;
  release: ReleaseDetail;
  editor: ReleaseEditor;
  removing?: ReleaseIssue;
  onClose: () => void;
}) {
  const t = useTranslations('releases');
  const init = useTranslations('initiatives');
  const c = useTranslations('common');
  const [picked, setPicked] = useState<ReleaseIssue>();
  const [names, setNames] = useState('');
  const [reason, setReason] = useState('');
  const issue = removing ?? picked;
  const components = [
    ...new Set(
      names
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ];
  const tooLong = components.length > 20 || components.some((name) => name.length > 60);
  const frozen = release.stage !== 'planning';
  const title = removing ? t('remove') : init('issuesEmpty.add');

  function submit() {
    if (!issue) return;
    const fields = { issueId: issue.id, ...(frozen && { reason: reason.trim() }) };
    editor.save(
      removing ? { action: 'remove', ...fields } : { action: 'add', ...fields, components },
      onClose,
    );
  }

  return (
    <ReleaseModal
      title={title}
      version={release.version}
      pending={editor.pending}
      disabled={tooLong || (frozen && !reason.trim())}
      destructive={!!removing}
      onClose={onClose}
      onSubmit={issue ? submit : undefined}
    >
      {issue ? (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1 wrap-anywhere">
              <bdi>{issue.identifier}</bdi> · <bdi>{issue.title}</bdi>
            </span>
            {!removing && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPicked(undefined);
                  setNames('');
                  setReason('');
                }}
              >
                {c('back')}
              </Button>
            )}
          </div>
          {!removing && (
            <div className="space-y-2">
              <Label htmlFor="release-components">{t('components')}</Label>
              <Input
                id="release-components"
                aria-invalid={tooLong}
                aria-describedby="release-component-hint"
                dir="auto"
                value={names}
                onChange={(e) => setNames(e.target.value)}
              />
              <p
                id="release-component-hint"
                className={
                  tooLong ? 'text-xs text-destructive-text' : 'text-xs text-muted-foreground'
                }
              >
                {tooLong ? t('componentLimit') : t('componentHint')}
              </p>
            </div>
          )}
          {frozen && (
            <div className="space-y-2">
              <Label htmlFor="release-reason">{t('reason')}</Label>
              <Textarea
                id="release-reason"
                dir="auto"
                required
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          )}
        </div>
      ) : (
        <ReleaseIssuePicker teamId={teamId} included={release.issues} onPick={setPicked} />
      )}
    </ReleaseModal>
  );
}
