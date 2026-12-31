import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReleaseDetail, TeamReleases } from '@/lib/api/endpoints/releases';
import { useDisplayDay } from '@/hooks/useDisplayDay';
import { Button } from '@/components/ui/button';
import SettingsSection from '@/components/common/page/SettingsSection';
import ReleaseModal from './ReleaseModal';
import { laterStages } from '../utils/stages';
import type { ReleaseEditor } from './ReleaseOverview';
import ReleaseStepForm from './ReleaseStepForm';
import ReleaseStepRow from './ReleaseStepRow';

export default function ReleaseChecklist({
  members,
  release,
  editor,
}: {
  members: TeamReleases['members'];
  release: ReleaseDetail;
  editor?: ReleaseEditor;
}) {
  const t = useTranslations('releases');
  const issue = useTranslations('issue');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<number>();
  const today = useDisplayDay()?.day;
  const future = laterStages(release.stage);
  const remove = release.steps.find((step) => step.id === removing);
  const owners = new Map(members.map((member) => [member.id, member.name]));
  const count = release.steps.filter((step) => step.done).length;

  return (
    <SettingsSection
      title={`${issue('addBar.checklist')} · ${count}/${release.steps.length}`}
      action={
        editor && (
          <Button
            variant="outline"
            size="sm"
            disabled={editor.pending}
            onClick={() => setAdding(true)}
          >
            <Plus />
            {t('addStep')}
          </Button>
        )
      }
    >
      {!release.steps.length && <p className="text-sm text-muted-foreground">{t('noSteps')}</p>}
      <ul className="divide-y divide-divider">
        {release.steps.map((step) => (
          <ReleaseStepRow
            key={step.id}
            step={step}
            today={today}
            owner={step.ownerUserId ? owners.get(step.ownerUserId) : undefined}
            editor={
              !step.requiredBefore || future.includes(step.requiredBefore) ? editor : undefined
            }
            remove={() => setRemoving(step.id)}
          />
        ))}
      </ul>
      {editor && adding && (
        <ReleaseStepForm
          members={members}
          release={release}
          editor={editor}
          onClose={() => setAdding(false)}
        />
      )}
      {editor && remove && (
        <ReleaseModal
          title={t('deleteStep')}
          version={release.version}
          pending={editor.pending}
          destructive
          onClose={() => setRemoving(undefined)}
          onSubmit={() =>
            editor.save({ action: 'deleteStep', stepId: remove.id }, () => setRemoving(undefined))
          }
        >
          <p dir="auto" className="wrap-anywhere">
            {remove.title}
          </p>
        </ReleaseModal>
      )}
    </SettingsSection>
  );
}
