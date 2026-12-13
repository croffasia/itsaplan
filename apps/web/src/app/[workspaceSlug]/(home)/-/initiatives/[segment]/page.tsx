import { notFound, redirect } from 'next/navigation';
import InitiativesHomePage from '@/features/initiatives/InitiativesHomePage';
import InitiativeDetailPage from '@/features/initiatives/InitiativeDetailPage';
import { homeInitiativesPath, isInitiativesView } from '@/utils/paths';

// One layout of the initiatives under Home, or one initiative.
export default async function Page({
  params,
}: {
  params: Promise<{ workspaceSlug: string; segment: string }>;
}) {
  const { workspaceSlug, segment } = await params;
  if (isInitiativesView(segment)) return <InitiativesHomePage view={segment} />;
  const id = Number(segment);
  if (!Number.isInteger(id)) redirect(homeInitiativesPath(workspaceSlug));
  if (id <= 0) notFound();
  return <InitiativeDetailPage initiativeId={id} tab="overview" home />;
}
