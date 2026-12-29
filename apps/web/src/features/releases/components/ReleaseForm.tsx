import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Release, ReleaseFields, TeamReleases } from '@/lib/api/endpoints/releases';
import DatePill from '@/components/common/fields/DatePill';
import ReleaseModal from './ReleaseModal';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import ReleaseSelect from './ReleaseSelect';

export default function ReleaseForm({
  team,
  release,
  pending,
  onSubmit,
  onClose,
}: {
  team: TeamReleases;
  release?: Release;
  pending: boolean;
  onSubmit: (fields: ReleaseFields & { templateId?: number }) => void;
  onClose: () => void;
}) {
  const t = useTranslations('releases');
  const c = useTranslations('common');
  const init = useTranslations('initiatives');
  const [name, setName] = useState(release?.name ?? '');
  const [lead, setLead] = useState(release?.leadUserId ?? null);
  const [date, setDate] = useState(release?.targetDate ?? null);
  const [template, setTemplate] = useState<string | null>(null);

  function submit() {
    onSubmit({
      name: name.trim(),
      leadUserId: lead,
      targetDate: date,
      ...(template && { templateId: Number(template) }),
    });
  }

  return (
    <ReleaseModal
      title={release ? t('edit') : t('create')}
      submitLabel={release ? c('save') : t('create')}
      version={release?.version}
      pending={pending}
      disabled={!name.trim()}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <Label htmlFor="release-name">{c('name')}</Label>
          <Input
            autoFocus
            id="release-name"
            dir="auto"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <ReleaseSelect label={t('lead')} options={team.members} value={lead} onChange={setLead} />
        <DatePill value={date} onChange={setDate} placeholder={init('targetDate')} />
        {!release && team.releases.length > 0 && (
          <ReleaseSelect
            label={t('copy')}
            options={team.releases.map((item) => ({ id: String(item.id), name: item.name }))}
            value={template}
            onChange={setTemplate}
          />
        )}
      </div>
    </ReleaseModal>
  );
}
