import type { GodSection } from '@/utils/godSections';
import { godSections as coreGodSections } from '@/ce';
import GodAuditLogPage from './audit-log/GodAuditLogPage';
import proEdition from './proEdition';

// The core's list, with the edition's audit log in place of the preview of it.
export default function godSections(core: GodSection[]): GodSection[] {
  const sections = coreGodSections(core);
  if (!proEdition) return sections;
  return sections.map((section) =>
    section.slug === 'audit-log' ? { ...section, Component: GodAuditLogPage } : section,
  );
}
