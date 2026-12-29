import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ReleaseDetail, ReleaseStage, TeamReleases } from '@/lib/api/endpoints/releases';
import DatePill from '@/components/common/fields/DatePill';
import ReleaseModal from './ReleaseModal';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { laterStages } from '../utils/stages';
import type { ReleaseEditor } from './ReleaseOverview';
import ReleaseSelect from './ReleaseSelect';

export default function ReleaseStepForm({
  members,
  release,
  editor,
  onClose,
}: {
  members: TeamReleases['members'];
  release: ReleaseDetail;
  editor: ReleaseEditor;
  onClose: () => void;
}) {
  const t = useTranslations('releases');
  const c = useTranslations('common');
  const issue = useTranslations('issue');
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [stage, setStage] = useState<ReleaseStage | null>(null);

  function submit() {
    editor.save(
      {
        action: 'step',
        title: title.trim(),
        ownerUserId: owner,
        dueDate: date,
        requiredBefore: stage,
      },
      onClose,
    );
  }

  return (
    <ReleaseModal
      title={t('addStep')}
      version={release.version}
      pending={editor.pending}
      disabled={!title.trim()}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <Label htmlFor="release-step">{c('name')}</Label>
          <Input
            autoFocus
            id="release-step"
            dir="auto"
            maxLength={240}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <ReleaseSelect label={c('owner')} options={members} value={owner} onChange={setOwner} />
        <DatePill value={date} onChange={setDate} placeholder={issue('fields.dueDate')} />
        <ReleaseSelect
          label={t('required')}
          options={laterStages(release.stage).map((id) => ({ id, name: t(`stages.${id}`) }))}
          value={stage}
          onChange={setStage}
        />
      </div>
    </ReleaseModal>
  );
}
