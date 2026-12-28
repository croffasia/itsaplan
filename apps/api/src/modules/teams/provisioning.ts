import { project, projectMember, teamMember, type DbExecutor } from '@repo/db';
import { and, eq, exists, or } from 'drizzle-orm';

// Ending even a manually granted or promoted membership would drop every project
// membership under it, including any the identity provider still grants.
export function scimProtectsMembership(executor: DbExecutor) {
  const managedProject = executor
    .select({ id: project.id })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .where(
      and(
        eq(project.teamId, teamMember.teamId),
        eq(projectMember.userId, teamMember.userId),
        eq(projectMember.source, 'scim'),
      ),
    );
  return or(
    and(eq(teamMember.source, 'scim'), eq(teamMember.role, 'member')),
    exists(managedProject),
  )!;
}
