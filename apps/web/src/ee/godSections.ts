import { MessagesSquare } from 'lucide-react';
import type { GodSection } from '@/utils/godSections';
import { godSections as coreGodSections } from '@/ce';
import GodAuditLogPage from './audit-log/GodAuditLogPage';
import GodMattermostPage from './mattermost/GodMattermostPage';
import proEdition from './proEdition';

// The core's list, with the edition's audit log in place of the preview of it, and the
// instance Mattermost server among the integrations.
export default function godSections(core: GodSection[]): GodSection[] {
  const sections = coreGodSections(core);
  if (!proEdition) return sections;
  const withPages = sections.map((section) =>
    section.slug === 'audit-log' ? { ...section, Component: GodAuditLogPage } : section,
  );
  // Listed with the instance's other chat integrations, after Discord.
  const afterDiscord = withPages.findIndex((section) => section.slug === 'discord') + 1;
  const mattermost: GodSection = {
    slug: 'mattermost',
    group: 'instance',
    icon: MessagesSquare,
    integration: true,
    Component: GodMattermostPage,
  };
  return [...withPages.slice(0, afterDiscord), mattermost, ...withPages.slice(afterDiscord)];
}
