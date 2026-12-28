import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import ShareTargetPicker from './ShareTargetPicker';
import { Button } from '@/components/ui/button';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { ProjectAccessCtx } from '@/context/shellContext';
import { useSession } from '@/lib/auth-client';
import { useAccountPreferencesQuery } from '@/services/preferences.service';
import { useProjectQuery, useProjectsQuery } from '@/services/projects.service';
import { projectPlace } from '@/utils/dialogPlace';
import { issuePath } from '@/utils/paths';
import { viewerCan } from '@/utils/permissions';
import type { SharedDraft } from '../../utils/sharedDraft';
import NewIssueModal from './NewIssueModal';

export default function ShareTargetProject({ draft }: { draft: SharedDraft }) {
  const t = useTranslations('issue');
  const common = useTranslations('common');
  const router = useRouter();
  const session = useSession();
  const prefs = useAccountPreferencesQuery();
  const projects = useProjectsQuery();
  const [picked, setPicked] = useState('');
  const [step, setStep] = useState<'pick' | 'edit' | 'done'>('pick');
  const claimed = useRef(false);
  const choices =
    projects.data?.filter((p) => !p.isHidden && !p.archivedAt && p.canReadWorkItems !== false) ??
    [];
  const loading = projects.isPending || session.isPending || (session.data && prefs.isPending);
  const selected =
    picked ||
    (
      choices.find((p) => p.id === prefs.data?.lastProjectId) ??
      choices.find((p) => p.isFavorite) ??
      choices[0]
    )?.ref;
  const project = useProjectQuery(loading ? null : (selected ?? null));
  const target = project.data;
  const busy = step !== 'pick';

  async function beforeCreate() {
    if (claimed.current) return;
    claimed.current = await draft.claim().catch(() => false);
    // Keep the edited issue open on expiration or a temporary storage failure.
    if (!claimed.current) throw new Error(t('shareTarget.unavailable'));
  }

  const error =
    projects.isError || project.isError
      ? common('genericError')
      : !loading && !choices.length
        ? t('shareTarget.noProject')
        : target && !viewerCan(target, 'work_items', 'create')
          ? t('shareTarget.denied')
          : target && draft.files.length && !viewerCan(target, 'work_items', 'edit')
            ? t('shareTarget.cannotAttach')
            : null;

  return (
    <>
      <ShareTargetPicker
        draft={draft}
        choices={choices}
        selected={selected}
        loading={!!loading}
        busy={busy}
        onPick={setPicked}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="grid gap-2">
        <Button
          size="lg"
          disabled={!target || !!error || busy || !!loading}
          onClick={() => {
            if (!target) return;
            setPicked(target.project.ref);
            setStep('edit');
          }}
        >
          {t('shareTarget.review')}
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={async () => {
            setStep('done');
            if (!claimed.current) await draft.claim().catch(() => false);
            router.replace('/');
          }}
        >
          {t('shareTarget.discard')}
        </Button>
      </div>
      {step === 'edit' && target && (
        <ProjectAccessCtx.Provider value={target}>
          <DialogPlaceProvider value={projectPlace(target.project)}>
            <NewIssueModal
              project={{ ...target, issues: [], plannedCycles: [] }}
              defaults={{ title: draft.title, description: draft.description }}
              initialFiles={draft.files}
              beforeCreate={beforeCreate}
              onClose={() => setStep('pick')}
              onCreated={(created) => {
                setStep('done');
                router.replace(
                  issuePath(
                    target.project.workspaceSlug,
                    target.project.ref,
                    created.sequenceNumber,
                  ),
                );
              }}
            />
          </DialogPlaceProvider>
        </ProjectAccessCtx.Provider>
      )}
    </>
  );
}
