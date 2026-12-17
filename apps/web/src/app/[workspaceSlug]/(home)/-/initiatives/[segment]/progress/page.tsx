import { notFound } from 'next/navigation';
import InitiativeDetailPage from '@/features/initiatives/InitiativeDetailPage';

export default async function Page({ params }: { params: Promise<{ segment: string }> }) {
  const id = Number((await params).segment);
  if (!Number.isInteger(id) || id <= 0) notFound();
  return <InitiativeDetailPage initiativeId={id} tab="progress" home />;
}
