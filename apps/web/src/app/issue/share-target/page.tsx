import ShareTargetPage from '@/features/issue/ShareTargetPage';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string | string[] }>;
}) {
  const { draft } = await searchParams;
  const id = typeof draft === 'string' ? draft : '';
  return <ShareTargetPage key={id} id={id} />;
}
