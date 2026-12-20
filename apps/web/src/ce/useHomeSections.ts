'use client';

import { WorkflowIcon } from '@animateicons/react/lucide/workflow-icon';
import { useTranslations } from 'next-intl';
import type { HomeMenu, HomeSections } from '@/utils/homeSections';
import SettingsWorkflowsPreview from '@/features/settings/components/workflows/SettingsWorkflowsPreview';

// A self-hosted instance lists the core's menu, with a preview of the agent workflows of its
// projects after the schedules, as Pro lists them there. The hosted build can return it with
// spaces, groups and places of its own.
export default function useHomeSections(core: HomeMenu): HomeSections {
  const t = useTranslations('sections.settings');
  const at = core.sections.findIndex((section) => section.slug === 'schedules') + 1;
  const sections = [
    ...core.sections.slice(0, at),
    {
      slug: 'workflows',
      label: t('workflows.label'),
      icon: WorkflowIcon,
      group: 'ai-team',
      Component: SettingsWorkflowsPreview,
    },
    ...core.sections.slice(at),
  ];
  return { ...core, sections, pending: false };
}
