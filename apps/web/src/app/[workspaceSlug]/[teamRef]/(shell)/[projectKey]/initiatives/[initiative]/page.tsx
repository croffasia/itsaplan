import { notFound, redirect } from 'next/navigation';
import RequireFeature from '@/components/common/permissions/RequireFeature';
import InitiativesPage from '@/features/initiatives/InitiativesPage';
import InitiativesRedirect from '@/features/initiatives/InitiativesRedirect';
import InitiativeDetailPage from '@/features/initiatives/InitiativeDetailPage';
import {
  initiativesPath,
  isInitiativesView,
  isLegacyInitiativesTab,
  projectRefOf,
} from '@/utils/paths';

// One layout of the initiatives list, or one initiative. The status tab of an older link opens
// the remembered layout, `completed` with the finished statuses shown.
export default async function Page({
  params,
}: {
  params: Promise<{
    workspaceSlug: string;
    teamRef: string;
    projectKey: string;
    initiative: string;
  }>;
}) {
  const { workspaceSlug, teamRef, projectKey, initiative } = await params;
  if (isInitiativesView(initiative)) {
    return (
      <RequireFeature feature="initiatives">
        <InitiativesPage view={initiative} />
      </RequireFeature>
    );
  }
  if (isLegacyInitiativesTab(initiative)) {
    return (
      <RequireFeature feature="initiatives">
        <InitiativesRedirect
          search={initiative === 'completed' ? '?status=completed,canceled' : ''}
        />
      </RequireFeature>
    );
  }
  const id = Number(initiative);
  if (!Number.isInteger(id))
    redirect(initiativesPath(workspaceSlug, projectRefOf(teamRef, projectKey)));
  if (id <= 0) notFound();

  return (
    <RequireFeature feature="initiatives">
      <InitiativeDetailPage initiativeId={id} tab="overview" />
    </RequireFeature>
  );
}
