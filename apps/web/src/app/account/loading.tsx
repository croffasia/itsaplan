import PageSkeleton from '@/components/common/skeleton/PageSkeleton';

// The stand-in for the account routes, which render outside the app shell. It repeats
// FullPageView's chrome — the top bar, the sidebar and the centered column — so the bar
// does not appear only once the page has loaded.
export default function Loading() {
  return (
    <div className="min-h-svh bg-background">
      <div className="h-12 border-b" />
      <div className="flex flex-col lg:flex-row">
        <div className="shrink-0 border-b lg:h-[calc(100svh-3rem)] lg:w-56 lg:border-e lg:border-b-0" />
        <PageSkeleton className="max-w-3xl" />
      </div>
    </div>
  );
}
