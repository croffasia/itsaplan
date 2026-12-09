// "project.member.role_changed" -> "Project member role changed". The action names are the
// api's (modules/audit-log/events.ts); one readable sentence each needs no table of copy.
export function auditActionLabel(action: string): string {
  const text = action
    .replace(/[._]/g, ' ')
    .replace(/\bai\b/g, 'AI')
    .replace(/\bmcp\b/g, 'MCP');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// The details a reader can act on, as "name: value" pairs; ids stay for the export.
export function auditDetails(details: Record<string, unknown>): string {
  return Object.entries(details)
    .filter(([name]) => !name.endsWith('Id'))
    .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(', ') : String(value)}`)
    .join(' · ');
}
