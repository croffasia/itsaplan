'use client';

import { Workflow } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { HomeMenu, HomeSections } from '@/utils/homeSections';
import SettingsWorkflowsPreview from '@/features/settings/components/workflows/SettingsWorkflowsPreview';

// A self-hosted instance lists the core's menu under Home, with a preview of the agent workflows
// of its projects after the schedules, as Pro lists them there. The hosted build can return it
// with places and groups of its own.
export default function useHomeSections(core: HomeMenu): HomeSections {
  const t = useTranslations('sections.settings');
  const at = core.sections.findIndex((section) => section.slug === 'schedules') + 1;
  const sections = [
    ...core.sections.slice(0, at),
    {
      slug: 'workflows',
      label: t('workflows.label'),
      icon: Workflow,
      group: 'ai-team',
      Component: SettingsWorkflowsPreview,
    },
    ...core.sections.slice(at),
  ];
  return { ...core, sections, pending: false };
}
