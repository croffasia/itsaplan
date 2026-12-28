'use client';

import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useTeamsQuery } from '@/services/teams.service';
import DocumentsTeamLabel from './components/DocumentsTeamLabel';
import DocumentsWorkspaceHome from './components/workspace/DocumentsWorkspaceHome';
import { useDocumentsOfWorkspace } from './hooks/useDocumentsOfWorkspace';

// Docs home of one team: what Docs home in Home shows, for the team's projects only.
export default function DocumentsWorkspaceTeamPage() {
  const t = useTranslations('documents');
  const ws = useWorkspaceSlug();
  const teamRef = decodeURIComponent(useParams<{ teamRef: string }>().teamRef);
  const docs = useDocumentsOfWorkspace({ teamRef });
  const team = useTeamsQuery().data?.find(
    (one) => one.workspaceSlug === ws && (one.ref === teamRef || String(one.id) === teamRef),
  );
  const teamName = team?.name ?? '';
  useDocumentTitle(titlePath(t('title'), teamName));

  return (
    <DocumentsWorkspaceHome
      current={teamName}
      subtitle={t.rich('workspace.teamSubtitle', {
        team: teamName,
        name: (chunks) => (
          <DocumentsTeamLabel name={teamName} image={team?.image ?? null}>
            {chunks}
          </DocumentsTeamLabel>
        ),
      })}
      docs={docs}
    />
  );
}
