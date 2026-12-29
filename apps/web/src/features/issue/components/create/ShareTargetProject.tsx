import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { ProjectAccessCtx } from '@/context/shellContext';
import { useSession } from '@/lib/auth-client';
import { useAccountPreferencesQuery } from '@/services/preferences.service';
import { projectQuery, useProjectQuery, useProjectsQuery } from '@/services/projects.service';
import { projectPlace } from '@/utils/dialogPlace';
import { issuePath } from '@/utils/paths';
import { viewerCan } from '@/utils/permissions';
import type { SharedDraft } from '../../utils/sharedDraft';
import NewIssueModal, { type NewIssueDraft } from './NewIssueModal';
import ShareTargetCard from './ShareTargetCard';

export default function ShareTargetProject({ draft }: { draft: SharedDraft }) {
  const t = useTranslations('issue.shareTarget');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();
  const prefs = useAccountPreferencesQuery();
  const projects = useProjectsQuery();
  // Held once chosen, so a refetch of the list never moves an open form to another project.
  const [projectRef, setProjectRef] = useState<string | null>(null);
  const [content, setContent] = useState<NewIssueDraft>(draft);
  const [closed, setClosed] = useState(false);
  const claimed = useRef(false);
  const left = useRef(false);
  const { data: project, isLoadingError } = useProjectQuery(projectRef);

  const choices =
    projects.data?.filter((p) => !p.isHidden && !p.archivedAt && p.canReadWorkItems !== false) ??
    [];
  const loading = projects.isPending || session.isPending || (session.data && prefs.isPending);
  const first =
    choices.find((p) => p.id === prefs.data?.lastProjectId) ??
    choices.find((p) => p.isFavorite) ??
    choices[0];
  if (projectRef === null && !loading && first) setProjectRef(first.ref);

  async function claim() {
    if (!claimed.current) claimed.current = await draft.claim().catch(() => false);
    return claimed.current;
  }

  async function discard() {
    left.current = true;
    setClosed(true);
    await claim();
    router.replace('/');
  }

  let failure: string | null = null;
  if (projects.isLoadingError || isLoadingError) failure = tCommon('genericError');
  else if (!loading && !projectRef && !first) failure = t('noProject');

  if (closed) return null;

  if (failure || !project)
    return <ShareTargetCard failure={failure} onClose={() => void discard()} />;

  const canCreate = viewerCan(project, 'work_items', 'create');
  const canAttach = viewerCan(project, 'work_items', 'edit');

  return (
    <ProjectAccessCtx.Provider value={project}>
      <DialogPlaceProvider value={projectPlace(project.project)}>
        <NewIssueModal
          key={projectRef}
          project={{ ...project, issues: [], plannedCycles: [] }}
          defaults={{ title: content.title, description: content.description }}
          initialFiles={content.files}
          refusal={(hasFiles) => {
            if (!canCreate) return t('denied');
            return hasFiles && !canAttach ? t('cannotAttach') : null;
          }}
          beforeCreate={async () => {
            // The form stays open on an expired share or a storage failure.
            if (!(await claim())) throw new Error(t('unavailable'));
          }}
          createOnEnter={false}
          projectChoices={choices}
          onProjectChange={async (projectId, written) => {
            const picked = choices.find((p) => p.id === projectId);
            if (!picked) return;
            await queryClient.ensureQueryData(projectQuery(picked.ref));
            setContent(written);
            setProjectRef(picked.ref);
          }}
          onClose={() => void discard()}
          onCreated={(created) => {
            // The form was closed while the issue was being created.
            if (left.current) return;
            setClosed(true);
            const { workspaceSlug, ref } = project.project;
            router.replace(issuePath(workspaceSlug, ref, created.sequenceNumber));
          }}
        />
      </DialogPlaceProvider>
    </ProjectAccessCtx.Provider>
  );
}
