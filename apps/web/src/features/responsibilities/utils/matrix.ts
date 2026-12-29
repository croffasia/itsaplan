import {
  roles,
  type MatrixIssue,
  type MatrixPage,
  type MatrixProject,
  type Responsibility,
} from '@/lib/api/endpoints/responsibilities';

export type MatrixRow = { project: MatrixProject; issue: MatrixIssue };
export interface Filters {
  project: string;
  member: string;
  initiative: string;
  status: string;
  role: Responsibility | '';
  gaps: boolean;
  search: string;
}
export const emptyFilters: Filters = {
  project: '',
  member: '',
  initiative: '',
  status: '',
  role: '',
  gaps: false,
  search: '',
};

// Never combine earlier pages with a different set of permissions, role mappings or members.
export function matrixProjects(pages: MatrixPage[]): MatrixProject[] | null {
  const projects = (pages[0]?.projects ?? []).map((p) => ({ ...p, issues: [...p.issues] }));
  for (const page of pages.slice(1)) {
    if (page.projects.length !== projects.length) return null;
    for (const [index, batch] of page.projects.entries()) {
      const project = projects[index]!;
      if (
        project.id !== batch.id ||
        project.canReadInitiatives !== batch.canReadInitiatives ||
        project.canEdit !== batch.canEdit ||
        project.canConfigure !== batch.canConfigure ||
        project.ref !== batch.ref ||
        JSON.stringify(project.config) !== JSON.stringify(batch.config) ||
        JSON.stringify(project.members) !== JSON.stringify(batch.members) ||
        JSON.stringify(project.fields) !== JSON.stringify(batch.fields)
      )
        return null;
      project.issues.push(...batch.issues);
    }
  }
  return projects;
}

export function matches({ project, issue }: MatrixRow, f: Filters) {
  if (f.project && String(project.id) !== f.project) return false;
  if (f.status && issue.status !== f.status) return false;
  if (f.initiative && String(issue.initiative?.id) !== f.initiative) return false;
  if (
    f.search &&
    ![issue.identifier, issue.title, project.name, project.ref].some((text) =>
      text.toLowerCase().includes(f.search.trim().toLowerCase()),
    )
  )
    return false;
  const selected = f.role ? [f.role] : roles;
  if (f.member && !selected.some((role) => issue[role].includes(f.member))) return false;
  if (f.gaps) {
    if (f.role) return issue[f.role].length === 0 || issue.unavailable.includes(f.role);
    return (
      !issue.responsible.length ||
      !issue.owner.length ||
      issue.unavailable.includes('responsible') ||
      issue.unavailable.includes('owner')
    );
  }
  return !f.role || issue[f.role].length > 0;
}

export function roleValue(
  { project, issue }: MatrixRow,
  role: Responsibility,
  labels: { unavailable: string; unmapped: string; missing: string },
) {
  if (project.config[role] === null) return labels.unmapped;
  const names = issue[role].map(
    (id) => project.members.find((m) => m.id === id)?.name ?? labels.unavailable,
  );
  if (issue.unavailable.includes(role)) names.push(labels.unavailable);
  return names.join(', ') || labels.missing;
}
