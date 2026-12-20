'use client';

import { Fragment, type ReactNode } from 'react';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import GodSectionPage from './GodSectionPage';

// Holds a settings page back until its stored state has loaded, then renders the form
// keyed on that state: a save replaces the cache entry, so the key changes and the
// form remounts with fresh initial values instead of a stale "dirty" comparison.
// A form with its Save button in the page header renders the page itself. A form whose
// controls save on change passes `page`: the gate renders the page around it, so the
// scroll container is not remounted and a save deep in the page keeps its place.
export default function GodSettingsGate<T>({
  slug,
  data,
  page = false,
  children,
}: {
  slug: string;
  data: T | undefined;
  page?: boolean;
  children: (data: T) => ReactNode;
}) {
  if (!data) {
    return (
      <GodSectionPage slug={slug}>
        <ListSkeleton rows={5} rowClassName="h-12" />
      </GodSectionPage>
    );
  }
  const form = <Fragment key={JSON.stringify(data)}>{children(data)}</Fragment>;
  return page ? <GodSectionPage slug={slug}>{form}</GodSectionPage> : form;
}
