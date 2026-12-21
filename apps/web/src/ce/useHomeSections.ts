'use client';

import { ClipboardListIcon } from '@animateicons/react/lucide/clipboard-list-icon';
import { WorkflowIcon } from '@animateicons/react/lucide/workflow-icon';
import { useTranslations } from 'next-intl';
import type { HomeMenu, HomeSection, HomeSections } from '@/utils/homeSections';
import SettingsFormsRequestsPreview from '@/features/settings/components/forms/SettingsFormsRequestsPreview';
import SettingsWorkflowsPreview from '@/features/settings/components/workflows/SettingsWorkflowsPreview';

// A self-hosted instance lists the core's menu, with previews of what Pro lists there: the
// requests of the workspace's projects on the rail after the inbox, and the agent workflows of its
// projects after the schedules. The hosted build can return it with spaces, groups and places of
// its own.
export default function useHomeSections(core: HomeMenu): HomeSections {
  const tNav = useTranslations('nav');
  const t = useTranslations('sections.settings');
  const withRequests = insertAfter(core.sections, 'inbox', {
    slug: 'requests',
    label: tNav('allRequests'),
    icon: ClipboardListIcon,
    Component: SettingsFormsRequestsPreview,
  });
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
