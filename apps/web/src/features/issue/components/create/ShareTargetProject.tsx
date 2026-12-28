import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import ShareTargetPicker from './ShareTargetPicker';
import { Button } from '@/components/ui/button';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { ProjectAccessCtx } from '@/context/shellContext';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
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
  const [pickedId, setPickedId] = useState<number>();
  const [step, setStep] = useState<'pick' | ProjectScaffold | 'done'>('pick');
  const claimed = useRef(false);
  const choices =
    projects.data?.filter((p) => !p.isHidden && !p.archivedAt && p.canReadWorkItems !== false) ??
    [];
  const loading = projects.isPending || session.isPending || (session.data && prefs.isPending);
  const busy = step !== 'pick';
  // Pin the review to its original project. A refresh must neither replace the
  // destination nor unmount the editor and lose the user's changes.
  const editing = typeof step === 'object' ? step : undefined;
  const selected =
    editing?.project ??
    (pickedId != null
      ? choices.find((p) => p.id === pickedId)
      : (choices.find((p) => p.id === prefs.data?.lastProjectId) ??
        choices.find((p) => p.isFavorite) ??
        choices[0]));
  const project = useProjectQuery(loading ? null : (selected?.ref ?? null));
  const target =
    project.data?.project.id === selected?.id && project.data?.project.ref === selected?.ref
      ? project.data
      : undefined;

  function reviewError(hasFiles: boolean) {
    if (projects.isError || project.isError || (project.data && !target))
      return common('genericError');
    if (!loading && !choices.length) return t('shareTarget.noProject');
    if (target && !viewerCan(target, 'work_items', 'create')) return t('shareTarget.denied');
    if (target && hasFiles && !viewerCan(target, 'work_items', 'edit'))
      return t('shareTarget.cannotAttach');
    return null;
  }

  // Files can be added or removed in the issue form before the share is claimed.
  async function beforeCreate(hasFiles: boolean) {
    const reason = reviewError(hasFiles);
    if (reason) throw new Error(reason);
    if (!target || !choices.some((p) => p.ref === target.project.ref && p.id === target.project.id))
      throw new Error(common('genericError'));
    if (claimed.current) return;
    claimed.current = await draft.claim().catch(() => false);
    // Keep the edited issue open on expiration or a temporary storage failure.
    if (!claimed.current) throw new Error(t('shareTarget.unavailable'));
  }

  const error = reviewError(draft.files.length > 0);

  return (
    <>
      <ShareTargetPicker
        draft={draft}
        choices={editing ? [editing.project] : choices}
        selected={selected?.ref}
        loading={!!loading}
        busy={busy}
        onPick={(ref) => setPickedId(choices.find((p) => p.ref === ref)?.id)}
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
            setPickedId(target.project.id);
            setStep(target);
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
      {editing && (
        <ProjectAccessCtx.Provider value={editing}>
          <DialogPlaceProvider value={projectPlace(editing.project)}>
            <NewIssueModal
              project={{ ...editing, issues: [], plannedCycles: [] }}
              defaults={{ title: draft.title, description: draft.description }}
              initialFiles={draft.files}
              beforeCreate={beforeCreate}
              onClose={() => setStep('pick')}
              onCreated={(created) => {
                setStep('done');
                router.replace(
                  issuePath(
                    editing.project.workspaceSlug,
                    editing.project.ref,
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
