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
  const docs = useDocumentsOfWorkspace(teamRef);
  const teamName =
    useTeamsQuery().data?.find(
      (team) => team.workspaceSlug === ws && (team.ref === teamRef || String(team.id) === teamRef),
    )?.name ?? '';
  useDocumentTitle(titlePath(t('title'), teamName));

  return (
    <DocumentsWorkspaceHome
      teamName={teamName}
      subtitle={t.rich('workspace.teamSubtitle', {
        team: teamName,
        name: (chunks) => <DocumentsTeamLabel name={teamName}>{chunks}</DocumentsTeamLabel>,
      })}
      docs={docs}
    />
  );
}
