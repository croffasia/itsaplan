import PageSkeleton from '@/components/common/skeleton/PageSkeleton';

// The stand-in for a page of a workspace's All projects while its segment loads. It
// renders inside the Shell, so the sidebar and header stay put.
export default function Loading() {
  return <PageSkeleton />;
}
