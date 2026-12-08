'use client';

import { useParams } from 'next/navigation';
import SettingsExtraSectionPage from '@/features/settings/SettingsExtraSectionPage';
import ProjectAiAgentsSection from '@/features/teams/components/ai-agents/ProjectAiAgentsSection';

// /agents/new and /agents/:id open an agent on the agents page. Any other segment is a
// section a build adds to the AI Team group, and a section with `subpages` also answers the
// paths below it and reads them itself.
export default function Page() {
  const { section, rest } = useParams<{ section: string; rest?: string[] }>();
  if (!rest?.length && (section === 'new' || /^\d+$/.test(section))) {
    return <ProjectAiAgentsSection />;
  }
  return <SettingsExtraSectionPage slug={section} group="ai-team" deeper={!!rest?.length} />;
}
