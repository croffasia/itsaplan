import { getProjectAccess, getTeamAccess } from '#shared/access';
import { listAssigneeCandidates } from '#modules/members/service';
import { listColumns } from '#modules/columns/service';
import { listIssueTypes } from '#modules/issue-types/service';
import { listLabels, listLabelGroups } from '#modules/labels/service';
import { listCustomFields } from '#modules/custom-fields/service';
import { listIssueTemplates } from '#modules/issue-templates/service';
import { projectSharingEnabled } from '#modules/workspaces/service';
import type { ProjectRow } from './service';

// A project's setup as the work items UI reads it: its own naming (columns, types,
// labels, fields, templates, assignable users and agents) and the caller's access to it.
// Null when the caller has no access.
export async function projectScaffold(project: ProjectRow, userId: string) {
  const [
    columns,
    issueTypes,
    labels,
    labelGroups,
    assignees,
    customFields,
    issueTemplates,
    viewer,
    teamAccess,
    sharingEnabled,
  ] = await Promise.all([
    listColumns(project.id),
    listIssueTypes(project.id),
    listLabels(project.id),
    listLabelGroups(project.id),
    listAssigneeCandidates(project.id),
    listCustomFields(project.id, { allTypes: true }),
    listIssueTemplates(project.id),
    getProjectAccess(project.id, userId),
    getTeamAccess(project.teamId, userId),
    projectSharingEnabled(project.id),
  ]);
  if (!viewer) return null;
  return {
    project,
    columns,
    issueTypes,
    labels,
    labelGroups,
    assignees,
    customFields,
    issueTemplates,
    viewer: { role: viewer.role, teamRole: teamAccess?.role ?? null, via: viewer.via },
    permissions: viewer.permissions,
    sharingEnabled,
  };
}
