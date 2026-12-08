import { redirect } from 'next/navigation';
import { cyclePath, cyclesPath, projectRefOf } from '@/utils/paths';

// A cycle's report is in the sidebar of its page; a saved link to the report opens it.
export default async function Page({
  params,
}: {
  params: Promise<{ teamRef: string; projectKey: string; cycle: string }>;
}) {
  const { teamRef, projectKey, cycle } = await params;
  const ref = projectRefOf(teamRef, projectKey);
  const id = Number(cycle);
  redirect(Number.isInteger(id) && id > 0 ? cyclePath(ref, id) : cyclesPath(ref));
}
