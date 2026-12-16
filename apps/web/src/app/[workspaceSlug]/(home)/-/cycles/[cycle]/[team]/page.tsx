import { notFound } from 'next/navigation';
import CyclesHomePage from '@/features/cycles/CyclesHomePage';

// The velocity of one team's team cycles, under the Velocity tab of the cycles under Home.
export default async function Page({
  params,
}: {
  params: Promise<{ cycle: string; team: string }>;
}) {
  const { cycle, team } = await params;
  if (cycle !== 'velocity') notFound();
  return <CyclesHomePage tab="velocity" teamRef={decodeURIComponent(team)} />;
}
