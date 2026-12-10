'use client';

import { useParams } from 'next/navigation';
import SettingsExtraSectionPage from '@/features/settings/SettingsExtraSectionPage';

// A catch-all, so a section with `subpages` can hold pages below /:section; the section reads
// them from the path.
export default function Page() {
  const { section, rest } = useParams<{ section: string; rest?: string[] }>();
  return <SettingsExtraSectionPage slug={section} group="work" deeper={!!rest?.length} />;
}
