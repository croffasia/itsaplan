'use client';

import { WorkflowIcon } from '@animateicons/react/lucide/workflow-icon';
import { useTranslations } from 'next-intl';
import type { HomeMenu, HomeSection, HomeSections } from '@/utils/homeSections';
import RequestsPage from '@/features/requests/RequestsPage';
import SettingsWorkflowsPreview from '@/features/settings/components/workflows/SettingsWorkflowsPreview';

// A self-hosted instance lists the core's menu, with the page of the agents' requests and a preview
// of the agent workflows Pro adds after the schedules. The hosted build can return it with spaces, groups and places of its own.
export default function useHomeSections(core: HomeMenu): HomeSections {
  const t = useTranslations('sections.settings');
  const withRequests = core.sections.map((one) =>
    one.slug === 'requests' ? { ...one, Component: RequestsPage } : one,
  );
  const sections = insertAfter(withRequests, 'schedules', {
    slug: 'workflows',
    label: t('workflows.label'),
    icon: WorkflowIcon,
    group: 'ai-team',
    Component: SettingsWorkflowsPreview,
  });
  return { ...core, sections, pending: false };
}

function insertAfter(sections: HomeSection[], slug: string, section: HomeSection) {
  const at = sections.findIndex((one) => one.slug === slug) + 1;
  return [...sections.slice(0, at), section, ...sections.slice(at)];
}
