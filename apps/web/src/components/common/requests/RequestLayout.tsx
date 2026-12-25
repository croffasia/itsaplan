'use client';

import type { ReactNode } from 'react';

// A request read as a conversation in `children`, answered in `dock`, with its details in `rail`.
// Mount it in a flex row that is a `@container`: its width decides whether the rail is shown.
export default function RequestLayout({
  dock,
  rail,
  railLabel,
  children,
}: {
  dock?: ReactNode;
  rail: ReactNode;
  railLabel: string;
  children: ReactNode;
}) {
  return (
    <>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-6 @2xl:px-8 @2xl:pt-7">
          <div className="mx-auto max-w-3xl">{children}</div>
        </div>
        {dock}
      </div>
      <aside
        aria-label={railLabel}
        className="hidden w-84 shrink-0 overflow-y-auto bg-sidebar/60 px-5 pt-5 pb-6 @4xl:block"
      >
        {rail}
      </aside>
    </>
  );
}
